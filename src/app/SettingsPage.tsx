import React from "react";
import { loadStoreUsers, saveStoreUserAccess, loadStaffTechnicians, saveStaffTechnician, loadStoreSettings, saveStoreSettings } from "../api/staffApi";
import type { StaffIdentity, StaffPermissions } from "./StaffPage";
import { UsersPage } from "./UsersPage";
import { TechniciansPage } from "./TechniciansPage";
import { StoresPage } from "./StoresPage";
import { SettingsNav } from "./StaffNavigation";
import { settingsHref, type SettingsTab } from "../../shared/settingsNavigation.js";

export function SettingsPage({ dealershipCode, dealershipName, identity, permissions, tab }: {
  dealershipCode: string; dealershipName: string; identity: StaffIdentity; permissions: StaffPermissions; tab: SettingsTab;
}) {
  return <section className="settings-page">
    <h1>Settings</h1><p>Working dealership: <strong>{dealershipName}</strong></p>
    <SettingsNav dealershipCode={dealershipCode} tab={tab} permissions={permissions} />
    {tab === "users" && permissions.manageUsers ? <UsersPage key={dealershipCode} dealershipCode={dealershipCode} dealershipName={dealershipName} currentUserId={identity.id} loadUsers={loadStoreUsers} saveUser={saveStoreUserAccess} />
      : tab === "technicians" && permissions.manageTechnicians ? <TechniciansPage key={dealershipCode} dealershipCode={dealershipCode} dealershipName={dealershipName} loadTechnicians={loadStaffTechnicians} saveTechnician={saveStaffTechnician} />
      : permissions.manageStoreSettings ? <StoresPage key={dealershipCode} dealershipCode={dealershipCode} canManageStores={permissions.manageStores} loadStores={loadStoreSettings} saveStore={saveStoreSettings} onSaved={(store) => {
        // Reload identity so a new, renamed or disabled store updates the selector too.
        window.location.assign(store.active ? settingsHref(store.code) : "/?view=app&section=settings&tab=stores");
      }} /> : <p role="alert">You do not have access to these settings.</p>}
  </section>;
}
