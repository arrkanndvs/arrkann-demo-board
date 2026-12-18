import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveStaffDealership, displayPageHref, assertDealershipPayload } from "../shared/dealershipContext.js";

test("explicit staff dealership selection cannot fall back to a different authorized store", () => {
  const calgary = { code: "ACE" }, edmonton = { code: "EDM" };
  assert.equal(resolveStaffDealership([calgary], "EDM"), null);
  assert.equal(resolveStaffDealership([edmonton], "ACE"), null);
  assert.equal(resolveStaffDealership([edmonton]), edmonton);
  assert.equal(resolveStaffDealership([calgary, edmonton], " edm "), edmonton);
  assert.equal(resolveStaffDealership([edmonton, calgary]), calgary);
  assert.equal(resolveStaffDealership([], null), null);
});
test("Board and KPI navigation retain the dealership and orientation", () => {
  for (const code of ["ACE", "ATW", "EDM"]) for (const view of ["board", "kpis"]) for (const layout of ["landscape", "portrait"]) {
    const url = new URL(displayPageHref(view, layout, code), "https://example.invalid");
    assert.equal(url.searchParams.get("dealership"), code);
    assert.equal(url.searchParams.get("view"), view);
    assert.equal(url.searchParams.get("layout"), layout);
  }
});
test("a mismatched or missing dealership response is rejected before display", () => {
  assert.doesNotThrow(() => assertDealershipPayload({ dealership: { code: "ACE" } }, "ACE"));
  assert.throws(() => assertDealershipPayload({ dealership: { code: "EDM" } }, "ACE"), /different dealership/);
  assert.throws(() => assertDealershipPayload(null, "ACE"), /different dealership/);
});
