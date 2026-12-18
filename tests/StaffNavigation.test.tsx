import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { StaffNav, SettingsNav, WorkingDealershipSelector, ShopPageHeader } from "../src/app/StaffNavigation";
import { permissionsForRole } from "../server/permissions.js";
import type { StaffIdentity } from "../src/app/StaffPage";
afterEach(cleanup);
const permissions = permissionsForRole("manager","system-admin");
const identity: StaffIdentity = { id:"support",email:"support@arrkannrv.com",displayName:"Support",globalRole:"system-admin",dealerships:[{id:"one",code:"TEST",name:"Test dealership",role:"manager",permissions}] };
test("main navigation groups personnel under Settings and preserves the operational pages", () => {
  render(<StaffNav section="settings" permissions={permissions} dealershipCode="TEST" />);
  assert.deepEqual(screen.getAllByRole("link").map((link)=>link.textContent),["Shop Status","Demo Management","Notices","KPIs","Settings"]);
  assert.equal(screen.getByRole("link",{name:"Settings"}).getAttribute("aria-current"),"page");
});
test("settings navigation keeps dealership scope and is unavailable to technicians", () => {
  const { rerender } = render(<SettingsNav dealershipCode="OTHER" tab="users" permissions={permissions} />);
  for (const link of screen.getAllByRole("link")) assert.ok(link.getAttribute("href")?.includes("dealership=OTHER"));
  assert.deepEqual(screen.getAllByRole("link").map((link)=>link.textContent),["Stores","Users","Technicians"]);
  rerender(<StaffNav section="shop" permissions={permissionsForRole("technician","user")} dealershipCode="OTHER" />);
  assert.equal(screen.queryByRole("link",{name:"Settings"}),null);
});
test("Super Users see a working-store selector with one store and can switch among their accessible stores", () => {
  const calls: string[] = [];
  const { rerender } = render(<WorkingDealershipSelector identity={identity} dealershipCode="TEST" onSelect={(code)=>calls.push(code)} />);
  assert.equal((screen.getByRole("combobox",{name:"Working dealership"}) as HTMLSelectElement).value,"TEST");
  rerender(<WorkingDealershipSelector identity={{...identity,dealerships:[...identity.dealerships,{...identity.dealerships[0],id:"two",code:"OTHER",name:"Other dealership"}]}} dealershipCode="TEST" onSelect={(code)=>calls.push(code)} />);
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"OTHER"}});
  assert.deepEqual(calls,["OTHER"]);
  rerender(<WorkingDealershipSelector identity={{...identity,globalRole:"user"}} dealershipCode="TEST" />);
  assert.equal(screen.queryByRole("combobox"),null);
});

test("Shop Status opens the TV board for the working dealership, including Carstairs", () => {
  const { rerender } = render(<ShopPageHeader dealershipCode="ATW" dealershipName="Carstairs" />);
  for (const [code,name] of [["ATW","Carstairs"],["ACE","Calgary East"],["EDM","Edmonton"]]) {
    rerender(<ShopPageHeader dealershipCode={code} dealershipName={name} />);
    const href = screen.getByRole("link",{name:"Open TV Board"}).getAttribute("href")!;
    const url = new URL(href,"https://example.invalid");
    assert.equal(url.searchParams.get("dealership"),code);
    assert.equal(url.searchParams.get("view"),"board");
    assert.equal(url.searchParams.get("layout"),"landscape");
    assert.ok(screen.getByText(`${name} · Technician`));
  }
});
