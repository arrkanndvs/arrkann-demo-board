// Keep six-character legacy values only when an existing record is unchanged.
export function validateVinSuffix(value, existingVin) {
  const vin = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (/^[A-Z0-9]{17}$/.test(vin)) return vin.slice(-8);
  if (/^[A-Z0-9]{8}$/.test(vin)) return vin;
  if (vin.length === 6 && vin === existingVin) return vin;
  throw Object.assign(new Error("Enter a full 17-character VIN or its last 8 characters (letters and numbers)."), { status: 400, code: "INVALID_VIN" });
}
