import React from "react";
import type { DemoNote } from "../types";

export function jobNotesForDisplay(notes?: DemoNote[]) {
  return notes?.filter((note) => note.type === "note" && note.body.trim().length > 0) ?? [];
}

export function JobNotes({ notes, continued = false }: { notes?: DemoNote[]; continued?: boolean }) {
  const visible = jobNotesForDisplay(notes);
  if (!visible.length) return null;
  return (
    <div className="magnet-card__notes" role="note" aria-label="Job notes">
      <strong>{continued ? "Job Notes (continued)" : "Job Notes"}</strong>
      <ul>
        {visible.map((note) => <li key={note.id}>{note.body}</li>)}
      </ul>
    </div>
  );
}
