import { test } from "node:test";
import assert from "node:assert/strict";
import { fitPortraitJobNotes, type PortraitDisplayDemo } from "../src/board/portraitLayout";
import { paginatePortraitGroups } from "../src/board/pagination";
import { jobNotesForDisplay } from "../src/board/JobNotes";
import type { DemoRecord } from "../src/types";

const demo = (body: string): DemoRecord => ({
  id: "original", customer: "Synthetic", scheduledAt: new Date("2026-11-30T19:00:00Z"),
  stage: "in-detail", blocker: "Part on order", notes: [{ id: "job", type: "note", body }],
} as DemoRecord);
const text = (item: DemoRecord) => jobNotesForDisplay(item.notes).map((note) => note.body).join("\n\n");
const measure = (item: PortraitDisplayDemo) => (item.notesContinuation ? 80 : 180)
  + (text(item).length ? 40 + Math.ceil(text(item).length / 20) * 24 : 0);

test("short notes stay on their original card without changing saved data", () => {
  const original = demo("Short instruction.");
  const result = fitPortraitJobNotes([original], 340, measure);
  assert.equal(result.demos[0], original);
  assert.equal(result.demos.length, 1);
  assert.equal(result.heights.original, measure(original));
});

test("oversized notes continue on fitted cards without losing characters, order, stage or blocker", () => {
  const original = demo("Check the supplied accessories and complete the work before delivery. ".repeat(15));
  original.notes!.push({ id: "second", type: "note", body: "Second note.\nKeep this line break." });
  const saved = JSON.stringify(original);
  const result = fitPortraitJobNotes([original], 340, measure);
  assert.ok(result.demos.length > 1);
  assert.equal(result.demos.map(text).join(""), text(original));
  assert.equal(JSON.stringify(original), saved);
  assert.equal(new Set(result.demos.map((item) => item.id)).size, result.demos.length);
  for (const item of result.demos) {
    assert.ok(result.heights[item.id] <= 340);
    assert.equal(item.displaySourceId, original.id);
    assert.equal(item.stage, original.stage);
    assert.equal(item.blocker, original.blocker);
  }
  const pages = paginatePortraitGroups([{ key: "day", date: original.scheduledAt, demos: result.demos }], 700, 180, (item) => result.heights[item.id]);
  for (const page of pages) assert.ok(36 + page.flatMap((group) => group.demos).reduce((sum, item) => sum + result.heights[item.id], 0) <= 700);
  assert.equal(pages.flatMap((page) => page.flatMap((group) => group.demos)).length, result.demos.length);
});

test("notes can begin on a continuation when the main card has no room for even one line", () => {
  const original = demo("Keep all these words.");
  const result = fitPortraitJobNotes([original], 300, (item) => item.notesContinuation ? 150 + text(item).length : text(item).length ? 400 : 280);
  assert.equal(result.demos.length, 2);
  assert.equal(text(result.demos[0]), "");
  assert.equal(text(result.demos[1]), text(original));
  assert.equal(result.demos[1].notesContinuation, 1);
});

test("an impossibly short window fails explicitly instead of accepting an overflowing card", () => {
  assert.throws(() => fitPortraitJobNotes([{ ...demo(""), notes: [] }], 100, () => 200), RangeError);
});
