import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { archiveDemo, validateArchiveRequest } from "../server/demoArchive.js";
import { permissionsForRole } from "../server/permissions.js";
import { syncDetailStatusFromWork } from "../server/detailWorkflow.js";
import { detailProgress, deriveStage } from "../shared/demoWorkflow.js";
import { noticeImageUrl, prepareNoticeImage } from "../server/noticeImageResponse.js";

const db = new PGlite();
let store, otherStore, actor, boardQuery;
let releases = 0;
const pool = { async connect() {
  return {
    async query(sql, values) {
      const result = await db.query(sql, values);
      return { ...result, rowCount: result.rows.length || result.affectedRows };
    },
    release() { releases++; },
  };
} };
const body = { confirmed: true, reason: "customer-cancelled", reasonDetail: "Changed plans" };
function identity(role = "admin", dealershipId = store, globalRole = "user") {
  return { id: actor, dealerships: [{ id: dealershipId, permissions: permissionsForRole(role, globalRole) }] };
}
async function fixture() {
  const result = await db.query(`INSERT INTO demo_records
    (dealership_id, scheduled_at, customer_name, unit_description, stock_number, vin_last6)
    VALUES ($1, now() + interval '1 day', 'Test customer', '2026 Test RV', 'TEST-DELETE', '123456') RETURNING id`, [store]);
  const id = result.rows[0].id;
  await db.query(`INSERT INTO demo_sublets (demo_id, sublet_type, status, scheduled_at)
    VALUES ($1, 'Test sublet', 'scheduled', now() + interval '1 day')`, [id]);
  await db.query(`INSERT INTO demo_notes (demo_id, note_type, body) VALUES ($1, 'blocker', 'Test blocker')`, [id]);
  await db.query(`INSERT INTO demo_work_items (demo_id, catalog_item_id, display_name_snapshot, category_snapshot)
    SELECT $1, id, display_name, category FROM demo_work_catalog LIMIT 1`, [id]);
  return id;
}
async function active(id) {
  return (await db.query("SELECT id FROM demo_records WHERE id = $1 AND archived_at IS NULL", [id])).rows.length;
}

before(async () => {
  const serverSource = await readFile(new URL("../server/index.js", import.meta.url), "utf8");
  // Execute the actual API's SQL, so changing its archive filter breaks this test.
  boardQuery = /const demoResult = await client.query\(\s*`([\s\S]*?)`/.exec(serverSource)[1];
  await db.exec("CREATE ROLE demo_board_api; CREATE ROLE demo_board_staff;");
  for (const file of ["001_multi_dealership_foundation.sql", "002_demo_workflow_v2.sql", "003_staff_auth_roles.sql", "004_detail_claim_status.sql", "005_notice_images.sql"]) {
    await db.exec(await readFile(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"));
  }
  store = (await db.query("INSERT INTO dealerships (code, name) VALUES ('TEST', 'Test dealership') RETURNING id")).rows[0].id;
  otherStore = (await db.query("INSERT INTO dealerships (code, name) VALUES ('OTHER', 'Other dealership') RETURNING id")).rows[0].id;
  actor = (await db.query("INSERT INTO app_users (display_name) VALUES ('Test admin') RETURNING id")).rows[0].id;
});
after(async () => { await db.close(); });

test("confirmation and valid reasons are required; Other requires a bounded explanation", () => {
  for (const confirmed of [undefined, false, "true"]) {
    assert.throws(() => validateArchiveRequest({ ...body, confirmed }), { code: "CONFIRMATION_REQUIRED" });
  }
  for (const reason of [undefined, "", "unknown"]) {
    assert.throws(() => validateArchiveRequest({ ...body, reason }), { code: "DELETE_REASON_REQUIRED" });
  }
  assert.throws(() => validateArchiveRequest({ ...body, reason: "other", reasonDetail: "  " }), { code: "DELETE_REASON_DETAIL_REQUIRED" });
  assert.throws(() => validateArchiveRequest({ ...body, reasonDetail: "x".repeat(501) }), { code: "DELETE_REASON_TOO_LONG" });
  assert.deepEqual(validateArchiveRequest({ ...body, reason: "other", reasonDetail: "  Duplicate booking  " }),
    { reason: "other", reasonDetail: "Duplicate booking" });
});

for (const role of ["admin", "manager"]) {
  test(`${role} archives a demo, preserves its related data, and records reason/actor/time`, async () => {
    const id = await fixture();
    const beforeRows = {};
    for (const table of ["demo_work_items", "demo_sublets", "demo_notes"]) {
      beforeRows[table] = (await db.query(`SELECT * FROM ${table} WHERE demo_id = $1`, [id])).rows;
    }
    assert.ok((await db.query(boardQuery, [store, "America/Edmonton"])).rows.some((row) => row.id === id));
    const reason = role === "manager" ? { ...body, reason: "created-in-error" } : body;
    assert.deepEqual(await archiveDemo({ pool, identity: identity(role), demoId: id, body: reason }), { ok: true, id });
    assert.equal(await active(id), 0);
    assert.ok(!(await db.query(boardQuery, [store, "America/Edmonton"])).rows.some((row) => row.id === id));
    const record = (await db.query("SELECT archived_at, archived_by, updated_by FROM demo_records WHERE id = $1", [id])).rows[0];
    assert.ok(record.archived_at);
    assert.equal(record.archived_by, actor);
    assert.equal(record.updated_by, actor);
    for (const table of Object.keys(beforeRows)) {
      assert.deepEqual((await db.query(`SELECT * FROM ${table} WHERE demo_id = $1`, [id])).rows, beforeRows[table]);
    }
    const logs = (await db.query("SELECT * FROM demo_activity_log WHERE demo_id = $1", [id])).rows;
    assert.equal(logs.length, 1);
    assert.equal(logs[0].actor_user_id, actor);
    assert.equal(logs[0].event_type, "demo-archived");
    assert.deepEqual(logs[0].metadata, { reason: reason.reason, reasonDetail: reason.reasonDetail });
    assert.ok(logs[0].occurred_at);
    await assert.rejects(archiveDemo({ pool, identity: identity(role), demoId: id, body }), { status: 404, code: "DEMO_NOT_FOUND" });
  });
}

for (const role of ["technician", "unknown"]) {
  test(`${role} cannot archive a demo`, async () => {
    const id = await fixture();
    await assert.rejects(archiveDemo({ pool, identity: identity(role), demoId: id, body }), { status: 403 });
    assert.equal(await active(id), 1);
    assert.equal((await db.query("SELECT * FROM demo_activity_log WHERE demo_id = $1", [id])).rows.length, 0);
  });
}
test("an admin in a different dealership is forbidden", async () => {
  const id = await fixture();
  await assert.rejects(archiveDemo({ pool, identity: identity("admin", otherStore), demoId: id, body }), { status: 403 });
  assert.equal(await active(id), 1);
});
test("existing corporate/system-admin permissions continue to grant management", () => {
  for (const role of ["corporate", "system-admin"]) assert.equal(permissionsForRole("technician", role).manageDemos, true);
});
test("archive and audit insert roll back together if audit fails; connection is released", async () => {
  const id = await fixture();
  const beforeReleases = releases;
  await assert.rejects(archiveDemo({ pool, identity: identity(), demoId: id, body,
    writeActivity() { throw new Error("Simulated audit failure"); } }), /Simulated audit failure/);
  assert.equal(await active(id), 1);
  assert.equal(releases, beforeReleases + 1);
});

async function resetDetailFixture(pdiStatus = "complete") {
  const id = await fixture();
  await db.query(`UPDATE demo_records SET pdi_status = $2, detail_status = 'complete',
    detail_claimed_at = now() - interval '1 hour', detail_claimed_by = $3 WHERE id = $1`, [id, pdiStatus, actor]);
  // Represents the checklist after its last completed item has been unchecked.
  await db.query(`INSERT INTO demo_activity_log (demo_id, event_type, old_value, new_value)
    VALUES ($1, 'work-item-status-changed', 'complete', 'not-started')`, [id]);
  return id;
}

for (const pdi of ["complete", "not-started"]) {
  test(`unchecking the last item clears Detail's claim and returns ${pdi === "complete" ? "Ready for Detail" : "Next for tech"}`, async () => {
    const id = await resetDetailFixture(pdi);
    const client = await pool.connect();
    assert.equal(await syncDetailStatusFromWork(client, id, actor, { resetClaimIfNoCompletedWork: true }), "not-started");
    client.release();
    const record = (await db.query("SELECT * FROM demo_records WHERE id = $1", [id])).rows[0];
    assert.equal(record.detail_claimed_at, null);
    assert.equal(record.detail_claimed_by, null);
    assert.equal(record.pdi_status, pdi);
    assert.equal(deriveStage({ pdiStatus: pdi, detailStatus: record.detail_status, protectionStatus: "na",
      incompleteSublets: 0, pdiTech: "Test Tech" }), pdi === "complete" ? "ready-detail" : "queued");
    assert.ok((await db.query("SELECT metadata FROM demo_activity_log WHERE demo_id = $1 AND event_type = 'detail-status-changed'", [id])).rows[0].metadata.claimReset);
  });
}

test("partial work stays In Detail; clearing all work then reclaiming works before PDI", async () => {
  const id = await resetDetailFixture("not-started");
  await db.query(`INSERT INTO demo_work_items (demo_id, catalog_item_id, display_name_snapshot, category_snapshot, status, completed_at)
    SELECT $1, c.id, c.display_name, c.category, 'complete', now() FROM demo_work_catalog c
    WHERE NOT EXISTS (SELECT 1 FROM demo_work_items w WHERE w.demo_id = $1 AND w.catalog_item_id = c.id)
    LIMIT 1`, [id]);
  const client = await pool.connect();
  assert.equal(await syncDetailStatusFromWork(client, id, actor, { resetClaimIfNoCompletedWork: true }), "in-progress");
  assert.ok((await db.query("SELECT detail_claimed_at FROM demo_records WHERE id = $1", [id])).rows[0].detail_claimed_at);
  await db.query("UPDATE demo_work_items SET status = 'not-started', completed_at = NULL WHERE demo_id = $1", [id]);
  assert.equal(await syncDetailStatusFromWork(client, id, actor, { resetClaimIfNoCompletedWork: true }), "not-started");
  // Existing Mark In Detail route explicitly sets the new claim, with no PDI gate.
  await db.query(`UPDATE demo_records SET detail_status = 'in-progress', detail_claimed_at = now() + interval '1 second',
    detail_claimed_by = $2 WHERE id = $1`, [id, actor]);
  assert.equal(await syncDetailStatusFromWork(client, id, actor), "in-progress");
  assert.equal(deriveStage({ pdiStatus: "not-started", detailStatus: "in-progress", protectionStatus: "na",
    incompleteSublets: 0, pdiTech: "Test Tech" }), "in-detail");
  client.release();
});

test("existing stuck records normalize from work-reset history on the actual board read", async () => {
  const id = await resetDetailFixture();
  const row = (await db.query(boardQuery, [store, "America/Edmonton"])).rows.find((row) => row.id === id);
  const progress = detailProgress({ assignedCount: row.work_items.length, completedCount: 0,
    claimedAt: row.detail_claimed_at, lastResetAt: row.last_detail_reset_at });
  assert.equal(progress.status, "not-started");
  assert.equal(progress.claimed, false);
  // Read-time correction doesn't edit or reset any live record/history.
  assert.equal((await db.query("SELECT detail_status FROM demo_records WHERE id = $1", [id])).rows[0].detail_status, "complete");
});

test("a fresh explicit claim with no checklist progress survives sync and repeated reads", async () => {
  const id = await fixture();
  await db.query("UPDATE demo_records SET detail_status = 'in-progress', detail_claimed_at = now(), detail_claimed_by = $2 WHERE id = $1", [id, actor]);
  const client = await pool.connect();
  assert.equal(await syncDetailStatusFromWork(client, id, actor), "in-progress");
  assert.equal(await syncDetailStatusFromWork(client, id, actor), "in-progress");
  client.release();
});

test("real notice SQL returns lightweight image versions; upload returns a usable version and archive hides bytes", async () => {
  const source = await readFile(new URL("../server/index.js", import.meta.url), "utf8");
  const noticeQuery = /const noticeResult = await client.query\(\s*`([\s\S]*?)`/.exec(source)[1];
  const staffSource = source.slice(source.indexOf('url.pathname === "/api/staff/notices"'));
  const staffQuery = /const result = await client.query\(\s*`([\s\S]*?)`/.exec(staffSource)[1];
  const uploadQuery = /const savedImage = await client.query\(\s*`([\s\S]*?)`/.exec(source)[1];
  const imageSource = source.slice(source.indexOf("const displayNoticeImageMatch"));
  const imageQuery = /const result = await pool.query\(\s*`([\s\S]*?)`/.exec(imageSource)[1];
  const id = (await db.query(`INSERT INTO notices (dealership_id, start_date, end_date, title, rich_text_html)
    VALUES ($1, current_date - 1, current_date + 10, 'Test notice', 'Test text') RETURNING id`, [store])).rows[0].id;
  const updated = (await db.query(uploadQuery, [id, "image/png", "test.png", Buffer.from("synthetic image"), 15, actor])).rows[0].updated_at;
  const notices = await db.query(noticeQuery, [store, "America/Edmonton"]);
  const row = notices.rows.find(value => value.id === id);
  assert.ok(row.has_image);
  assert.equal(row.image_bytes, undefined);
  assert.equal(noticeImageUrl(id, row.image_version), noticeImageUrl(id, updated));
  const staffRow = (await db.query(staffQuery, [store])).rows.find(value => value.id === id);
  assert.equal(noticeImageUrl(id, staffRow.image_version), noticeImageUrl(id, updated));
  assert.equal(prepareNoticeImage((await db.query(imageQuery, [id])).rows[0]).version, new Date(updated).toISOString());
  await db.query("UPDATE notices SET archived_at = now() WHERE id = $1", [id]);
  assert.equal((await db.query(imageQuery, [id])).rows.length, 0);
});
