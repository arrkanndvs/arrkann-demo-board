import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";
import { DeleteDemoDialog } from "../src/app/DeleteDemoDialog";

afterEach(cleanup);
const demo = { stockNumber: "12345", unit: "2026 Rockwood 2608BS", customer: "Test customer" };
const noop = () => {};
test("opening shows identifying details and cannot delete without a reason", () => {
  let calls = 0;
  render(<DeleteDemoDialog demo={demo} onClose={noop} onConfirm={async () => { calls++; }} />);
  assert.ok(screen.getByText(/Stock #12345/));
  assert.ok(screen.getByText(demo.customer));
  assert.equal((screen.getByRole("button", { name: "Delete Demo" }) as HTMLButtonElement).disabled, true);
  fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
  assert.equal(calls, 0);
});
test("Cancel and Escape close without calling deletion", () => {
  let calls = 0, closed = 0;
  render(<DeleteDemoDialog demo={demo} onClose={() => { closed++; }} onConfirm={async () => { calls++; }} />);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent(screen.getByRole("dialog"), new window.Event("cancel", { bubbles: true, cancelable: true }));
  assert.equal(closed, 2);
  assert.equal(calls, 0);
});
test("Other needs an explanation; only the final confirmation invokes deletion", async () => {
  const calls: unknown[] = [];
  render(<DeleteDemoDialog demo={demo} onClose={noop} onConfirm={async (...args) => { calls.push(args); }} />);
  fireEvent.change(screen.getByLabelText("Reason for deletion"), { target: { value: "other" } });
  assert.equal((screen.getByRole("button", { name: "Delete Demo" }) as HTMLButtonElement).disabled, true);
  fireEvent.change(screen.getByLabelText("Explanation (required)"), { target: { value: "  Duplicate  " } });
  assert.equal(calls.length, 0);
  fireEvent.click(screen.getByRole("button", { name: "Delete Demo" }));
  await waitFor(() => assert.deepEqual(calls, [["other", "Duplicate"]]));
});
test("pending requests block duplicate confirmation and cancellation; failure permits retry", async () => {
  let calls = 0, closed = 0;
  let reject!: (reason: Error) => void;
  render(<DeleteDemoDialog demo={demo} onClose={() => { closed++; }} onConfirm={() => {
    calls++; return new Promise<void>((_, rejectPromise) => { reject = rejectPromise; });
  }} />);
  fireEvent.change(screen.getByLabelText("Reason for deletion"), { target: { value: "customer-cancelled" } });
  fireEvent.click(screen.getByRole("button", { name: "Delete Demo" }));
  const form = screen.getByRole("dialog").querySelector("form")!;
  fireEvent.submit(form);
  fireEvent(screen.getByRole("dialog"), new window.Event("cancel", { bubbles: true, cancelable: true }));
  assert.equal(calls, 1);
  assert.equal(closed, 0);
  assert.equal((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled, true);
  reject(new Error("Permission denied"));
  await waitFor(() => assert.equal(screen.getByRole("alert").textContent, "Permission denied"));
  assert.equal((screen.getByRole("button", { name: "Delete Demo" }) as HTMLButtonElement).disabled, false);
});
