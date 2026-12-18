import React from "react";
import "./dom.js";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { render, screen, cleanup } from "@testing-library/react";
import { PortraitDemoCard } from "../src/board/PortraitDemoCard";
import type { DemoRecord } from "../src/types";

afterEach(cleanup);
const demo: DemoRecord = {
  id: "synthetic", scheduledAt: new Date("2026-11-05T19:00:00Z"), customer: "Example customer",
  unit: "2026 Synthetic RV", stockNumber: "19530", vinLast6: "V3106888",
  pdiTech: "Jett", demoTech: "Corey", stage: "in-detail", service: "complete",
  detail: "in-progress", protection: "complete",
  workItems: [
    { id: "int", catalogId: "int", name: "Interior Clean", category: "detail", status: "complete" },
    { id: "ext", catalogId: "ext", name: "Exterior Clean", category: "detail", status: "not-started" },
    { id: "paint", catalogId: "paint", name: "Paint Protection", category: "protection", status: "complete" },
  ],
};

test("magnet card keeps individual clean completion, selected ProPak and both technician assignments", () => {
  render(<PortraitDemoCard demo={demo} tone="in-detail" stageLabel="IN DETAIL" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  assert.match(screen.getByTitle("INT: complete").className, /magnet-task--complete/);
  assert.equal(screen.getByTitle("EXT: not-started").className, "");
  assert.ok(screen.getByRole("listitem", { name: "Paint Protection: complete" }));
  for (const text of ["Example customer", "19530", "V3106888", "2026 Synthetic RV", "Corey", "NOV 5", "12:00 PM", "IN DETAIL"]) {
    assert.ok(screen.getByText(text));
  }
  assert.ok(screen.getByText("✓ Jett"));
});

test("legacy card uses aggregate clean status without inventing ProPak options", () => {
  render(<PortraitDemoCard demo={{ ...demo, detail: "complete", protection: "na", workItems: undefined }}
    tone="complete" stageLabel="COMPLETE" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  assert.ok(screen.getByTitle("INT / EXT: complete"));
  assert.equal(screen.queryByRole("list"), null);
});

test("a blocker displays its full note while preserving the workflow status", () => {
  const blocker = "Thermostat on order\nConfirm arrival and finish installation before delivery.";
  render(<PortraitDemoCard demo={{ ...demo, blocker }} tone="risk" stageLabel="NEXT: COREY" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  const note = screen.getByRole("note", { name: "At risk" });
  assert.ok(note.textContent?.includes(blocker));
  assert.ok(screen.getByText("AT RISK"));
  assert.ok(screen.getByText("NEXT: COREY"));
});

test("job notes show their full text below the card without duplicating blockers", () => {
  const body = "Check the awning operation.\nCustomer requests a walkthrough of the solar controller.";
  render(<PortraitDemoCard demo={{ ...demo, blocker: "Part on order", notes: [
    { id: "note-1", type: "note", body },
    { id: "note-2", type: "note", body: "Install the supplied accessory." },
    { id: "blocker-1", type: "blocker", body: "Part on order" },
    { id: "empty", type: "note", body: "  " },
  ] }} tone="risk" stageLabel="IN DETAIL" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  const notes = screen.getByRole("note", { name: "Job notes" });
  assert.ok(notes.textContent?.includes(body));
  assert.equal(notes.querySelectorAll("li").length, 2);
  assert.ok(!notes.textContent?.includes("Part on order"));
  assert.ok(screen.getByRole("note", { name: "At risk" }));
  assert.ok(screen.getByText("IN DETAIL"));
});

test("no job notes or blocker-only notes add no empty Job Notes section", () => {
  const view = render(<PortraitDemoCard demo={demo} tone="in-detail" stageLabel="IN DETAIL" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  assert.equal(screen.queryByRole("note", { name: "Job notes" }), null);
  view.rerender(<PortraitDemoCard demo={{ ...demo, notes: [{ id: "blocker", type: "blocker", body: "Part on order" }] }}
    tone="risk" stageLabel="IN DETAIL" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  assert.equal(screen.queryByRole("note", { name: "Job notes" }), null);
});

test("continuation cards retain identity and workflow status and label continued notes", () => {
  render(<PortraitDemoCard demo={{ ...demo, notes: [{ id: "part", type: "note", body: "Remaining job instructions." }] }}
    notesContinuation={1} tone="in-detail" stageLabel="IN DETAIL" dateLabel="NOV 5" timeLabel="12:00 PM" />);
  assert.ok(screen.getByText("Job Notes (continued)"));
  assert.ok(screen.getByText("Example customer"));
  assert.ok(screen.getByText("2026 Synthetic RV"));
  assert.ok(screen.getByText("IN DETAIL"));
  assert.ok(screen.getByText("Remaining job instructions."));
});
