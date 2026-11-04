import React, { useEffect, useState, type FormEvent } from "react";
import type { ManagedStore, StoreSettingsDraft } from "../api/staffApi";
import { settingsHref } from "../../shared/settingsNavigation.js";

const freshStore = (): StoreSettingsDraft => ({ code: "", name: "", timezone: "America/Edmonton", active: true, defaultLayout: "landscape", boardFirstPageSeconds: 15, boardOtherPageSeconds: 10, noticeDisplaySeconds: 15, kpisEnabled: true, noticesEnabled: true });
export function StoresPage({ dealershipCode, canManageStores, loadStores, saveStore, onSaved }: {
  dealershipCode: string;
  canManageStores: boolean;
  loadStores: (code: string) => Promise<{ stores: ManagedStore[] }>;
  saveStore: (draft: StoreSettingsDraft) => Promise<{ store: ManagedStore }>;
  onSaved: (store: ManagedStore) => void;
}) {
  const [stores, setStores] = useState<ManagedStore[]>([]);
  const [draft, setDraft] = useState(freshStore);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    void loadStores(dealershipCode).then(({ stores: rows }) => {
      if (!mounted) return;
      setStores(rows);
      setDraft(rows.find((row) => row.code === dealershipCode) ?? freshStore());
    }).catch((failure) => { if (mounted) setError(failure instanceof Error ? failure.message : "Unable to load stores"); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [dealershipCode, loadStores]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || loading) return;
    setSaving(true); setError(null);
    try { const result = await saveStore(draft); onSaved(result.store); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save store settings"); }
    finally { setSaving(false); }
  }
  return <section className="technicians-page stores-page">
    <h2>Stores</h2>
    <p>{canManageStores ? "Add dealerships and manage their display settings. Use Working dealership in the header to choose where you are working." : "Manage your dealership name, time zone and board display settings."}</p>
    {error && <div role="alert" className="auth-message auth-message--error">{error} <button type="button" onClick={() => window.location.reload()}>Reload settings</button></div>}
    {loading ? <p>Loading store settings…</p> : <div className="technicians-layout">
      <div className="technicians-roster">
        <h3>Dealerships</h3>
        <ul>{stores.map((store) => <li key={store.id}>
          <div><strong>{store.name}</strong><small>{store.code} · {store.active ? "Active" : "Inactive"}{store.code === dealershipCode ? " · Working dealership" : ""}</small>
            {store.active && store.code !== dealershipCode && <a href={settingsHref(store.code)}>Work in this store</a>}</div>
          <button type="button" className="staff-secondary-button" disabled={saving} onClick={() => { setDraft({ ...store }); setError(null); }} aria-label={`Edit ${store.name}`}>Edit</button>
        </li>)}</ul>
        {canManageStores && <button type="button" className="staff-primary-button" disabled={saving} onClick={() => { setDraft(freshStore()); setError(null); }}>Add dealership</button>}
      </div>
      {(draft.id || canManageStores) && <form className="technicians-editor" onSubmit={save}>
        <h3>{draft.id ? `Store settings: ${draft.name}` : "Add dealership"}</h3>
        <label>Store code<input required maxLength={16} value={draft.code} disabled={saving || Boolean(draft.id)} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} /></label>
        <label>Store name<input required maxLength={100} value={draft.name} disabled={saving} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Time zone<input required value={draft.timezone} disabled={saving} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} /><small>For example, America/Edmonton</small></label>
        <label>Default board layout<select value={draft.defaultLayout} disabled={saving} onChange={(event) => setDraft({ ...draft, defaultLayout: event.target.value as "landscape" | "portrait" })}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label>
        {([["boardFirstPageSeconds","First board page (seconds)"],["boardOtherPageSeconds","Other board pages (seconds)"],["noticeDisplaySeconds","Notice pages (seconds)"]] as const).map(([key,label]) => <label key={key}>{label}<input type="number" min={5} max={120} step={1} required disabled={saving} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })} /></label>)}
        <label className="technicians-active"><input type="checkbox" checked={draft.kpisEnabled} disabled={saving} onChange={(event) => setDraft({ ...draft, kpisEnabled: event.target.checked })} />Show KPIs on the board</label>
        <label className="technicians-active"><input type="checkbox" checked={draft.noticesEnabled} disabled={saving} onChange={(event) => setDraft({ ...draft, noticesEnabled: event.target.checked })} />Show notices on the board</label>
        {canManageStores && <label className="technicians-active"><input type="checkbox" checked={draft.active} disabled={saving} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />Dealership active</label>}
        {canManageStores && <p>Inactive dealerships are hidden from the working-store selector and their boards stop serving data. Records are retained. At least one dealership must remain active.</p>}
        <button type="submit" className="staff-primary-button" disabled={saving || !draft.name.trim() || !draft.code.trim()}>{saving ? "Saving…" : "Save store settings"}</button>
      </form>}
    </div>}
  </section>;
}
