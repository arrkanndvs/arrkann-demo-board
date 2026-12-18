import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listStoreUsers, saveStoreUser } from "../server/userManagement.js";
import { permissionsForRole } from "../server/permissions.js";
import { staffAccessLabel } from "../shared/staffRoles.js";

const db = new PGlite();
async function query(sql, args) {
  const result = await db.query(sql, args);
  return { ...result, rowCount: result.affectedRows || result.rows.length };
}
const pool = { query, async connect() { return { query, release() {} }; } };
let store, other, manager, corporate, membershipQuery, loadIdentity, grantSql;
function identity(id = manager, role = "manager", storeId = store, globalRole = "user") {
  return { id, dealerships: [{ id: storeId, code: storeId === store ? "TEST" : "OTHER", permissions: permissionsForRole(role, globalRole) }] };
}
const save = (body, extra = {}) => saveStoreUser({ pool, identity: identity(), dealershipCode: "TEST", body, ...extra });
const list = (extra = {}) => listStoreUsers({ pool, identity: identity(), dealershipCode: "TEST", ...extra });
const user = (name, role = "technician") => ({ displayName: name, email: `${name.toLowerCase().replaceAll(" ", ".")}@arrkannrv.com`, role, active: true });

before(async () => {
  await db.exec("CREATE ROLE demo_board_api; CREATE ROLE demo_board_staff;");
  for (const file of ["001_multi_dealership_foundation", "002_demo_workflow_v2", "003_staff_auth_roles", "004_detail_claim_status", "005_notice_images", "006_technician_roster", "007_vin_last8", "008_store_user_management", "009_global_user_access_audit"]) {
    await db.exec(await readFile(new URL(`../db/migrations/${file}.sql`, import.meta.url), "utf8"));
  }
  store = (await db.query("INSERT INTO dealerships (code,name) VALUES ('TEST','Test store') RETURNING id")).rows[0].id;
  other = (await db.query("INSERT INTO dealerships (code,name) VALUES ('OTHER','Other store') RETURNING id")).rows[0].id;
  manager = (await db.query("INSERT INTO app_users (display_name,email,auth_user_id) VALUES ('Manager','manager@arrkannrv.com','synthetic-manager') RETURNING id")).rows[0].id;
  corporate = (await db.query("INSERT INTO app_users (display_name,email,auth_user_id,global_role) VALUES ('Corporate','corporate@arrkannrv.com','synthetic-corporate','corporate') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO user_dealership_access (user_id,dealership_id,access_role) VALUES ($1,$2,'manager')", [manager,store]);
  const source = await readFile(new URL("../server/index.js", import.meta.url), "utf8");
  membershipQuery = /`(SELECT d\.id AS dealership_id, d\.code, d\.name, uda\.access_role[\s\S]*?)`/.exec(source)[1];
  const identitySource = source.slice(source.indexOf("async function loadStaffIdentity("), source.indexOf("function dealershipCodeFromUrl("));
  loadIdentity = new Function("staffPool", "permissionsForRole", `${identitySource}; return loadStaffIdentity;`)(pool, permissionsForRole);
  grantSql = await readFile(new URL("../db/admin/grant_super_user.sql", import.meta.url), "utf8");
});
after(() => db.close());

test("manager approves a pending user, records the grant, and cannot grant global privileges", async () => {
  const details = user("Pending Person");
  const added = await save({ ...details, email: "  PENDING.PERSON@ARRKANNRV.COM " });
  const record = (await list()).find((item) => item.id === added.id);
  assert.equal(record.email, details.email); assert.equal(record.role, "technician"); assert.equal(record.accountLinked, false);
  assert.equal((await db.query("SELECT global_role FROM app_users WHERE id=$1", [added.id])).rows[0].global_role, "user");
  const log = (await db.query("SELECT * FROM user_access_activity WHERE user_id=$1", [added.id])).rows[0];
  assert.equal(log.actor_user_id, manager); assert.equal(log.dealership_id, store); assert.equal(log.old_role, null); assert.equal(log.new_active, true);
  await assert.rejects(save({ ...user("Escalation"), globalRole: "corporate" }), { status: 400 });
  await assert.rejects(save({ ...user("Escalation"), role: "corporate" }), { status: 400 });
  await assert.rejects(save(details), { status: 409 });
});

test("adding an existing account preserves its identity and other store membership", async () => {
  const original = (await db.query("INSERT INTO app_users (display_name,email,auth_user_id) VALUES ('Existing Name','existing@arrkannrv.com','existing-auth') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO user_dealership_access (user_id,dealership_id,access_role) VALUES ($1,$2,'admin')", [original,other]);
  const result = await save({ displayName: "Must not rename", email: "existing@arrkannrv.com", role: "technician", active: true });
  assert.equal(result.id, original);
  assert.equal((await db.query("SELECT display_name FROM app_users WHERE id=$1", [original])).rows[0].display_name, "Existing Name");
  await save({ role: "admin", active: false }, { userId: original });
  const memberships = (await db.query(membershipQuery, [original])).rows;
  assert.deepEqual(memberships.map((row) => row.dealership_id), [other]);
  const foreign = (await db.query("SELECT access_role,is_active FROM user_dealership_access WHERE user_id=$1 AND dealership_id=$2", [original,other])).rows[0];
  assert.deepEqual(foreign, { access_role: "admin", is_active: true });
  await save({ role: "technician", active: true }, { userId: original });
  assert.equal((await db.query(membershipQuery, [original])).rows.length, 2);
});

test("technicians, admins and managers from other stores cannot list or change these users", async () => {
  for (const role of ["technician","admin"]) {
    await assert.rejects(list({ identity: identity(manager, role) }), { status: 403 });
    await assert.rejects(save(user("Denied"), { identity: identity(manager, role) }), { status: 403 });
  }
  await assert.rejects(list({ identity: identity(manager, "manager", other) }), { status: 403 });
  await assert.rejects(save(user("Denied"), { identity: identity(manager, "manager", other) }), { status: 403 });
  const foreign = (await db.query("INSERT INTO app_users (display_name,email) VALUES ('Foreign','foreign@arrkannrv.com') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO user_dealership_access (user_id,dealership_id,access_role) VALUES ($1,$2,'technician')", [foreign,other]);
  assert.ok(!(await list()).some((item) => item.id === foreign));
  await assert.rejects(save({ role: "manager", active: true }, { userId: foreign }), { status: 404 });
});

test("self lockout and removing the last signed-in manager are blocked, even with pending managers", async () => {
  await assert.rejects(save({ role: "technician", active: true }, { userId: manager }), { status: 409 });
  await assert.rejects(save({ role: "manager", active: false }, { userId: manager }), { status: 409 });
  await save(user("Pending Manager", "manager"));
  const corporateIdentity = identity(corporate, "manager", store, "corporate");
  await assert.rejects(save({ role: "manager", active: false }, { userId: manager, identity: corporateIdentity }), { status: 409 });
});

test("two real managers allow changes, but a stale manager loses write permission after demotion", async () => {
  const second = await save(user("Second Manager", "manager"));
  await db.query("UPDATE app_users SET auth_user_id='second-synthetic-auth' WHERE id=$1", [second.id]);
  const staleIdentity = identity(second.id);
  await save({ role: "technician", active: true }, { userId: second.id });
  await assert.rejects(save({ role: "technician", active: true }, { userId: manager, identity: staleIdentity }), { status: 403 });
  assert.equal((await db.query("SELECT access_role FROM user_dealership_access WHERE user_id=$1 AND dealership_id=$2", [manager,store])).rows[0].access_role, "manager");
});

test("corporate and company-disabled accounts cannot be changed through local user administration", async () => {
  await assert.rejects(save({ displayName: "Corporate", email: "corporate@arrkannrv.com", role: "technician", active: true }), { status: 403 });
  await db.query("INSERT INTO app_users (display_name,email,is_active) VALUES ('Disabled','disabled@arrkannrv.com',false)");
  await assert.rejects(save({ displayName: "Disabled", email: "disabled@arrkannrv.com", role: "manager", active: true }), { status: 409 });
});

test("invalid input is rejected and an audit failure rolls back the account and membership", async () => {
  for (const body of [null, {}, { ...user("Bad"), active: "false" }, { ...user("Bad"), email: "bad@example.com" }, { ...user("Bad"), displayName: "x".repeat(81) }]) {
    await assert.rejects(save(body), { status: 400 });
  }
  const failingPool = { async connect() { return { async query(sql, args) {
    if (sql.includes("INSERT INTO user_access_activity")) throw new Error("Synthetic audit failure");
    return db.query(sql, args);
  }, release() {} }; } };
  await assert.rejects(save(user("Rollback"), { pool: failingPool }), /Synthetic audit failure/);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_users WHERE email='rollback@arrkannrv.com'")).rows[0].count, 0);
});

test("migration grants support membership administration without granting global privileges", async () => {
  await db.exec("SET ROLE demo_board_staff");
  try {
    const added = await save(user("Staff Role Grant"));
    await save({ role: "admin", active: false }, { userId: added.id });
    assert.equal((await list()).find((row) => row.id === added.id).active, false);
    await assert.rejects(save(user("Staff Role Grant")), { status: 409 });
    await assert.rejects(db.query("INSERT INTO app_users (email,display_name,global_role) VALUES ('forbidden@arrkannrv.com','Forbidden','corporate')"), /permission denied/);
  } finally { await db.exec("RESET ROLE"); }
});

test("Super User is the global administrator label and has all management permissions", () => {
  assert.equal(staffAccessLabel("system-admin", "manager"), "Super User");
  assert.equal(staffAccessLabel("corporate", "manager"), "Corporate");
  assert.equal(staffAccessLabel("user", "manager"), "Manager");
  assert.ok(Object.values(permissionsForRole("technician", "system-admin")).every(Boolean));
  assert.equal(permissionsForRole("manager", "user").multiDealership, false);
});

test("centrally approved promotion verifies identity and commits with its audit atomically", async () => {
  const target = (await db.query("INSERT INTO app_users (display_name,email,auth_user_id,global_role) VALUES ('Synthetic Support','support@arrkannrv.com','synthetic-support','corporate') RETURNING id")).rows[0].id;
  assert.equal((await db.query(grantSql, [target,"wrong@arrkannrv.com",manager,"Approved synthetic grant"])).rows.length, 0);
  await assert.rejects(db.query(grantSql, [target,"support@arrkannrv.com",manager,""]), /check constraint/);
  assert.equal((await db.query("SELECT global_role FROM app_users WHERE id=$1", [target])).rows[0].global_role, "corporate");
  const result = await db.query(grantSql, [target,"support@arrkannrv.com",manager,"Approved synthetic grant"]);
  assert.deepEqual(result.rows, [{ user_id: target, old_role: "corporate", new_role: "system-admin" }]);
  assert.equal((await db.query(grantSql, [target,"support@arrkannrv.com",manager,"Repeat"])).rows.length, 0);
  const events = (await db.query("SELECT actor_user_id, reason FROM global_user_access_activity WHERE user_id=$1", [target])).rows;
  assert.deepEqual(events, [{ actor_user_id: manager, reason: "Approved synthetic grant" }]);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM user_dealership_access WHERE user_id=$1", [target])).rows[0].count, 0);
});

test("the actual identity loader grants Super Users every active store, including future stores, while managers stay local", async () => {
  const support = await loadIdentity({ sub: "synthetic-support", email: "support@arrkannrv.com" });
  assert.equal(support.globalRole, "system-admin");
  assert.deepEqual(new Set(support.dealerships.map((row) => row.id)), new Set([store,other]));
  const future = (await db.query("INSERT INTO dealerships (code,name) VALUES ('FUT','Future store') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO dealerships (code,name,is_active) VALUES ('OFF','Inactive store',false)");
  const refreshed = await loadIdentity({ sub: "synthetic-support", email: "support@arrkannrv.com" });
  assert.deepEqual(new Set(refreshed.dealerships.map((row) => row.id)), new Set([store,other,future]));
  for (const access of refreshed.dealerships) assert.ok(Object.values(access.permissions).every(Boolean));
  await saveStoreUser({ pool, identity: refreshed, dealershipCode: "OTHER", body: user("Other Store Support") });
  const local = await loadIdentity({ sub: "synthetic-manager", email: "manager@arrkannrv.com" });
  assert.deepEqual(local.dealerships.map((row) => row.id), [store]);
  await assert.rejects(save(user("No Escalation"), { identity: local, dealershipCode: "OTHER" }), { status: 403 });
  await assert.rejects(save({ ...user("No Escalation"), role: "system-admin" }), { status: 400 });
  await assert.rejects(save({ ...user("No Escalation"), globalRole: "system-admin" }), { status: 400 });
  await db.query("INSERT INTO user_dealership_access (user_id,dealership_id,access_role) VALUES ($1,$2,'manager')", [support.id,store]);
  const listed = (await list()).find((row) => row.id === support.id);
  assert.equal(listed.globalRole, "system-admin"); assert.equal(listed.editable, false);
  await assert.rejects(save({ role: "technician", active: false }, { userId: support.id }), { status: 403 });
  await db.query("UPDATE user_dealership_access SET is_active=false WHERE user_id=$1", [support.id]);
  assert.equal((await loadIdentity({ sub: "synthetic-support" })).dealerships.length, 3);
  await db.query("UPDATE app_users SET is_active=false WHERE id=$1", [support.id]);
  assert.equal(await loadIdentity({ sub: "synthetic-support" }), null);
});
