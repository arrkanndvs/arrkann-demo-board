import React from "react";
import type { DemoRecord, DemoWorkItem } from "../types";
import { jobNotesForDisplay } from "./JobNotes";

const selectedOptions = (items?: DemoWorkItem[]) => items?.filter((item) => item.category === "protection") ?? [];

export function portraitCardHeight(demo: DemoRecord, baseHeight: number, width: number) {
  const options = selectedOptions(demo.workItems);
  const fontSize = width < 900 ? 15 : 18;
  const columnWidth = Math.max(100, (width - 110) * (width < 600 ? .55 : .32));
  let optionHeight = 0;
  for (const item of options) {
    const lines = Math.max(1, Math.ceil((item.name.length + 2) * fontSize * .65 / columnWidth));
    optionHeight += Math.ceil(lines * fontSize * 1.2) + 4;
  }
  const customerFont = width < 900 ? 26 : 32;
  const customerLines = Math.max(1, Math.ceil((demo.customer?.length ?? 1) * customerFont * .6 / columnWidth));
  const workHeight = customerLines * customerFont * 1.15 + 32 + (options.length ? 24 + optionHeight : 0) + 40;
  const blockerFont = width < 900 ? 20 : 24;
  const blockerWidth = Math.max(100, width - (width < 600 ? 100 : 260));
  const blockerLines = demo.blocker?.split("\n").reduce((lines, text) =>
    lines + Math.max(1, Math.ceil(text.length * blockerFont * .65 / blockerWidth)), 0) ?? 0;
  const blockerHeight = blockerLines ? Math.max(76, Math.ceil(blockerLines * blockerFont * 1.25) + 44 + (width < 600 ? 32 : 0)) : 0;
  const notes = jobNotesForDisplay(demo.notes);
  const noteFont = width < 900 ? 16 : 18;
  const noteWidth = Math.max(100, width - 140);
  const notesHeight = notes.length ? 48 + notes.reduce((height, note) => {
    const lines = note.body.split("\n").reduce((total, text) =>
      total + Math.max(1, Math.ceil(text.length * noteFont * .65 / noteWidth)), 0);
    return height + lines * noteFont * 1.3 + 6;
  }, 0) : 0;
  return Math.max(baseHeight, Math.ceil(workHeight) + (width < 600 ? 120 : 0)) + (demo.sublet ? 44 : 0) + blockerHeight + Math.ceil(notesHeight);
}

export function ProPakOptions({ items, compact = false }: { items?: DemoWorkItem[]; compact?: boolean }) {
  const options = selectedOptions(items);
  if (!options.length) return null;
  return (
    <div className={compact ? "portrait-demo-card__options portrait-demo-card__options--magnet" : "portrait-demo-card__options"}>
      {!compact && <strong>ProPak options</strong>}
      <ul aria-label="Selected ProPak options">
        {options.map((item) => (
          <li key={item.id} className={item.status === "complete" ? "magnet-task--complete" : undefined} aria-label={`${item.name}: ${item.status === "complete" ? "complete" : "not started"}`}>
            <span aria-hidden="true">{item.status === "complete" ? "✓" : "○"}</span>
            <span>{item.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
