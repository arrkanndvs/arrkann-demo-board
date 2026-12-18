import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { validateVinSuffix } from "../shared/vin.js";

test("VIN input accepts eight characters or a full VIN, normalizing to the last eight", () => {
  assert.equal(validateVinSuffix("  ab123456  "), "AB123456");
  assert.equal(validateVinSuffix("12345678"), "12345678");
  assert.equal(validateVinSuffix("  4ydtcmj29rh941731  "), "RH941731");
  assert.equal(validateVinSuffix("4YDTCMJ29RH941731", "AB1234"), "RH941731");
  for (const value of [null, "", "123456", "1234567", "123456789", "AB12 456", "AB12-456", "11ABCDEFGH12345678", "4YDTCMJ29RH94173", "4YDTCMJ29RH94173-"]) {
    assert.throws(() => validateVinSuffix(value), { code: "INVALID_VIN" });
  }
});
test("unrelated edits preserve an existing six-character VIN; replacements require eight", () => {
  assert.equal(validateVinSuffix("AB1234", "AB1234"), "AB1234");
  assert.equal(validateVinSuffix("CDAB1234", "AB1234"), "CDAB1234");
  assert.throws(() => validateVinSuffix("CD1234", "AB1234"), { code: "INVALID_VIN" });
  assert.throws(() => validateVinSuffix("AB1234", "CDAB1234"), { code: "INVALID_VIN" });
});
test("migration preserves legacy VINs, accepts eight characters and rejects invalid lengths", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("../db/migrations/001_multi_dealership_foundation.sql", import.meta.url), "utf8"));
    const store = (await db.query("INSERT INTO dealerships (code,name) VALUES ('VINTEST','VIN test') RETURNING id")).rows[0].id;
    const demo = (await db.query(`INSERT INTO demo_records (dealership_id,scheduled_at,customer_name,unit_description,stock_number,vin_last6)
      VALUES ($1,now(),'Synthetic customer','Synthetic unit','TEST','AB1234') RETURNING id`, [store])).rows[0].id;
    await db.exec(await readFile(new URL("../db/migrations/007_vin_last8.sql", import.meta.url), "utf8"));
    assert.equal((await db.query("SELECT vin_last6 FROM demo_records WHERE id=$1", [demo])).rows[0].vin_last6, "AB1234");
    await db.query("UPDATE demo_records SET vin_last6=$2 WHERE id=$1", [demo, "CDAB1234"]);
    assert.equal((await db.query("SELECT vin_last6 FROM demo_records WHERE id=$1", [demo])).rows[0].vin_last6, "CDAB1234");
    for (const value of ["1234567", "123456789", "AB12-456"]) {
      await assert.rejects(db.query("UPDATE demo_records SET vin_last6=$2 WHERE id=$1", [demo, value]), { code: "23514" });
    }
  } finally { await db.close(); }
});
