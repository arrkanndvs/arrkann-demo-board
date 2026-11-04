import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, screen, cleanup } from "@testing-library/react";
import { ProPakOptions, portraitCardHeight } from "../src/board/ProPakOptions";
import { paginatePortraitGroups } from "../src/board/pagination";
import type { DemoRecord, DemoWorkItem } from "../src/types";

afterEach(cleanup);
const items: DemoWorkItem[] = [
  { id: "clean", catalogId: "clean", name: "Interior Clean", category: "detail", status: "not-started" },
  { id: "paint", catalogId: "paint", name: "Paint Protection", category: "protection", status: "complete" },
  { id: "mouse", catalogId: "mouse", name: "Mouse Protection", category: "protection", status: "not-started" },
];

test("portrait card lists only assigned protection options and shows each completion status", () => {
  render(<ProPakOptions items={items} />);
  assert.ok(screen.getByRole("list", { name: "Selected ProPak options" }));
  assert.equal(screen.getAllByRole("listitem").length, 2);
  assert.ok(screen.getByRole("listitem", { name: "Paint Protection: complete" }));
  assert.ok(screen.getByRole("listitem", { name: "Mouse Protection: not started" }));
  assert.equal(screen.queryByText("Interior Clean"), null);
});

test("no assigned options or legacy missing work items adds no empty list", () => {
  const view = render(<ProPakOptions />);
  assert.equal(screen.queryByRole("list"), null);
  view.rerender(<ProPakOptions items={items.filter((item) => item.category === "detail")} />);
  assert.equal(screen.queryByRole("list"), null);
});

test("pagination reserves space for ProPak rows and retains every demo", () => {
  const demos = Array.from({ length: 7 }, (_, index) => ({
    id: String(index), workItems: index === 0 ? items : [],
  } as DemoRecord));
  const height = (demo: DemoRecord) => portraitCardHeight(demo, 184, 1080);
  assert.equal(height(demos[1]), 184);
  assert.ok(height(demos[0]) > height(demos[1]));
  const pages = paginatePortraitGroups([{ key: "today", date: new Date(), demos }], 1324, 184, height);
  assert.deepEqual(pages.map((page) => page[0].demos.length), [6, 1]);
  assert.deepEqual(pages.flatMap((page) => page.flatMap((group) => group.demos.map((demo) => demo.id))), demos.map((demo) => demo.id));
});

test("card height reserves space for the full blocker banner, including wrapped and multiline notes", () => {
  const demo = { customer: "Example" } as DemoRecord;
  const plain = portraitCardHeight(demo, 184, 1080);
  const short = portraitCardHeight({ ...demo, blocker: "Thermostat on order" }, 184, 1080);
  const long = portraitCardHeight({ ...demo, blocker: "Confirm part arrival and finish installation before delivery. ".repeat(8) }, 184, 1080);
  const multiline = portraitCardHeight({ ...demo, blocker: "First\nSecond\nThird" }, 184, 1080);
  assert.ok(short >= plain + 64);
  assert.ok(long > short);
  assert.ok(multiline > short);
});

test("pagination accounts for wrapped job notes and preserves every demo", () => {
  const notes = [{ id: "job", type: "note" as const, body: "Check all requested accessories before delivery. ".repeat(12) }];
  const demos = Array.from({ length: 8 }, (_, index) => ({ id: String(index), customer: "Example", notes: index === 2 ? notes : [] } as DemoRecord));
  const height = (demo: DemoRecord) => portraitCardHeight(demo, 184, 1080);
  assert.ok(height(demos[2]) > height(demos[0]));
  const pages = paginatePortraitGroups([{ key: "today", date: new Date(), demos }], 1400, 184, height);
  for (const page of pages) assert.ok(36 + page[0].demos.reduce((total, demo) => total + height(demo), 0) <= 1400);
  assert.deepEqual(pages.flatMap((page) => page.flatMap((group) => group.demos.map((demo) => demo.id))), demos.map((demo) => demo.id));
});
