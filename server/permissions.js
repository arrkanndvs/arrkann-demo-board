export function permissionsForRole(role, globalRole) {
  const corporate = globalRole === "corporate" || globalRole === "system-admin";
  const manager = role === "manager" || corporate;
  const admin = role === "admin" || manager;
  const technician = role === "technician" || admin;

  return {
    shop: technician,
    updatePdi: technician,
    updateDetail: technician,
    updateWorkItems: technician,
    updateSublets: technician,
    addNotesAndBlockers: technician,
    manageDemos: admin,
    manageAssignments: admin,
    manageSublets: admin,
    manageNotices: admin,
    manageKpis: manager,
    manageUsers: manager,
    manageTechnicians: manager,
    manageStoreSettings: manager,
    manageStores: globalRole === "system-admin",
    manageCorporateNotices: corporate,
    multiDealership: corporate,
  };
}

export function requireDealershipPermission(identity, dealershipId, permission) {
  const access = identity.dealerships.find((item) => item.id === dealershipId);
  if (!access || !access.permissions?.[permission]) {
    throw Object.assign(new Error("You do not have permission for this action"), { status: 403, code: "FORBIDDEN" });
  }
  return access;
}

