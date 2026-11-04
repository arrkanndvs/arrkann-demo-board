import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listTechnicians, saveTechnician, resolveTechnician } from "../server/technicians.js";
import { permissionsForRole } from "../server/permissions.js";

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
  for (const name of ["001_multi_dealership_foundation", "002_demo_workflow_v2", "003_staff_auth_roles", "004_detail_claim_status", "005_notice_images", "006_technician_roster"]) {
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
