export function resolveStaffDealership(dealerships, requestedCode) {
  const code = typeof requestedCode === "string" ? requestedCode.trim().toUpperCase() : "";
  if (code) return dealerships.find((item) => item.code === code) ?? null;
  return dealerships.find((item) => item.code === "ACE") ?? dealerships[0] ?? null;
}

export function displayPageHref(view, layout, dealershipCode) {
  return `/?${new URLSearchParams({ view, layout, dealership: dealershipCode })}`;
}

export function assertDealershipPayload(payload, requestedCode) {
  if (payload?.dealership?.code !== requestedCode) {
    throw new Error("The response belongs to a different dealership. Please reload this page.");
  }
}
