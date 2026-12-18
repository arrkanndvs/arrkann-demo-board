export type SettingsTab = "stores" | "users" | "technicians";
export function settingsHref(dealershipCode: string, tab?: SettingsTab): string;
export function resolveSettingsTab(section: string | null, tab: string | null): SettingsTab;
export function workingDealershipHref(href: string, dealershipCode: string): string;
