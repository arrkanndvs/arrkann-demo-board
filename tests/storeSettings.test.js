import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { listStoreSettings, saveStoreSettings } from "../server/storeSettings.js";
import { permissionsForRole } from "../server/permissions.js";

const db = new PGlite();
const pool = { query: (sql,args) => db.query(sql,args), async connect() { return { query: (sql,args) => db.query(sql,args), release() {} }; } };
let local, foreign, manager, support, localIdentity, supportIdentity;
const details = (code = "TEST") => ({ code, name: `${code} dealership`, timezone: "America/Edmonton", active: true, defaultLayout: "landscape", boardFirstPageSeconds: 15, boardOtherPageSeconds: 10, noticeDisplaySeconds: 15, kpisEnabled: true, noticesEnabled: true });
const save = (body, extra = {}) => saveStoreSettings({ pool, identity: supportIdentity, body, ...extra });
const list = (identity = supportIdentity, dealershipCode = "TEST") => listStoreSettings({ pool, identity, dealershipCode });
before(async () => {
  await db.exec("CREATE ROLE demo_board_api; CREATE ROLE demo_board_staff;");
  for (const file of ["001_multi_dealership_foundation","002_demo_workflow_v2","003_staff_auth_roles","004_detail_claim_status","005_notice_images","006_technician_roster","007_vin_last8","008_store_user_management","009_global_user_access_audit","010_store_settings_administration"]) {
    await db.exec(await readFile(new URL(`../db/migrations/${file}.sql`,import.meta.url),"utf8"));
  }
  local = (await db.query("INSERT INTO dealerships (code,name) VALUES ('TEST','Test dealership') RETURNING id")).rows[0].id;
  foreign = (await db.query("INSERT INTO dealerships (code,name) VALUES ('OTHER','Other dealership') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO dealership_settings (dealership_id) VALUES ($1),($2)",[local,foreign]);
  manager = (await db.query("INSERT INTO app_users (display_name) VALUES ('Synthetic Manager') RETURNING id")).rows[0].id;
  support = (await db.query("INSERT INTO app_users (display_name,global_role) VALUES ('Synthetic Support','system-admin') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO user_dealership_access (user_id,dealership_id,access_role) VALUES ($1,$2,'manager')",[manager,local]);
  localIdentity = { id: manager, globalRole: "user", dealerships: [{ id: local, code: "TEST", permissions: permissionsForRole("manager","user") }] };
  supportIdentity = { id: support, globalRole: "system-admin", dealerships: [local,foreign].map((id) => ({ id, code: id === local ? "TEST" : "OTHER", permissions: permissionsForRole("manager","system-admin") })) };
});
after(() => db.close());

test("managers can administer only their own store; admins cannot administer store settings", async () => {
  assert.deepEqual((await list(localIdentity)).map((row) => row.id),[local]);
  await save({ ...details(),name: "Local rename",defaultLayout: "portrait" },{identity:localIdentity,storeId:local});
  assert.equal((await list(localIdentity))[0].defaultLayout,"portrait");
  await assert.rejects(list(localIdentity,"OTHER"),{status:403});
  await assert.rejects(save(details("OTHER"),{identity:localIdentity,storeId:foreign}),{status:403});
  await assert.rejects(save(details("NEW"),{identity:localIdentity}),{status:403});
  await assert.rejects(save({...details(),active:false},{identity:localIdentity,storeId:local}),{status:403});
  const admin = { ...localIdentity,dealerships:[{...localIdentity.dealerships[0],permissions:permissionsForRole("admin","user")}] };
  await assert.rejects(list(admin),{status:403});
  await assert.rejects(save(details(),{identity:admin,storeId:local}),{status:403});
  assert.equal((await list()).find((row) => row.id === foreign).name,"Other dealership");
});

test("Super Users create complete store settings, reject duplicate codes, and record changes atomically", async () => {
  const created = await save(details("NEW"));
  assert.equal(created.store.code,"NEW"); assert.equal(created.store.defaultLayout,"landscape");
  const audit = (await db.query("SELECT before_settings,after_settings,actor_user_id FROM store_settings_activity WHERE dealership_id=$1",[created.store.id])).rows[0];
  assert.equal(audit.before_settings,null); assert.equal(audit.after_settings.code,"NEW"); assert.equal(audit.actor_user_id,support);
  await assert.rejects(save(details("NEW")),{status:409});
  const failingPool = { async connect() { return { async query(sql,args) { if(sql.includes("INSERT INTO store_settings_activity")) throw new Error("Synthetic audit failure"); return db.query(sql,args); },release() {} }; } };
  await assert.rejects(save(details("FAIL"),{pool:failingPool}),/Synthetic audit failure/);
  assert.equal((await db.query("SELECT id FROM dealerships WHERE code='FAIL'")).rows.length,0);
});

test("store activation retains records and cannot disable the last active dealership", async () => {
  for (const store of await list()) {
    if (store.id !== local) await save({...store,active:false},{storeId:store.id});
  }
  await assert.rejects(save({...details(),active:false},{storeId:local}),{status:409});
  assert.ok((await list()).some((row) => row.id === foreign && !row.active));
  await save({...details("OTHER"),active:true},{storeId:foreign});
  assert.equal((await db.query("SELECT count(*)::int AS count FROM dealerships")).rows[0].count,3);
});

test("validation and stale manager permissions reject changes without altering data", async () => {
  for (const body of [null,{...details(),timezone:"Invalid/Zone"},{...details(),boardFirstPageSeconds:4},{...details(),noticesEnabled:"true"},{...details(),code:"BAD CODE"}]) await assert.rejects(save(body,{storeId:local}),{status:400});
  await assert.rejects(save({...details(),code:"CHANGED"},{storeId:local}),{status:400});
  await db.query("UPDATE user_dealership_access SET access_role='technician' WHERE user_id=$1",[manager]);
  await assert.rejects(save(details(),{identity:localIdentity,storeId:local}),{status:403});
  await db.query("UPDATE user_dealership_access SET access_role='manager' WHERE user_id=$1",[manager]);
});

test("explicit staff grants support store settings without elevated inherited database roles", async () => {
  await db.exec("SET ROLE demo_board_staff");
  try {
    const created = await save(details("ROLE"));
    await save({...created.store,name:"Role updated"},{storeId:created.store.id});
    assert.equal((await list()).find((row) => row.id === created.store.id).name,"Role updated");
  } finally { await db.exec("RESET ROLE"); }
});
