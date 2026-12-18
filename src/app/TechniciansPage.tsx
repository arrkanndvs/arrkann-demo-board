import React, { useEffect, useState, type FormEvent } from "react";
import type { StaffTechnician } from "../api/staffApi";

type Draft = { id?: string; displayName: string; active: boolean; shared?: boolean };
export function TechniciansPage({ dealershipCode, dealershipName, loadTechnicians, saveTechnician }: {
  dealershipCode: string;
  dealershipName: string;
  loadTechnicians: (code: string) => Promise<{ technicians: StaffTechnician[] }>;
  saveTechnician: (code: string, draft: Draft) => Promise<unknown>;
}) {
  const [technicians, setTechnicians] = useState<StaffTechnician[]>([]);
  const [draft, setDraft] = useState<Draft>({ displayName: "", active: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function reload() {
    const result = await loadTechnicians(dealershipCode);
    setTechnicians(result.technicians);
  }
  useEffect(() => {
    let mounted = true;
    void loadTechnicians(dealershipCode).then((result) => {
      if (mounted) setTechnicians(result.technicians);
    }).catch((failure) => {
      if (mounted) setError(failure instanceof Error ? failure.message : "Unable to load technicians");
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [dealershipCode, loadTechnicians]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || loading || !draft.displayName.trim()) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await saveTechnician(dealershipCode, { ...draft, displayName: draft.displayName.trim() });
      setMessage(`${draft.displayName.trim()} saved.`);
      setDraft({ displayName: "", active: true });
      await reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save technician");
    } finally { setSaving(false); }
  }

  return (
    <section className="technicians-page">
      <div><h1>Technicians</h1><p>Manage the {dealershipName} roster used for both Demo Tech and PDI Tech assignments.</p></div>
      <p>Deactivated technicians are removed from new assignment choices. Existing demo assignments are kept. Adding a technician does not create a sign-in account.</p>
      {error && <div role="alert" className="auth-message auth-message--error">{error} <button type="button" disabled={saving} onClick={() => {
        setLoading(true); setError(null);
        void reload().catch((failure) => setError(failure instanceof Error ? failure.message : "Unable to load technicians")).finally(() => setLoading(false));
      }}>Reload roster</button></div>}
      {message && <p role="status" className="auth-message">{message}</p>}
      <div className="technicians-layout">
        <div className="technicians-roster">
          <h2>Dealership roster</h2>
          {loading ? <p>Loading technicians…</p> : technicians.length === 0 ? <p>No technicians yet. Add your first technician to populate the Demo Tech and PDI Tech lists.</p> : (
            <ul>{technicians.map((technician) => <li key={technician.id}>
              <div><strong>{technician.displayName}</strong><small>{technician.active ? "Active" : "Inactive"}{technician.shared ? " · Shared employee" : ""}</small></div>
              <button type="button" className="staff-secondary-button" disabled={saving} aria-label={`Edit ${technician.displayName}`} onClick={() => { setDraft({ ...technician }); setError(null); setMessage(null); }}>Edit</button>
            </li>)}</ul>
          )}
        </div>
        <form className="technicians-editor" onSubmit={save}>
          <h2>{draft.id ? "Edit technician" : "Add technician"}</h2>
          <label>Technician name<input required maxLength={80} value={draft.displayName} disabled={saving || loading || draft.shared} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} /></label>
          {draft.shared && <small>This employee is shared with another dealership. Names are managed centrally; active status here applies to this dealership.</small>}
          <label className="technicians-active"><input type="checkbox" checked={draft.active} disabled={saving || loading} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />Active for new assignments</label>
          <div className="technicians-actions">
            <button type="submit" className="staff-primary-button" disabled={saving || loading || !draft.displayName.trim()}>{saving ? "Saving…" : "Save technician"}</button>
            {draft.id && <button type="button" className="staff-secondary-button" disabled={saving} onClick={() => { setDraft({ displayName: "", active: true }); setError(null); }}>Cancel</button>}
          </div>
        </form>
      </div>
    </section>
  );
}
