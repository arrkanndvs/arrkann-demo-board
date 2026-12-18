import { test } from "node:test";
import assert from "node:assert/strict";
import { paginatePortraitGroups } from "../src/board/pagination";

const group = (key: string, demos: number[]) => ({ key, date: new Date("2026-11-05"), demos });

test("a busy day splits at seven without losing or reordering demos", () => {
  const demos = Array.from({ length: 17 }, (_, i) => i);
  const pages = paginatePortraitGroups([group("today", demos)], 1600, 184);
  assert.deepEqual(pages.map((page) => page.flatMap((g) => g.demos).length), [7, 7, 3]);
  assert.deepEqual(pages.flatMap((page) => page.flatMap((g) => g.demos)), demos);
  assert.ok(pages.every((page) => page[0].key === "today"));
});

test("day headings count against available screen space", () => {
  const groups = Array.from({ length: 7 }, (_, i) => group(String(i), [i]));
  const pages = paginatePortraitGroups(groups, 1400, 184);
  assert.deepEqual(pages.map((p) => p.length), [6, 1]);
  assert.equal(groups[0].demos.length, 1);
});

test("resizing a shorter screen produces more pages while preserving chronology", () => {
  const groups = [group("today", [1, 2, 3, 4]), group("tomorrow", [5, 6, 7, 8])];
  const pages = paginatePortraitGroups(groups, 820, 184);
  assert.deepEqual(pages.map((page) => page.flatMap((g) => g.demos).length), [4, 4]);
  assert.deepEqual(pages.flatMap((page) => page.flatMap((g) => g.demos)), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(paginatePortraitGroups([], 820, 184), []);
});
