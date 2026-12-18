import React, { useState } from "react";

export function NoteDeleteButton({ label, onDelete, disabled = false }: {
  label: string;
  onDelete: () => void | Promise<void>;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    if (pending || disabled) return;
    setPending(true);
    setError(null);
    try { await onDelete(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to delete this note. Try again."); }
    finally { setPending(false); }
  }
  return <div className="note-delete">
    <button type="button" className="note-delete__button" aria-label={label}
      disabled={pending || disabled} onClick={() => void remove()}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
      </svg>
      {pending ? "Deleting…" : "Delete"}
    </button>
    {error && <p className="note-delete__error" role="alert">{error}</p>}
  </div>;
}
