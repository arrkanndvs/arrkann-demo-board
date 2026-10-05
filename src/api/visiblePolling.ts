// Load a visible page once, then poll only while visible and allowed by its schedule.
export function startVisiblePolling(
  refresh: () => Promise<void>,
  intervalMs: number,
  canPoll: () => boolean = () => true,
) {
  let stopped = false;
  let pending = false;
  const run = async (initialLoad = false) => {
    if (stopped || pending || document.visibilityState === "hidden") return;
    if (!initialLoad && !canPoll()) return;
    pending = true;
    try { await refresh(); } finally { pending = false; }
  };
  const onVisibilityChange = () => { if (document.visibilityState !== "hidden") void run(); };
  document.addEventListener("visibilitychange", onVisibilityChange);
  const timer = window.setInterval(() => { void run(); }, intervalMs);
  void run(true);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
