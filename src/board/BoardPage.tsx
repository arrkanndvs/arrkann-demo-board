import { mockDemos } from "../data/mockDemos";
import type { DemoRecord, OverallStatus, WorkStatus } from "../types";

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

function dayStart(offset: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}

function sameDay(date: Date, target: Date) {
  return date.getFullYear() === target.getFullYear()
    && date.getMonth() === target.getMonth()
    && date.getDate() === target.getDate();
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function DemoRow({ demo }: { demo: DemoRecord }) {
  const status = overallStatus(demo);
  return (
    <div className={`demo-row demo-row--${status}`}>
      <div className="time-cell">{formatTime(demo.scheduledAt)}</div>
      <div className="unit-cell">
        <strong>{demo.customer}</strong>
        <span>{demo.unit}</span>
        <small>VIN •••{demo.vinLast6}</small>
      </div>
      <div className="stock-cell">#{demo.stockNumber}</div>
      <div>{demo.demoTech}</div>
      <div>{demo.pdiTech}</div>
      <div className="work-cell">{workLabel(demo.service)}</div>
      <div className="work-cell">{workLabel(demo.detail)}</div>
      <div className="work-cell">{workLabel(demo.protection)}</div>
      <div className={`status-chip status-chip--${status}`}>{statusText(status)}</div>
      {demo.blocker && <div className="blocker">{demo.blocker}</div>}
    </div>
  );
}

function DaySection({ title, demos }: { title: string; demos: DemoRecord[] }) {
  return (
    <section className="day-section">
      <h2>{title}</h2>
      <div className="board-grid board-grid--header">
        <span>Time</span><span>Customer / Unit</span><span>Stock</span><span>Demo Tech</span>
        <span>PDI Tech</span><span>Service</span><span>Detail</span><span>Protect.</span><span>Status</span>
      </div>
      <div className="rows">
        {demos.map((demo) => <DemoRow key={demo.id} demo={demo} />)}
      </div>
    </section>
  );
}

export function BoardPage() {
  const today = dayStart(0);
  const tomorrow = dayStart(1);
  const todays = mockDemos.filter((d) => sameDay(d.scheduledAt, today));
  const tomorrows = mockDemos.filter((d) => sameDay(d.scheduledAt, tomorrow));
  const ready = todays.filter((d) => overallStatus(d) === "ready").length;
  const risk = todays.filter((d) => overallStatus(d) === "at-risk").length;
  const progress = todays.filter((d) => overallStatus(d) === "in-progress").length;
  const nextDemo = [...todays].sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())[0];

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
          <span>Live readiness board</span>
        </div>
      </header>

      <div className="board-body">
        <div className="schedule-panel">
          <DaySection title="TODAY" demos={todays} />
          <DaySection title="TOMORROW" demos={tomorrows} />
        </div>

        <aside className="side-panel">
          <section className="kpi-card">
            <h3>Today's Demos</h3>
            <div className="kpi-total">{todays.length}</div>
            <div className="kpi-line"><span className="dot dot--ready" />{ready} Ready</div>
            <div className="kpi-line"><span className="dot dot--progress" />{progress} In Progress</div>
            <div className="kpi-line"><span className="dot dot--risk" />{risk} At Risk</div>
          </section>

          <section className="next-card">
            <span className="eyebrow">Next Demo</span>
            {nextDemo && <>
              <strong>{formatTime(nextDemo.scheduledAt)}</strong>
              <h3>{nextDemo.customer}</h3>
              <p>{nextDemo.unit}</p>
              <div className={`status-chip status-chip--${overallStatus(nextDemo)}`}>
                {statusText(overallStatus(nextDemo))}
              </div>
            </>}
          </section>

          <section className="announcement-card">
            <span className="eyebrow">Announcements</span>
            <ul>
              <li>Update demo status as work is completed.</li>
              <li>Escalate blockers before the unit enters the red window.</li>
              <li>Final demo clean required before customer arrival.</li>
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
