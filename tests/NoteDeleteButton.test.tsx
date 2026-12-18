import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { NoteDeleteButton } from "../src/app/NoteDeleteButton";
import { withoutActiveNote, withoutDraftNote } from "../src/app/demoNoteState";

afterEach(cleanup);
const notes = [
  { id: "b1", kind: "blocker" as const, body: "Parts delayed" },
  { id: "b2", kind: "blocker" as const, body: "Approval needed" },
  { id: "n1", kind: "note" as const, body: "Fit accessory" },
];
test("AT RISK remains for every remaining blocker and clears only with the last", () => {
  const original = { notes, blocker: "Approval needed", customer: "Synthetic" };
  const one = withoutActiveNote(original, "b2");
  assert.equal(one.blocker, "Parts delayed");
  const ordinary = withoutActiveNote(one, "n1");
  assert.equal(ordinary.blocker, "Parts delayed");
  assert.equal(withoutActiveNote(ordinary, "b1").blocker, undefined);
  assert.equal(original.notes.length, 3);
});
test("draft removals preserve the original for Cancel and only stage explicitly selected saved IDs", () => {
  const original = { notes: [...notes, { id: "new-preview-123", kind: "note" as const, body: "New note" }], noteIdsToRemove: [] as string[] };
  let draft = withoutDraftNote(original, "b1");
  draft = withoutDraftNote(draft, "new-preview-123");
  assert.deepEqual(draft.noteIdsToRemove, ["b1"]);
  assert.deepEqual(draft.notes.map(n => n.id), ["b2", "n1"]);
  assert.deepEqual(original.noteIdsToRemove, []);
  assert.equal(original.notes.length, 4);
  assert.deepEqual(withoutDraftNote(draft, "b1").noteIdsToRemove, ["b1"]);
});
test("trash control has an accessible label, never submits the form, and blocks repeated pending requests", async () => {
  let calls = 0, finish!: () => void, submits = 0;
  render(<form onSubmit={() => { submits++; }}><NoteDeleteButton label="Delete blocker: Parts delayed"
    onDelete={() => { calls++; return new Promise<void>(resolve => { finish = resolve; }); }} /></form>);
  const button = screen.getByRole("button", { name: "Delete blocker: Parts delayed" }) as HTMLButtonElement;
  fireEvent.click(button); fireEvent.click(button);
  assert.equal(button.disabled, true);
  assert.equal(calls, 1); assert.equal(submits, 0);
  finish();
  await waitFor(() => assert.equal(button.disabled, false));
});
test("failed deletion exposes an error and allows retry; save-disabled controls cannot delete", async () => {
  let calls = 0;
  const onDelete = async () => { calls++; throw new Error("Synthetic network failure"); };
  const view = render(<NoteDeleteButton label="Delete job note: Fit accessory" onDelete={onDelete} />);
  fireEvent.click(screen.getByRole("button"));
  await screen.findByRole("alert");
  assert.match(screen.getByRole("alert").textContent!, /Synthetic network failure/);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => assert.equal(calls, 2));
  view.rerender(<NoteDeleteButton label="Delete job note: Fit accessory" onDelete={onDelete} disabled />);
  fireEvent.click(screen.getByRole("button"));
  assert.equal(calls, 2);
});
