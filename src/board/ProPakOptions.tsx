import React from "react";
import type { DemoRecord, DemoWorkItem } from "../types";

const selectedOptions = (items?: DemoWorkItem[]) => items?.filter((item) => item.category === "protection") ?? [];

export function portraitCardHeight(demo: DemoRecord, baseHeight: number, width: number) {
  const options = selectedOptions(demo.workItems);
  const columns = width < 600 ? 1 : width < 900 ? 2 : 3;
  const fontSize = width < 900 ? 15 : 18;
  const columnWidth = Math.max(80, (width - 200) / columns);
  let extra = 0;
  for (let i = 0; i < options.length; i += columns) {
    const lines = Math.max(...options.slice(i, i + columns).map((item) =>
      Math.max(1, Math.ceil((item.name.length + 2) * fontSize * .65 / columnWidth))));
    extra += Math.ceil(lines * fontSize * 1.2) + 18;
  }
  return baseHeight + extra + (demo.blocker ? 32 : 0);
}

export function ProPakOptions({ items }: { items?: DemoWorkItem[] }) {
  const options = selectedOptions(items);
  if (!options.length) return null;
  return (
    <div className="portrait-demo-card__options">
      <strong>ProPak options</strong>
      <ul aria-label="Selected ProPak options">
        {options.map((item) => (
          <li key={item.id} aria-label={`${item.name}: ${item.status === "complete" ? "complete" : "not started"}`}>
            <span aria-hidden="true">{item.status === "complete" ? "✓" : "○"}</span>
            <span>{item.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
