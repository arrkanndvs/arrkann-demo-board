import React from "react";
import type { StaffTechnician } from "../api/staffApi";

export function TechnicianSelect({ label, name, employeeId, technicians, disabled, onChange }: {
  label: string;
  name: string;
  employeeId?: string | null;
  technicians: StaffTechnician[];
  disabled?: boolean;
  onChange: (id: string | null, name: string) => void;
}) {
  const active = technicians.filter((technician) => technician.active);
  const value = employeeId || (name && name !== "—" ? "legacy" : "");
  const preserveCurrent = value && !active.some((technician) => technician.id === value);
  return (
    <label className="admin-field">
      <span>{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => {
        const selected = active.find((technician) => technician.id === event.target.value);
        onChange(selected?.id ?? null, selected?.displayName ?? "—");
      }}>
        <option value="">—</option>
        {preserveCurrent && <option value={value} disabled>{name} (current assignment)</option>}
        {active.map((technician) => <option key={technician.id} value={technician.id}>{technician.displayName}</option>)}
      </select>
    </label>
  );
}
