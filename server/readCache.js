// Per-process, bounded cache. Invalidation also fences off older in-flight reads.
export function createReadCache({ ttlMs, maxBytes, maxEntries = 128, sizeOf = () => 1, retryMs = 30_000, now = Date.now }) {
  const entries = new Map();
  let bytes = 0;
  function remove(key) {
    const entry = entries.get(key);
    if (entry) bytes -= entry.size;
    entries.delete(key);
  }
  function trim() {
    while ((bytes > maxBytes || entries.size > maxEntries) && entries.size) remove(entries.keys().next().value);
  }
  return {
    clear() { entries.clear(); bytes = 0; },
    async get(key, loader) {
      let entry = entries.get(key);
      if (entry && (entry.pending || entry.expires > now())) {
        entries.delete(key);
        entries.set(key, entry);
        if (entry.error) throw entry.error;
        return entry.pending ?? entry.value;
      }
      remove(key);
      entry = { size: 1 };
      entries.set(key, entry);
      bytes++;
      entry.pending = Promise.resolve().then(loader).then(value => {
        if (entries.get(key) === entry) {
          bytes -= entry.size;
          entry.size = Math.max(1, sizeOf(value));
          bytes += entry.size;
          entry.value = value;
          entry.expires = now() + ttlMs;
          entry.pending = null;
          trim();
        }
        return value;
      }, error => {
        if (entries.get(key) === entry) {
          entry.error = error;
          entry.expires = now() + retryMs;
          entry.pending = null;
          trim();
        }
        throw error;
      });
      trim();
      return entry.pending;
    },
  };
}
