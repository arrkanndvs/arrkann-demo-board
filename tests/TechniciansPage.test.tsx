import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { TechniciansPage } from "../src/app/TechniciansPage";
import { TechnicianSelect } from "../src/app/TechnicianSelect";

afterEach(cleanup);
const roster = [{ id: "active-id", displayName: "Active tech", active: true, shared: false }, { id: "inactive-id", displayName: "Inactive tech", active: false, shared: false }];
test("assignment options come from the roster without existing demos, and preserve inactive current assignments", () => {
  const selected: unknown[] = [];
  const view = render(<TechnicianSelect label="Demo Tech" name="—" technicians={roster} onChange={(...args) => selected.push(args)} />);
  assert.ok(screen.getByRole("option", { name: "Active tech" }));
  assert.equal(screen.queryByRole("option", { name: "Inactive tech" }), null);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "active-id" } });
  assert.deepEqual(selected, [["active-id", "Active tech"]]);
  view.rerender(<TechnicianSelect label="PDI Tech" name="Inactive tech" employeeId="inactive-id" technicians={roster} onChange={() => {}} />);
  assert.equal((screen.getByRole("combobox") as HTMLSelectElement).value, "inactive-id");
  assert.equal((screen.getByRole("option", { name: /current assignment/ }) as HTMLOptionElement).disabled, true);
});
test("empty roster can be populated and edit can deactivate; failed saves retain the draft", async () => {
  let items = [...roster];
  let fail = false;
  const saves: unknown[] = [];
  render(<TechniciansPage dealershipCode="TEST" dealershipName="Test store"
    loadTechnicians={async () => ({ technicians: items })}
    saveTechnician={async (code, draft) => {
      saves.push({ code, ...draft });
      if (fail) throw new Error("Synthetic save failed");
      items = items.map((tech) => tech.id === draft.id ? { ...tech, active: draft.active } : tech);
    }} />);
  await screen.findByRole("button", { name: "Edit Active tech" });
  fireEvent.click(screen.getByRole("button", { name: "Edit Active tech" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Active for new assignments" }));
  fireEvent.click(screen.getByRole("button", { name: "Save technician" }));
  await waitFor(() => assert.equal(saves.length, 1));
  assert.deepEqual(saves[0], { code: "TEST", ...roster[0], active: false });
  await screen.findByText("Active tech saved.");
  fail = true;
  fireEvent.change(screen.getByLabelText("Technician name"), { target: { value: "New tech" } });
  fireEvent.click(screen.getByRole("button", { name: "Save technician" }));
  await screen.findByRole("alert");
  assert.equal((screen.getByLabelText("Technician name") as HTMLInputElement).value, "New tech");
});
