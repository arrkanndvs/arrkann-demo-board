import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listTechnicians, saveTechnician, resolveTechnician } from "../server/technicians.js";
import { permissionsForRole, requireDealershipPermission } from "../server/permissions.js";

const db = new PGlite();
const pool = {
  async query(sql, params) { return db.query(sql, params); },
  async connect() { return { query: (sql, params) => db.query(sql, params), release() {} }; },
};
let store, other, actor;
function identity(role = "manager", id = store) {
  return { id: actor, dealerships: [{ id, code: id === store ? "TEST" : "OTHER", permissions: permissionsForRole(role, "user") }] };
}
const save = (body, extra = {}) => saveTechnician({ pool, identity: identity(), dealershipCode: "TEST", body, ...extra });
const list = () => listTechnicians({ pool, identity: identity(), dealershipCode: "TEST" });
before(async () => {
  await db.exec("CREATE ROLE demo_board_api; CREATE ROLE demo_board_staff;");
  for (const name of ["001_multi_dealership_foundation", "002_demo_workflow_v2", "003_staff_auth_roles", "004_detail_claim_status", "005_notice_images", "006_technician_roster", "007_vin_last8", "008_store_user_management"]) {
    await db.exec(await readFile(new URL(`../db/migrations/${name}.sql`, import.meta.url), "utf8"));
  }
  store = (await db.query("INSERT INTO dealerships (code,name) VALUES ('TEST','Test') RETURNING id")).rows[0].id;
  other = (await db.query("INSERT INTO dealerships (code,name) VALUES ('OTHER','Other') RETURNING id")).rows[0].id;
  actor = (await db.query("INSERT INTO app_users (display_name) VALUES ('Synthetic manager') RETURNING id")).rows[0].id;
});
after(() => db.close());

test("manager adds to an empty roster; admin can read but only managers can administer", async () => {
  assert.deepEqual(await list(), []);
  const added = await save({ displayName: "  Test Technician  ", active: true });
  assert.equal((await list())[0].displayName, "Test Technician");
  assert.equal((await listTechnicians({ pool, identity: identity("admin"), dealershipCode: "TEST" }))[0].id, added.id);
  for (const role of ["admin", "technician"]) {
    await assert.rejects(save({ displayName: "Forbidden", active: true }, { identity: identity(role) }), { status: 403 });
  }
  await assert.rejects(listTechnicians({ pool, identity: identity("technician"), dealershipCode: "TEST" }), { status: 403 });
  await assert.rejects(save({ displayName: "Foreign", active: true }, { identity: identity("manager", other) }), { status: 403 });
});

test("rename keeps employee IDs and demo snapshots; inactive assignments cannot be newly selected", async () => {
  const added = await save({ displayName: "Renamable", active: true });
  const demo = (await db.query(`INSERT INTO demo_records (dealership_id,scheduled_at,customer_name,unit_description,stock_number,vin_last6,demo_tech_employee_id,demo_tech_name_snapshot)
    VALUES ($1,now(),'Synthetic customer','Test unit','TEST','123456',$2,'Renamable') RETURNING id`, [store, added.id])).rows[0].id;
  await save({ displayName: "Renamed", active: true }, { technicianId: added.id });
  assert.equal((await resolveTechnician(pool, store, "old label", added.id)).display_name, "Renamed");
  await save({ displayName: "Renamed", active: false }, { technicianId: added.id });
  await assert.rejects(resolveTechnician(pool, store, "Renamed", added.id), { status: 400 });
  assert.equal((await resolveTechnician(pool, store, "Renamed", added.id, { id: added.id })).id, added.id);
  const historical = (await db.query("SELECT demo_tech_employee_id, demo_tech_name_snapshot FROM demo_records WHERE id=$1", [demo])).rows[0];
  assert.equal(historical.demo_tech_employee_id, added.id);
  assert.equal(historical.demo_tech_name_snapshot, "Renamable");
  await save({ displayName: "Renamed", active: true }, { technicianId: added.id });
  assert.equal((await resolveTechnician(pool, store, "Renamed", added.id)).id, added.id);
});

test("duplicate names, invalid input and foreign IDs are rejected without changing the roster", async () => {
  await assert.rejects(save({ displayName: " test technician ", active: true }), { status: 409 });
  for (const displayName of ["", "—", "x".repeat(81), "a\nb"]) await assert.rejects(save({ displayName, active: true }), { status: 400 });
  await assert.rejects(save({ displayName: "Valid", active: "false" }), { status: 400 });
  const foreign = await saveTechnician({ pool, identity: identity("manager", other), dealershipCode: "OTHER", body: { displayName: "Other tech", active: true } });
  await assert.rejects(save({ displayName: "Stolen", active: false }, { technicianId: foreign.id }), { status: 404 });
  await assert.rejects(resolveTechnician(pool, store, "Other tech", foreign.id), { status: 400 });
  await assert.rejects(resolveTechnician(pool, store, "Other tech", "bad-id"), { status: 400 });
  assert.equal((await resolveTechnician(pool, other, "Other tech", foreign.id)).display_name, "Other tech");
});

test("deactivation is local to a dealership, and a manager cannot rename a shared employee", async () => {
  const added = await save({ displayName: "Shared tech", active: true });
  await db.query("INSERT INTO employee_dealership_assignments (employee_id,dealership_id) VALUES ($1,$2)", [added.id, other]);
  await assert.rejects(save({ displayName: "Changed everywhere", active: true }, { technicianId: added.id }), { status: 409 });
  await save({ displayName: "Shared tech", active: false }, { technicianId: added.id });
  await assert.rejects(resolveTechnician(pool, store, "Shared tech", added.id), { status: 400 });
  assert.equal((await resolveTechnician(pool, other, "Shared tech", added.id)).id, added.id);
  assert.equal((await list()).find((tech) => tech.id === added.id).active, false);
});

test("legacy names are retained only for an existing assignment; clearing remains explicit", async () => {
  assert.deepEqual(await resolveTechnician(pool, store, "Old employee", null, { name: "Old employee" }), { id: null, display_name: "Old employee" });
  await assert.rejects(resolveTechnician(pool, store, "Old employee", null), { status: 400 });
  assert.equal(await resolveTechnician(pool, store, "—", null, { name: "Old employee" }), null);
});

test("employee creation rolls back if its dealership assignment cannot be saved", async () => {
  const failingPool = { async connect() { return {
    async query(sql, args) {
      if (sql.includes("INSERT INTO employee_dealership_assignments")) throw new Error("Synthetic assignment failure");
      return db.query(sql, args);
    }, release() {},
  }; } };
  await assert.rejects(save({ displayName: "Rollback technician", active: true }, { pool: failingPool }), /Synthetic assignment failure/);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM employees WHERE display_name='Rollback technician'")).rows[0].count, 0);
});

test("actual display SQL isolates demos, KPIs and notices; users and rosters are dealership scoped", async () => {
  const source = await readFile(new URL("../server/index.js", import.meta.url), "utf8");
  const query = (name) => new RegExp(`const ${name} = await client.query\\(\\s*\x60([\\s\\S]*?)\x60`).exec(source)[1];
  const locations = [];
  for (const [code, name] of [["CALTEST", "Synthetic Calgary"], ["EDMTEST", "Synthetic Edmonton"]]) {
    const id = (await db.query("INSERT INTO dealerships (code,name) VALUES ($1,$2) RETURNING id", [code, name])).rows[0].id;
    const userId = (await db.query("INSERT INTO app_users (display_name) VALUES ($1) RETURNING id", [name + " manager"])).rows[0].id;
    await db.query("INSERT INTO user_dealership_access (user_id,dealership_id,access_role) VALUES ($1,$2,'manager')", [userId,id]);
    const identity = { id: userId, dealerships: [{ id, code, permissions: permissionsForRole("manager", "user") }] };
    const tech = await saveTechnician({ pool, identity, dealershipCode: code, body: { displayName: name + " tech", active: true } });
    const demoId = (await db.query(`INSERT INTO demo_records (dealership_id,scheduled_at,customer_name,unit_description,stock_number,vin_last6)
      VALUES ($1,now() + interval '1 day',$2,'Synthetic RV','TEST','123456') RETURNING id`, [id, name])).rows[0].id;
    const kpiId = (await db.query("INSERT INTO kpi_periods (dealership_id,period_start,period_end,status) VALUES ($1,current_date,current_date,'published') RETURNING id", [id])).rows[0].id;
    const noticeId = (await db.query("INSERT INTO notices (dealership_id,start_date,end_date,title,rich_text_html) VALUES ($1,current_date - 1,current_date + 1,$2,'Test') RETURNING id", [id,name])).rows[0].id;
    locations.push({ id, code, identity, userId, techId: tech.id, demoId, kpiId, noticeId });
  }
  const corporate = (await db.query("INSERT INTO notices (audience_scope,start_date,end_date,title,rich_text_html) VALUES ('corporate',current_date - 1,current_date + 1,'Corporate test','Test') RETURNING id")).rows[0].id;
  const targeted = (await db.query("INSERT INTO notices (audience_scope,start_date,end_date,title,rich_text_html) VALUES ('selected',current_date - 1,current_date + 1,'Edmonton only','Test') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO notice_dealership_targets (notice_id,dealership_id) VALUES ($1,$2)", [targeted,locations[1].id]);
  for (const [index, location] of locations.entries()) {
    const foreign = locations[1-index];
    const params = [location.id,"America/Edmonton"];
    assert.deepEqual((await db.query(query("demoResult"), params)).rows.map((row) => row.id), [location.demoId]);
    assert.deepEqual((await db.query(query("kpiResult"), [location.id])).rows.map((row) => row.id), [location.kpiId]);
    const notices = (await db.query(query("noticeResult"), params)).rows.map((row) => row.id);
    assert.ok(notices.includes(location.noticeId)); assert.ok(notices.includes(corporate));
    assert.ok(!notices.includes(foreign.noticeId));
    assert.equal(notices.includes(targeted), index === 1);
    const roster = await listTechnicians({ pool, identity: location.identity, dealershipCode: location.code });
    assert.deepEqual(roster.map((tech) => tech.id), [location.techId]);
    await assert.rejects(resolveTechnician(pool, location.id, "Foreign tech", foreign.techId), { status: 400 });
    for (const permission of ["shop","manageDemos","manageTechnicians","manageNotices","manageKpis","manageUsers"]) {
      assert.throws(() => requireDealershipPermission(location.identity, foreign.id, permission), { status: 403 });
    }
    const membershipQuery = /`(SELECT d\.id AS dealership_id, d\.code, d\.name, uda\.access_role[\s\S]*?)`/.exec(source)[1];
    assert.deepEqual((await db.query(membershipQuery, [location.userId])).rows.map((row) => row.dealership_id), [location.id]);
  }
});

test("shared bootstrap includes November 30 and later demos, excluding past, archived and other-store records", async () => {
  const source = await readFile(new URL("../server/index.js", import.meta.url), "utf8");
  const sql = /const demoResult = await client.query\(\s*`([\s\S]*?)`/.exec(source)[1]
    .replaceAll("current_timestamp", "TIMESTAMPTZ '2026-11-04 12:00:00+00'");
  const location = (await db.query("INSERT INTO dealerships (code,name) VALUES ('FUTURETEST','Synthetic future-demo store') RETURNING id")).rows[0].id;
  const insertDemo = async (scheduledAt, archived = false, dealershipId = location) => (
    await db.query(`INSERT INTO demo_records
      (dealership_id,scheduled_at,customer_name,unit_description,stock_number,vin_last6,archived_at)
      VALUES ($1,$2,'Synthetic customer','Synthetic RV','FUTURE','12345678',$3) RETURNING id`,
    [dealershipId, scheduledAt, archived ? new Date("2026-11-04T12:00:00Z") : null])
  ).rows[0].id;
  await insertDemo("2026-11-03T23:59:59-07:00");
  const today = await insertDemo("2026-11-04T00:00:00-07:00");
  const november30 = await insertDemo("2026-11-30T12:00:00-07:00");
  const nextYear = await insertDemo("2027-06-01T12:00:00-06:00");
  await insertDemo("2026-11-30T13:00:00-07:00", true);
  await insertDemo("2026-11-30T14:00:00-07:00", false, other);
  assert.deepEqual((await db.query(sql, [location, "America/Edmonton"])).rows.map((row) => row.id),
    [today, november30, nextYear]);
});

test("the same technician name at two stores has separate IDs and independent active status", async () => {
  const local = await save({ displayName: "Same named technician", active: true });
  const foreign = await saveTechnician({ pool, identity: identity("manager", other), dealershipCode: "OTHER", body: { displayName: "Same named technician", active: true } });
  assert.notEqual(local.id, foreign.id);
  assert.equal((await resolveTechnician(pool, store, "Same named technician", null)).id, local.id);
  assert.equal((await resolveTechnician(pool, other, "Same named technician", null)).id, foreign.id);
  await save({ displayName: "Same named technician", active: false }, { technicianId: local.id });
  await assert.rejects(resolveTechnician(pool, store, "Same named technician", local.id), { status: 400 });
  assert.equal((await resolveTechnician(pool, other, "Same named technician", foreign.id)).id, foreign.id);
});
