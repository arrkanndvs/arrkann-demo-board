import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { removeDemoNotes, validateNoteIdsToRemove } from "../server/demoNotes.js";

const db = new PGlite();
let store, actor;
before(async () => {
  await db.exec("CREATE ROLE demo_board_api; CREATE ROLE demo_board_staff;");
  for (const name of ["001_multi_dealership_foundation", "002_demo_workflow_v2", "003_staff_auth_roles", "004_detail_claim_status", "005_notice_images", "006_technician_roster", "007_vin_last8", "008_store_user_management"]) {
    await db.exec(await readFile(new URL(`../db/migrations/${name}.sql`, import.meta.url), "utf8"));
  }
  store = (await db.query("INSERT INTO dealerships(code,name) VALUES('TEST','Synthetic store') RETURNING id")).rows[0].id;
  actor = (await db.query("INSERT INTO app_users(display_name) VALUES('Synthetic manager') RETURNING id")).rows[0].id;
});
after(() => db.close());
async function fixture() {
  const id = (await db.query(`INSERT INTO demo_records(dealership_id,scheduled_at,customer_name,unit_description,stock_number,vin_last6)
    VALUES($1,now()+interval '1 day','Synthetic customer','Test RV','TEST','12345678') RETURNING id`, [store])).rows[0].id;
  const notes = [];
  for (const [type, body] of [["blocker", "Parts delayed"], ["blocker", "Awaiting approval"], ["note", "Fit accessory"]]) {
    notes.push((await db.query("INSERT INTO demo_notes(demo_id,note_type,body) VALUES($1,$2,$3) RETURNING *", [id, type, body])).rows[0]);
  }
  return { id, notes };
}
async function transaction(work, client = db) {
  await db.query("BEGIN");
  try { await work(client); await db.query("COMMIT"); }
  catch (error) { await db.query("ROLLBACK"); throw error; }
}

test("removing one blocker retains the other; ordinary notes do not affect risk; last blocker clears risk", async () => {
  const { id, notes } = await fixture();
  // Execute the production display query, including its active-note filter.
  const source = await readFile(new URL("../server/index.js", import.meta.url), "utf8");
  const sql = /const demoResult = await client.query\(\s*`([\s\S]*?)`/.exec(source)[1];
  const active = async () => (await db.query(sql, [store, "America/Edmonton"])).rows.find(demo => demo.id === id).notes;
  await transaction(client => removeDemoNotes(client, id, actor, [notes[1].id]));
  assert.deepEqual((await active()).filter(n => n.type === "blocker").map(n => n.body), ["Parts delayed"]);
  await transaction(client => removeDemoNotes(client, id, actor, [notes[2].id]));
  assert.equal((await active()).filter(n => n.type === "blocker").length, 1);
  await transaction(client => removeDemoNotes(client, id, actor, [notes[0].id]));
  assert.deepEqual(await active(), []);
  const history = (await db.query("SELECT * FROM demo_notes WHERE demo_id=$1", [id])).rows;
  assert.equal(history.length, 3);
  assert.ok(history.every(n => n.resolved_at && n.resolved_by === actor));
  assert.equal((await db.query("SELECT * FROM demo_activity_log WHERE demo_id=$1 AND event_type='note-resolved'", [id])).rowCount, 3);
  await transaction(client => removeDemoNotes(client, id, actor, [notes[0].id, notes[0].id]));
  assert.equal((await db.query("SELECT * FROM demo_activity_log WHERE demo_id=$1", [id])).rowCount, 3);
});

test("foreign note IDs cannot remove notes from another Demo or partially remove local notes", async () => {
  const local = await fixture(), foreign = await fixture();
  await assert.rejects(transaction(client => removeDemoNotes(client, local.id, actor,
    [local.notes[0].id, foreign.notes[0].id])), { status: 404 });
  const rows = (await db.query("SELECT is_active FROM demo_notes WHERE id=ANY($1::uuid[])", [[local.notes[0].id, foreign.notes[0].id]])).rows;
  assert.ok(rows.every(n => n.is_active));
});

test("a failed audit rolls back note removal together with the rest of the Demo save", async () => {
  const { id, notes } = await fixture();
  const failing = { async query(sql, args) {
    if (sql.includes("INSERT INTO demo_activity_log")) throw new Error("Synthetic audit failure");
    return db.query(sql, args);
  } };
  await assert.rejects(transaction(async client => {
    await client.query("UPDATE demo_records SET customer_name='Changed' WHERE id=$1", [id]);
    await removeDemoNotes(client, id, actor, [notes[0].id]);
  }, failing), /Synthetic audit failure/);
  assert.equal((await db.query("SELECT customer_name FROM demo_records WHERE id=$1", [id])).rows[0].customer_name, "Synthetic customer");
  assert.equal((await db.query("SELECT is_active FROM demo_notes WHERE id=$1", [notes[0].id])).rows[0].is_active, true);
});

test("malformed removal lists are rejected; omitted lists remain backwards compatible", () => {
  assert.deepEqual(validateNoteIdsToRemove(undefined), []);
  for (const value of [null, "id", ["bad-id"], [1]]) assert.throws(() => validateNoteIdsToRemove(value), { status: 400 });
});
