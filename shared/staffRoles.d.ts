export type StaffGlobalRole = "user" | "corporate" | "system-admin";
export function staffAccessLabel(globalRole: StaffGlobalRole, dealershipRole?: "technician" | "admin" | "manager"): string;
