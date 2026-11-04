import React, { useEffect, useState, type FormEvent } from "react";
import type { ManagedStoreUser, SaveStoreUserPayload, StaffUserRole } from "../api/staffApi";
import { staffAccessLabel } from "../../shared/staffRoles.js";

const freshDraft = (): SaveStoreUserPayload => ({ displayName: "", email: "", role: "technician", active: true });
const roleNames = { technician: "Technician", admin: "Admin", manager: "Manager" };

export function UsersPage({ dealershipCode, dealershipName, currentUserId, loadUsers, saveUser }: {
  dealershipCode: string;
  dealershipName: string;
  currentUserId: string;
  loadUsers: (code: string) => Promise<{ users: ManagedStoreUser[] }>;
  saveUser: (code: string, user: SaveStoreUserPayload) => Promise<unknown>;
}) {
  const [users, setUsers] = useState<ManagedStoreUser[]>([]);
  const [draft, setDraft] = useState(freshDraft);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const signInUrl = `${window.location.origin}/?view=app&dealership=${encodeURIComponent(dealershipCode)}`;
  async function reload() { setUsers((await loadUsers(dealershipCode)).users); }
  useEffect(() => {
    let mounted = true;
    void loadUsers(dealershipCode).then((data) => { if (mounted) setUsers(data.users); })
      .catch((failure) => { if (mounted) setError(failure instanceof Error ? failure.message : "Unable to load users"); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [dealershipCode, loadUsers]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || loading) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await saveUser(dealershipCode, draft);
      setMessage(`User access saved for ${dealershipName}.`);
      setDraft(freshDraft());
      await reload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save user access"); }
    finally { setSaving(false); }
  }

  const term = search.trim().toLowerCase();
  const visible = users.filter((user) => `${user.displayName} ${user.email ?? ""}`.toLowerCase().includes(term));
  return (
    <section className="technicians-page users-page">
      <div><h1>Users</h1><p>Manage sign-in access to {dealershipName}. Changes apply only to this dealership.</p></div>
      <p>Technicians update shop progress. Admins also manage demos and notices. Managers also manage KPIs, technicians and users. Super Users can administer every dealership using the dealership selector.</p>
      {error && <div role="alert" className="auth-message auth-message--error">{error} <button type="button" disabled={saving} onClick={() => {
        setLoading(true); setError(null);
        void reload().catch((failure) => setError(failure instanceof Error ? failure.message : "Unable to load users")).finally(() => setLoading(false));
      }}>Reload users</button></div>}
      {message && <p role="status" className="auth-message">{message}</p>}
      <div className="technicians-layout">
        <div className="technicians-roster">
          <h2>Dealership users</h2>
          <label>Find a user<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          {loading ? <p>Loading users…</p> : visible.length === 0 ? <p>No users found for this dealership.</p> : <ul>{visible.map((user) => <li key={user.id}>
            <div><strong>{user.displayName}{user.id === currentUserId ? " (you)" : ""}</strong>
              <small>{user.email ?? "No email configured"}</small>
              <small>{staffAccessLabel(user.globalRole, user.role)} · {!user.accountActive ? "Account disabled centrally" : user.globalRole === "corporate" || user.globalRole === "system-admin" ? "All dealerships" : !user.active ? "Store access disabled" : user.accountLinked ? "Active" : "Approved — awaiting first sign-in"}</small>
              {!user.editable && <small>Administered centrally</small>}
            </div>
            <button className="staff-secondary-button" type="button" disabled={saving || !user.editable || user.id === currentUserId}
              aria-label={`Edit access for ${user.email ?? user.displayName}`} onClick={() => {
                setDraft({ id: user.id, displayName: user.displayName, email: user.email ?? "", role: user.role, active: user.active });
                setError(null); setMessage(null);
              }}>Edit</button>
          </li>)}</ul>}
        </div>
        <form className="technicians-editor" onSubmit={save}>
          <h2>{draft.id ? "Edit dealership access" : "Add dealership user"}</h2>
          <label>Name<input required maxLength={80} value={draft.displayName ?? ""} disabled={saving || loading || Boolean(draft.id)} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} /></label>
          <label>ArrKann email<input type="email" required maxLength={254} value={draft.email ?? ""} disabled={saving || loading || Boolean(draft.id)} onChange={(event) => setDraft({ ...draft, email: event.target.value })} /></label>
          <label>Dealership role<select value={draft.role} disabled={saving || loading} onChange={(event) => setDraft({ ...draft, role: event.target.value as StaffUserRole })}>
            {Object.entries(roleNames).map(([role, name]) => <option key={role} value={role}>{name}</option>)}
          </select></label>
          <label className="technicians-active"><input type="checkbox" checked={draft.active} disabled={saving || loading} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />Access enabled for {dealershipName}</label>
          <p>Disabling access here keeps the account and its other dealership access intact. Your own manager access and the last signed-in manager are protected.</p>
          <div className="technicians-actions">
            <button className="staff-primary-button" type="submit" disabled={saving || loading || (!draft.id && (!draft.displayName?.trim() || !draft.email?.trim()))}>{saving ? "Saving…" : "Save user access"}</button>
            {draft.id && <button className="staff-secondary-button" type="button" disabled={saving} onClick={() => { setDraft(freshDraft()); setError(null); }}>Cancel</button>}
          </div>
        </form>
      </div>
      <div className="users-setup">
        <h2>Account setup</h2>
        <p>After approving access, share this link with the user. They can create their account with the approved email, or use the password-reset option for an existing account. No email is sent from this screen.</p>
        <a href={signInUrl}>{signInUrl}</a>
        <p>Technician assignment names are managed separately on the Technicians page.</p>
      </div>
    </section>
  );
}
