import React from "react";
import type { StaffIdentity, StaffPermissions } from "./StaffPage";
import { displayPageHref } from "../../shared/dealershipContext.js";
import { settingsHref, workingDealershipHref, type SettingsTab } from "../../shared/settingsNavigation.js";

export function StaffNav({ section, permissions, dealershipCode }: {
  section: "shop" | "demos" | "notices" | "kpis" | "settings"; permissions: StaffPermissions; dealershipCode: string;
}) {
  const items = [
    permissions.shop && ["shop","Shop Status"],
    permissions.manageDemos && ["demos","Demo Management"],
    permissions.manageNotices && ["notices","Notices"],
    permissions.manageKpis && ["kpis","KPIs"],
    (permissions.manageStoreSettings || permissions.manageUsers || permissions.manageTechnicians) && ["settings","Settings"],
  ].filter(Boolean) as [string,string][];
  return <nav className="staff-app__nav" aria-label="Staff workspace">{items.map(([key,label]) => <a key={key}
    className={section === key ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"}
    aria-current={section === key ? "page" : undefined}
    href={key === "settings" ? settingsHref(dealershipCode) : `/?view=app&section=${key}&dealership=${encodeURIComponent(dealershipCode)}`}>{label}</a>)}</nav>;
}

export function SettingsNav({ dealershipCode, tab, permissions }: { dealershipCode: string; tab: SettingsTab; permissions: StaffPermissions }) {
  const tabs = [permissions.manageStoreSettings && ["stores","Stores"], permissions.manageUsers && ["users","Users"], permissions.manageTechnicians && ["technicians","Technicians"]].filter(Boolean) as [SettingsTab,string][];
  return <nav className="settings-nav" aria-label="Settings sections">{tabs.map(([key,label]) => <a key={key} href={settingsHref(dealershipCode,key)} aria-current={tab === key ? "page" : undefined}>{label}</a>)}</nav>;
}

export function WorkingDealershipSelector({ identity, dealershipCode, onSelect }: { identity: StaffIdentity; dealershipCode: string; onSelect?: (code: string) => void }) {
  if (identity.dealerships.length < 2 && identity.globalRole === "user") return null;
  return <label className="staff-store-selector">Working dealership
    <select aria-label="Working dealership" value={dealershipCode} onChange={(event) => {
      const code = event.target.value;
      if (onSelect) onSelect(code);
      else window.location.assign(workingDealershipHref(window.location.href,code));
    }}>
      {!identity.dealerships.some((store) => store.code === dealershipCode) && <option value="">Select a dealership</option>}
      {identity.dealerships.map((store) => <option key={store.id} value={store.code}>{store.name}</option>)}
    </select>
  </label>;
}

export function ShopPageHeader({ dealershipCode, dealershipName }: { dealershipCode: string; dealershipName: string }) {
  return <div className="staff-app__title-row">
    <div>
      <span className="eyebrow">{dealershipName} · Technician</span>
      <h1>Shop Status</h1>
      <p>Update PDI, complete assigned Detail/Protection work, and add Notes or Blockers. Demo information is read-only.</p>
    </div>
    <div className="staff-app__view-links">
      <a href={displayPageHref("board", "landscape", dealershipCode)}>Open TV Board</a>
    </div>
  </div>;
}
