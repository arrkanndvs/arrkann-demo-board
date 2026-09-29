import { mockDemos } from "../data/mockDemos";
import type { DemoRecord, OverallStatus, WorkStatus } from "../types";

const MAX_VISIBLE_DEMOS = 20;

function workLabel(status: WorkStatus) {
  if (status === "complete") return "✓";
  if (status === "in-progress") return "●";
  if (status === "na") return "—";
  return "○";
}

function overallStatus(demo: DemoRecord): OverallStatus {
  const required = [demo.service, demo.detail, demo.protection].filter((s) => s !== "na");
  if (required.every((s) => s === "complete")) return "ready";
  if (demo.blocker) return "at-risk";
  if (required.some((s) => s === "in-progress" || s === "complete")) return "in-progress";
  return "scheduled";
}

function statusText(status: OverallStatus) {
  return {
    ready: "READY",
    "in-progress": "IN PROGRESS",
    "at-risk": "AT RISK",
    scheduled: "SCHEDULED",
  }[status];
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatDay(date: Date) {
  const today = startOfToday();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (sameDay(date, today)) return "TODAY";
  if (sameDay(date, tomorrow)) return "TOMORROW";

  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).toUpperCase();
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function DemoRow({ demo }: { demo: DemoRecord }) {
  const status = overallStatus(demo);

  return (
    <div className={`demo-row demo-row--${status}`}>
      <div className="time-cell">{formatTime(demo.scheduledAt)}</div>
      <div className="unit-cell">
        <strong>{demo.customer}</strong>
        <span>{demo.unit}</span>
      </div>
      <div className="stock-cell">
        <strong>#{demo.stockNumber}</strong>
        <small>•••{demo.vinLast6}</small>
      </div>
      <div>{demo.demoTech}</div>
      <div>{demo.pdiTech}</div>
      <div className="work-cell" title={demo.service}>{workLabel(demo.service)}</div>
      <div className="work-cell" title={demo.detail}>{workLabel(demo.detail)}</div>
      <div className="work-cell" title={demo.protection}>{workLabel(demo.protection)}</div>
      <div className={`status-chip status-chip--${status}`}>{statusText(status)}</div>
      {demo.blocker && <div className="blocker">{demo.blocker}</div>}
    </div>
  );
}

export function BoardPage() {
  const now = new Date();
  const todayStart = startOfToday();

  const upcoming = [...mockDemos]
    .filter((d) => d.scheduledAt >= todayStart)
    .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());

  const visible = upcoming.slice(0, MAX_VISIBLE_DEMOS);
  const todays = upcoming.filter((d) => sameDay(d.scheduledAt, todayStart));
  const ready = todays.filter((d) => overallStatus(d) === "ready").length;
  const risk = todays.filter((d) => overallStatus(d) === "at-risk").length;
  const progress = todays.filter((d) => overallStatus(d) === "in-progress").length;

  const nextDemo = upcoming.find((d) => d.scheduledAt >= now);

  const groups = visible.reduce<Array<{ key: string; date: Date; demos: DemoRecord[] }>>((acc, demo) => {
    const key = dateKey(demo.scheduledAt);
    const existing = acc.find((group) => group.key === key);
    if (existing) existing.demos.push(demo);
    else acc.push({ key, date: demo.scheduledAt, demos: [demo] });
    return acc;
  }, []);

  return (
    <main className="board-shell">
      <header className="board-header">
        <div className="brand-lockup">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <div>
            <span>CALGARY EAST</span>
            <h1>DEMO / DELIVERY BOARD</h1>
          </div>
        </div>
        <div className="date-lockup">
          <strong>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</strong>
          <span>{visible.length} upcoming demos shown</span>
        </div>
      </header>

      <div className="board-body">
        <section className="schedule-card">
          <div className="board-grid board-grid--header">
            <span>Time</span><span>Customer / Unit</span><span>Stock / VIN</span><span>Demo Tech</span>
            <span>PDI Tech</span><span>Svc</span><span>Detail</span><span>Protect.</span><span>Status</span>
          </div>

          <div className="weekly-rows">
            {groups.map((group) => (
              <div className="day-group" key={group.key}>
                <div className="day-divider">
                  <strong>{formatDay(group.date)}</strong>
                  <span>{group.demos.length} demo{group.demos.length === 1 ? "" : "s"}</span>
                </div>
                {group.demos.map((demo) => <DemoRow key={demo.id} demo={demo} />)}
              </div>
            ))}
          </div>

          {upcoming.length > MAX_VISIBLE_DEMOS && (
            <div className="more-demos">
              + {upcoming.length - MAX_VISIBLE_DEMOS} more scheduled beyond this view
            </div>
          )}
        </section>

        <aside className="side-panel">
          <section className="kpi-card">
            <div className="sidebar-title">Today's Demos</div>
            <div className="kpi-summary">
              <div className="kpi-total">{todays.length}</div>
              <div>
                <div className="kpi-line"><span className="dot dot--ready" />{ready} Ready</div>
                <div className="kpi-line"><span className="dot dot--progress" />{progress} In Progress</div>
                <div className="kpi-line"><span className="dot dot--risk" />{risk} At Risk</div>
              </div>
            </div>
          </section>

          <section className="next-card">
            <span className="eyebrow">Next Demo</span>
            {nextDemo ? <>
              <strong>{formatTime(nextDemo.scheduledAt)}</strong>
              <h3>{nextDemo.customer}</h3>
              <p>{nextDemo.unit}</p>
              <div className={`status-chip status-chip--${overallStatus(nextDemo)}`}>
                {statusText(overallStatus(nextDemo))}
              </div>
            </> : <p>No more demos scheduled.</p>}
          </section>

          <section className="announcement-card">
            <span className="eyebrow">Announcements</span>
            <ul>
              <li>Update status as work is completed.</li>
              <li>Escalate blockers before demo time.</li>
              <li>Final demo clean before customer arrival.</li>
            </ul>
          </section>

          <section className="legend-card">
            <span className="eyebrow">Work Status</span>
            <div className="legend-grid">
              <span>✓ Complete</span>
              <span>● In Progress</span>
              <span>○ Not Started</span>
              <span>— N/A</span>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
