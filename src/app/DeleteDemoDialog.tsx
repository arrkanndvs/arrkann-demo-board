import React from "react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DemoDeleteReason } from "../api/staffApi";

export function DeleteDemoDialog({ demo, onClose, onConfirm }: {
  demo: { stockNumber: string; unit: string; customer: string };
  onClose: () => void;
  onConfirm: (reason: DemoDeleteReason, reasonDetail: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [reason, setReason] = useState<DemoDeleteReason | "">("");
  const [reasonDetail, setReasonDetail] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !reason || (reason === "other" && !reasonDetail.trim())) return;
    pending.current = true;
    setDeleting(true);
    setError(null);
    try {
      await onConfirm(reason, reasonDetail.trim());
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to delete this Demo. Please try again.");
    } finally {
      pending.current = false;
      setDeleting(false);
    }
  }

  return (
    <dialog ref={dialog} className="demo-delete-dialog" aria-labelledby="demo-delete-title"
      aria-describedby="demo-delete-description"
      onCancel={(event) => { event.preventDefault(); if (!pending.current) onClose(); }}>
      <form onSubmit={confirm} aria-busy={deleting}>
        <h2 id="demo-delete-title">Delete Demo?</h2>
        <p id="demo-delete-description">Are you sure you want to remove this Demo from the board?</p>
        <div className="demo-delete-dialog__unit">
          <strong>Stock #{demo.stockNumber} · {demo.unit}</strong>
          <span>{demo.customer}</span>
        </div>
        <p>It will disappear from active views. Its record and history will be kept. There is no undo button.</p>
        <label htmlFor="demo-delete-reason">Reason for deletion</label>
        <select id="demo-delete-reason" required autoFocus value={reason} disabled={deleting}
          onChange={(event) => { setReason(event.target.value as DemoDeleteReason); setError(null); }}>
          <option value="">Select a reason</option>
          <option value="customer-cancelled">Customer cancelled</option>
          <option value="created-in-error">Created in error</option>
          <option value="other">Other</option>
        </select>
        <label htmlFor="demo-delete-explanation">{reason === "other" ? "Explanation (required)" : "Additional details (optional)"}</label>
        <textarea id="demo-delete-explanation" value={reasonDetail} maxLength={500}
          required={reason === "other"} disabled={deleting}
          onChange={(event) => setReasonDetail(event.target.value)} />
        {error && <p className="auth-message auth-message--error" role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={onClose} disabled={deleting}>Cancel</button>
          <button type="submit" className="staff-danger-button"
            disabled={deleting || !reason || (reason === "other" && !reasonDetail.trim())}>
            {deleting ? "Deleting…" : "Delete Demo"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
