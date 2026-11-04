import { test } from "node:test";
import assert from "node:assert/strict";
import { settingsHref, resolveSettingsTab, workingDealershipHref } from "../shared/settingsNavigation.js";

test("Settings links and old personnel URLs preserve their store and destination", () => {
  for (const tab of ["stores","users","technicians"]) {
    const url = new URL(settingsHref("EDM",tab),"https://example.invalid");
    assert.equal(url.searchParams.get("dealership"),"EDM");
    assert.equal(url.searchParams.get("section"),"settings");
    assert.equal(resolveSettingsTab("settings",url.searchParams.get("tab")),tab);
  }
  assert.equal(resolveSettingsTab("users",null),"users");
  assert.equal(resolveSettingsTab("technicians",null),"technicians");
  assert.equal(resolveSettingsTab("settings","unknown"),"stores");
});
test("the working dealership switch preserves Settings tabs and operational pages", () => {
  for (const section of ["settings","shop","demos","notices","kpis"]) {
    const url = new URL(workingDealershipHref(`https://example.invalid/?view=app&section=${section}&tab=technicians&dealership=ACE`,"EDM"));
    assert.equal(url.searchParams.get("dealership"),"EDM");
    assert.equal(url.searchParams.get("section"),section);
    assert.equal(url.searchParams.get("tab"),"technicians");
  }
});
