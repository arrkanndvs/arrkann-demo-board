export function settingsHref(dealershipCode, tab = "stores") {
  return `/?${new URLSearchParams({ view: "app", section: "settings", tab, dealership: dealershipCode })}`;
}

export function resolveSettingsTab(section, tab) {
  if (section === "users" || section === "technicians") return section;
  return tab === "users" || tab === "technicians" ? tab : "stores";
}

export function workingDealershipHref(href, dealershipCode) {
  const url = new URL(href);
  url.searchParams.set("dealership", dealershipCode);
  return url.toString();
}
