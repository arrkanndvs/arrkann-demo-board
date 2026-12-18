import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { UsersPage } from "../src/app/UsersPage";

afterEach(cleanup);
const manager = { id: "self", displayName: "Manager", email: "manager@arrkannrv.com", role: "manager" as const, globalRole: "user" as const, active: true, accountActive: true, accountLinked: true, editable: true };
const staff = { ...manager, id: "staff", displayName: "Staff", email: "staff@arrkannrv.com", role: "technician" as const, accountLinked: false };
test("manager can approve a user for this dealership; own access is protected and onboarding stays separate", async () => {
  const calls: unknown[] = [];
  render(<UsersPage dealershipCode="TEST" dealershipName="Test store" currentUserId="self"
    loadUsers={async () => ({ users: [manager,staff] })} saveUser={async (...args) => { calls.push(args); }} />);
  const self = await screen.findByRole("button", { name: "Edit access for manager@arrkannrv.com" });
  assert.equal((self as HTMLButtonElement).disabled, true);
  assert.ok(screen.getByText("Approved — awaiting first sign-in", { exact: false }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "New User" } });
  fireEvent.change(screen.getByLabelText("ArrKann email"), { target: { value: "new@arrkannrv.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Save user access" }));
  await waitFor(() => assert.deepEqual(calls, [["TEST", { displayName: "New User", email: "new@arrkannrv.com", role: "technician", active: true }]]));
  assert.ok(screen.getByRole("link", { name: /dealership=TEST/ }));
});
test("editing a store role or access keeps account identity read-only and retains failed drafts", async () => {
  let rejected = false;
  render(<UsersPage dealershipCode="TEST" dealershipName="Test store" currentUserId="self"
    loadUsers={async () => ({ users: [manager,staff] })} saveUser={async () => { rejected = true; throw new Error("Synthetic permission error"); }} />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit access for staff@arrkannrv.com" }));
  assert.equal((screen.getByLabelText("ArrKann email") as HTMLInputElement).disabled, true);
  fireEvent.change(screen.getByLabelText("Dealership role"), { target: { value: "admin" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Access enabled for Test store" }));
  fireEvent.click(screen.getByRole("button", { name: "Save user access" }));
  await screen.findByRole("alert");
  assert.equal(rejected, true);
  assert.equal((screen.getByLabelText("Dealership role") as HTMLSelectElement).value, "admin");
  assert.equal((screen.getByRole("checkbox") as HTMLInputElement).checked, false);
});

test("Super User access is labelled across stores and cannot be granted or revoked locally", async () => {
  const support = { ...manager, id: "support", displayName: "Support", email: "support@arrkannrv.com", globalRole: "system-admin" as const, active: false, editable: false };
  render(<UsersPage dealershipCode="TEST" dealershipName="Test store" currentUserId="self"
    loadUsers={async () => ({ users: [manager,support] })} saveUser={async () => { throw new Error("Must not save"); }} />);
  await screen.findByText("Super User · All dealerships");
  assert.equal((screen.getByRole("button", { name: "Edit access for support@arrkannrv.com" }) as HTMLButtonElement).disabled, true);
  assert.equal(screen.queryByRole("option", { name: "Super User" }), null);
});
