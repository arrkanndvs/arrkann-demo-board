import type { DemoRecord } from "../types";
import { jobNotesForDisplay } from "./JobNotes";

export type PortraitDisplayDemo = DemoRecord & { displaySourceId?: string; notesContinuation?: number };

// The supplied measurer uses the real card width, fonts and wrapped content.
export function fitPortraitJobNotes(demos: DemoRecord[], maxHeight: number, measure: (demo: PortraitDisplayDemo) => number) {
  const fitted: PortraitDisplayDemo[] = [];
  const heights: Record<string, number> = {};
  const add = (demo: PortraitDisplayDemo) => {
    const height = measure(demo);
    if (height > maxHeight) throw new RangeError("A complete demo card cannot fit this window height.");
    fitted.push(demo);
    heights[demo.id] = height;
  };
  for (const demo of demos) {
    if (measure(demo) <= maxHeight) { add(demo); continue; }
    const notes = jobNotesForDisplay(demo.notes);
    if (!notes.length) { add(demo); continue; }
    let remaining = notes.map((note) => note.body).join("\n\n");
    let part = 0;
    while (remaining.length) {
      const candidate = (body: string): PortraitDisplayDemo => ({
        ...demo, id: `${demo.id}:notes:${part}`, displaySourceId: demo.id, notesContinuation: part,
        notes: [{ id: `${demo.id}:note-part:${part}`, type: "note", body }],
      });
      let low = 1, high = remaining.length, best = 0;
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        if (measure(candidate(remaining.slice(0, middle))) <= maxHeight) { best = middle; low = middle + 1; }
        else high = middle - 1;
      }
      if (!best) {
        if (part > 0) throw new RangeError("A complete demo card cannot fit this window height.");
        add({ ...demo, notes: demo.notes?.filter((note) => note.type !== "note") });
        part++;
        continue;
      }
      if (best < remaining.length) {
        const boundary = remaining.lastIndexOf(" ", best - 1);
        if (boundary > best * .65) best = boundary + 1;
      }
      add(candidate(remaining.slice(0, best)));
      remaining = remaining.slice(best);
      part++;
    }
  }
  return { demos: fitted, heights };
}

export function measurePortraitLayout(demos: DemoRecord[], container: HTMLElement, maxHeight: number, minimum: number) {
  const templates = new Map(Array.from(container.children).map((node) => [
    (node as HTMLElement).dataset.demoId, node as HTMLElement,
  ]));
  return fitPortraitJobNotes(demos, maxHeight, (demo) => {
    const template = templates.get(demo.displaySourceId ?? demo.id);
    if (!template) throw new Error("Missing card measurement template");
    const clone = template.cloneNode(true) as HTMLElement;
    clone.classList.toggle("magnet-card--notes-continuation", Boolean(demo.notesContinuation));
    const notes = jobNotesForDisplay(demo.notes);
    const panel = clone.querySelector(".magnet-card__notes");
    if (!notes.length) panel?.remove();
    else if (panel) {
      panel.querySelector("strong")!.textContent = demo.notesContinuation ? "Job Notes (continued)" : "Job Notes";
      const list = panel.querySelector("ul")!;
      list.replaceChildren(...notes.map((note) => {
        const item = document.createElement("li"); item.textContent = note.body; return item;
      }));
    }
    clone.style.minHeight = "0";
    clone.style.height = "auto";
    container.appendChild(clone);
    try { return Math.max(minimum, Math.ceil(clone.getBoundingClientRect().height) + 10); }
    finally { clone.remove(); }
  });
}
