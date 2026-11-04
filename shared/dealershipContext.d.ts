export function resolveStaffDealership<T extends { code: string }>(dealerships: T[], requestedCode?: string | null): T | null;
export function displayPageHref(view: "board" | "kpis", layout: "landscape" | "portrait", dealershipCode: string): string;
export function assertDealershipPayload(payload: unknown, requestedCode: string): void;
