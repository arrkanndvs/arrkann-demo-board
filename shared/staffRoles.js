// The existing system-admin role is presented to staff as Super User.
export function staffAccessLabel(globalRole, dealershipRole) {
  if (globalRole === "system-admin") return "Super User";
  if (globalRole === "corporate") return "Corporate";
  return ({ technician: "Technician", admin: "Admin", manager: "Manager" })[dealershipRole] ?? "No dealership access";
}
