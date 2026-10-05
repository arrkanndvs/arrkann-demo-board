const storageKey = "arrkann-demo-archived";
const localEvent = "arrkann:demo-archived";
const archivedIds = new Set<string>();

// Keep an in-flight read that started before deletion from restoring the row.
export function excludeArchivedDemos<T extends { id: string }>(demos: T[]) {
  return demos.filter((demo) => !archivedIds.has(demo.id));
}

// Same-origin tabs remove the row immediately; other displays use scheduled polling.
export function announceDemoArchived(id: string) {
  archivedIds.add(id);
  window.dispatchEvent(new CustomEvent(localEvent, { detail: id }));
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({ id, timestamp: Date.now() }));
  } catch { /* Storage restrictions must not turn a successful delete into an error. */ }
}

export function subscribeDemoArchived(onArchived: (id: string) => void) {
  const received = (id: string) => { archivedIds.add(id); onArchived(id); };
  const local = (event: Event) => received((event as CustomEvent<string>).detail);
  const remote = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      const change = JSON.parse(event.newValue);
      if (typeof change.id === "string") received(change.id);
    } catch { /* Ignore unrelated or malformed storage messages. */ }
  };
  window.addEventListener(localEvent, local);
  window.addEventListener("storage", remote);
  return () => {
    window.removeEventListener(localEvent, local);
    window.removeEventListener("storage", remote);
  };
}
