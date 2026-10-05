// Hidden tabs stop polling; returning to a visible tab refreshes immediately.
export function startVisiblePolling(refresh: () => Promise<void>, intervalMs: number) {
  let stopped = false;
  let pending = false;
  const run = async () => {
    if (stopped || pending || document.visibilityState === "hidden") return;
    pending = true;
    try { await refresh(); } finally { pending = false; }
  };
  const onVisibilityChange = () => { if (document.visibilityState !== "hidden") void run(); };
  document.addEventListener("visibilitychange", onVisibilityChange);
  const timer = window.setInterval(() => { void run(); }, intervalMs);
  void run();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
