interface Note { id: string; kind: "note" | "blocker"; body: string }

export function withoutActiveNote<T extends { notes: Note[]; blocker?: string }>(demo: T, noteId: string): T {
  const notes = demo.notes.filter(note => note.id !== noteId);
  return { ...demo, notes, blocker: [...notes].reverse().find(note => note.kind === "blocker")?.body };
}

export function withoutDraftNote<T extends { notes: Note[]; noteIdsToRemove: string[] }>(draft: T, noteId: string): T {
  return {
    ...draft,
    notes: draft.notes.filter(note => note.id !== noteId),
    noteIdsToRemove: noteId.includes("-preview-") ? draft.noteIdsToRemove
      : [...new Set([...draft.noteIdsToRemove, noteId])],
  };
}
