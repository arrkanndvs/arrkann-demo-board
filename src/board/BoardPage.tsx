import { useEffect, useMemo, useState } from "react";
import { mockDemos } from "../data/mockDemos";
import type { DemoRecord, DemoStage, OverallStatus, WorkStatus } from "../types";

const TARGET_DEMOS_PER_PAGE = 9;
const FIRST_PAGE_DURATION_MS = 15000;
const OTHER_PAGE_DURATION_MS = 10000;

const morningHuddle = {
  workDaysInMonth: 21,
  workDaysRemaining: 2,
  scheduledTechs: 5.5,
  averageBillingRate: 145,
  service: {
    actualGp: 75033,
    budgetGp: 88963,
  },
  parts: {
    actualGp: 24561,
    budgetGp: 20542,
  },
};

type DemoGroup = {
  key: string;
  date: Date;
  demos: DemoRecord[];
};

function workLabel(status: WorkStatus) {
  if (status === "complete") return "✓";
  if (status === "in-progress") return "●";
  if (status === "na") return "—";
  return "○";
}

function overallStatus(demo: DemoRecord): OverallStatus {
  const required = [demo.service, demo.detail, demo.protection].filter((s) => s !== "na");
  const subletIncomplete = demo.sublet && demo.sublet.status !== "complete";

  if (required.every((s) => s === "complete") && !subletIncomplete) return "ready";
  if (demo.blocker) return "at-risk";
  if (subletIncomplete || required.some((s) => s === "in-progress" || s === "complete")) return "in-progress";
  return "scheduled";
}

function rowTone(demo: DemoRecord) {
  const status = overallStatus(demo);

  if (status === "at-risk") return "risk";
  if (status === "ready") return "complete";
  if (demo.sublet?.status === "required") return "sublet-unscheduled";
  if (demo.sublet?.status === "scheduled") return "sublet-scheduled";
  if (demo.stage === "in-detail") return "in-detail";
  if (demo.stage === "ready-detail") return "ready-detail";
  return "neutral";
}

function stageText(stage: DemoStage, pdiTech: string) {
  if (stage === "unscheduled") return "UNSCHEDULED";
  if (stage === "queued") return pdiTech && pdiTech !== "—" ? `NEXT: ${pdiTech.toUpperCase()}` : "NEXT";
  if (stage === "in-pdi") return pdiTech && pdiTech !== "—" ? `PDI: ${pdiTech.toUpperCase()}` : "IN PDI";
  if (stage === "ready-detail") return "READY FOR DETAIL";
  if (stage === "in-detail") return "IN DETAIL";
  return "COMPLETE";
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

function formatCurrency(value: number) {
  return value.toLocaleString([], {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  });
}

function budgetPercent(actual: number, budget: number) {
  return budget > 0 ? Math.round((actual / budget) * 100) : 0;
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatSubletDate(date: Date) {
  const day = date.toLocaleDateString([], { month: "short", day: "numeric" }).toUpperCase();
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
  return `${day} · ${time}`;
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

function groupByDay(demos: DemoRecord[]) {
  return demos.reduce<DemoGroup[]>((acc, demo) => {
    const key = dateKey(demo.scheduledAt);
    const existing = acc.find((group) => group.key === key);

    if (existing) existing.demos.push(demo);
    else acc.push({ key, date: demo.scheduledAt, demos: [demo] });

    return acc;
  }, []);
}

function paginateGroups(groups: DemoGroup[]) {
  const pages: DemoGroup[][] = [];
  let page: DemoGroup[] = [];
  let demoCount = 0;

  for (const group of groups) {
    const wouldOverflow = page.length > 0 && demoCount + group.demos.length > TARGET_DEMOS_PER_PAGE;

    if (wouldOverflow) {
      pages.push(page);
      page = [];
      demoCount = 0;
    }

    page.push(group);
    demoCount += group.demos.length;
  }

  if (page.length > 0) pages.push(page);
  return pages;
}

function DemoRow({ demo }: { demo: DemoRecord }) {
  const status = overallStatus(demo);
  const tone = rowTone(demo);

  return (
    <div className={`demo-row demo-row--${status} demo-row-tone--${tone}`}>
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
      <div className="sublet-cell">
        {demo.sublet && (
          <span className={`sublet sublet--${demo.sublet.status}`}>
            <strong className="sublet-type">{demo.sublet.type}</strong>
            <span className="sublet-status">
              {demo.sublet.status === "required"
                ? "NOT SCHEDULED"
                : demo.sublet.status === "scheduled"
                  ? "SCHEDULED"
                  : "COMPLETE"}
            </span>
            {demo.sublet.scheduledAt && <small>{formatSubletDate(demo.sublet.scheduledAt)}</small>}
          </span>
        )}
      </div>
      <div className={`stage-chip stage-chip--${demo.stage}`}>
        {stageText(demo.stage, demo.pdiTech)}
      </div>
      {demo.blocker && <div className="blocker">{demo.blocker}</div>}
    </div>
  );
}

export function BoardPage() {
  const [pageIndex, setPageIndex] = useState(0);
  const [layout, setLayout] = useState<"landscape" | "portrait">(() => {
    const requestedLayout = new URLSearchParams(window.location.search).get("layout");
    return requestedLayout === "portrait" ? "portrait" : "landscape";
  });
  const todayStart = startOfToday();
  const now = new Date();

  const upcoming = useMemo(
    () => [...mockDemos]
      .filter((d) => d.scheduledAt >= todayStart)
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime()),
    [todayStart.getTime()],
  );

  const groups = useMemo(() => groupByDay(upcoming), [upcoming]);
  const pages = useMemo(() => paginateGroups(groups), [groups]);
  const activePage = pages[pageIndex] ?? pages[0] ?? [];
  const pageDemoCount = activePage.reduce((total, group) => total + group.demos.length, 0);
  const pageDuration = pageIndex === 0 ? FIRST_PAGE_DURATION_MS : OTHER_PAGE_DURATION_MS;

  const upcomingRisk = upcoming.filter((d) => overallStatus(d) === "at-risk").length;
  const nextDemo = upcoming.find((d) => d.scheduledAt >= now);
  const servicePercent = budgetPercent(morningHuddle.service.actualGp, morningHuddle.service.budgetGp);
  const serviceRemaining = Math.max(0, morningHuddle.service.budgetGp - morningHuddle.service.actualGp);
  const serviceHoursRequired = morningHuddle.averageBillingRate > 0
    ? serviceRemaining / morningHuddle.averageBillingRate
    : 0;
  const remainingTechDays = morningHuddle.workDaysRemaining * morningHuddle.scheduledTechs;
  const serviceHoursPerTechDay = remainingTechDays > 0
    ? serviceHoursRequired / remainingTechDays
    : 0;
  const partsPercent = budgetPercent(morningHuddle.parts.actualGp, morningHuddle.parts.budgetGp);
  const partsDifference = morningHuddle.parts.actualGp - morningHuddle.parts.budgetGp;

  function changeLayout(nextLayout: "landscape" | "portrait") {
    setLayout(nextLayout);
    const url = new URL(window.location.href);
    url.searchParams.set("layout", nextLayout);
    window.history.replaceState({}, "", url);
  }

  useEffect(() => {
    if (pages.length <= 1) return;

    const timer = window.setTimeout(() => {
      setPageIndex((current) => (current + 1) % pages.length);
    }, pageDuration);

    return () => window.clearTimeout(timer);
  }, [pageIndex, pageDuration, pages.length]);

  useEffect(() => {
    if (pageIndex >= pages.length) setPageIndex(0);
  }, [pageIndex, pages.length]);

  return (
    <main className={`board-shell board-shell--${layout}`}>
      <header className="board-header">
        <div className="brand-lockup">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <div>
            <span>CALGARY EAST</span>
            <h1>DEMO / DELIVERY BOARD</h1>
          </div>
        </div>

        <div className="date-lockup">
          <div className="date-lockup__top">
            <strong>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</strong>
            <div className="orientation-toggle" aria-label="Board orientation">
              <button
                type="button"
                className={layout === "landscape" ? "orientation-toggle__button orientation-toggle__button--active" : "orientation-toggle__button"}
                aria-pressed={layout === "landscape"}
                onClick={() => changeLayout("landscape")}
              >
                Landscape
              </button>
              <button
                type="button"
                className={layout === "portrait" ? "orientation-toggle__button orientation-toggle__button--active" : "orientation-toggle__button"}
                aria-pressed={layout === "portrait"}
                onClick={() => changeLayout("portrait")}
              >
                Portrait
              </button>
            </div>
          </div>
          <div className="page-meta">
            {pages.length > 1
              ? <span>PAGE {pageIndex + 1} OF {pages.length} · {pageDemoCount} DEMOS</span>
              : <span>{upcoming.length} UPCOMING DEMOS</span>}
            {upcomingRisk > 0 && <span className="page-risk">● {upcomingRisk} AT RISK</span>}
          </div>
        </div>

        {pages.length > 1 && (
          <div
            key={`progress-${pageIndex}`}
            className="page-progress"
            style={{ animationDuration: `${pageDuration}ms` }}
          />
        )}
      </header>

      <div className="board-body">
        <section className="schedule-card">
          <div className="board-grid board-grid--header">
            <span>Time</span><span>Customer / Unit</span><span>Stock / VIN</span><span>Demo Tech</span>
            <span>PDI Tech</span><span>Svc</span><span>Clean</span><span>ProPak</span><span>Sublet</span><span>Stage</span>
          </div>

          <div className="weekly-rows">
            {activePage.map((group) => (
              <div className="day-group" key={group.key}>
                <div className="day-divider">
                  <strong>{formatDay(group.date)}</strong>
                  <span>{group.demos.length} demo{group.demos.length === 1 ? "" : "s"}</span>
                </div>
                {group.demos.map((demo) => <DemoRow key={demo.id} demo={demo} />)}
              </div>
            ))}
          </div>

          {pages.length > 1 && (
            <div className="page-footer">
              <div className="page-dots" aria-label="Schedule pages">
                {pages.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    className={index === pageIndex ? "page-dot page-dot--active" : "page-dot"}
                    aria-label={`Show page ${index + 1}`}
                    onClick={() => setPageIndex(index)}
                  />
                ))}
              </div>
              <span>Auto-advances {pageIndex === 0 ? "in 15 seconds" : "in 10 seconds"}</span>
            </div>
          )}
        </section>

        <aside className="side-panel">
          <section className="next-card">
            {nextDemo ? <>
              <div className="next-card__top">
                <span className="eyebrow">Next Demo</span>
                <strong>{formatTime(nextDemo.scheduledAt)}</strong>
              </div>
              <div className="next-card__body">
                <div className="next-card__unit">
                  <h3>{nextDemo.customer}</h3>
                  <p>{nextDemo.unit}</p>
                </div>
                <div className={`stage-chip stage-chip--${nextDemo.stage}`}>
                  {stageText(nextDemo.stage, nextDemo.pdiTech)}
                </div>
              </div>
            </> : <p>No more demos scheduled.</p>}
          </section>

          <section className="huddle-card">
            <div className="huddle-heading">
              <span className="eyebrow">Morning Huddle</span>
              <span className="huddle-month">{new Date().toLocaleDateString([], { month: "long" }).toUpperCase()} MTD</span>
            </div>

            <div className="huddle-department">
              <div className="huddle-department__header">
                <strong>SERVICE</strong>
                <span>{servicePercent}% TO BUDGET</span>
              </div>
              <div className="budget-progress" aria-label={`Service ${servicePercent}% to budget`}>
                <span style={{ width: `${Math.min(servicePercent, 100)}%` }} />
              </div>
              <div className="huddle-metrics">
                <span><small>GP</small><strong>{formatCurrency(morningHuddle.service.actualGp)}</strong></span>
                <span><small>BUDGET</small><strong>{formatCurrency(morningHuddle.service.budgetGp)}</strong></span>
                <span><small>REMAINING</small><strong>{formatCurrency(serviceRemaining)}</strong></span>
              </div>
              <div className="hours-target">
                <strong>{serviceHoursPerTechDay.toFixed(1)}</strong>
                <span>HRS / TECH / DAY</span>
                <small>{Math.round(serviceHoursRequired)} collectable hrs remaining</small>
              </div>
              <div className="huddle-input-summary">
                <span>{morningHuddle.workDaysRemaining} workdays left</span>
                <span>{morningHuddle.scheduledTechs} techs</span>
                <span>${morningHuddle.averageBillingRate}/hr</span>
              </div>
            </div>

            <div className="huddle-department huddle-department--parts">
              <div className="huddle-department__header">
                <strong>PARTS</strong>
                <span className={partsPercent >= 100 ? "budget-ahead" : ""}>{partsPercent}% TO BUDGET</span>
              </div>
              <div className="budget-progress budget-progress--parts" aria-label={`Parts ${partsPercent}% to budget`}>
                <span style={{ width: `${Math.min(partsPercent, 100)}%` }} />
              </div>
              <div className="huddle-metrics">
                <span><small>GP</small><strong>{formatCurrency(morningHuddle.parts.actualGp)}</strong></span>
                <span><small>BUDGET</small><strong>{formatCurrency(morningHuddle.parts.budgetGp)}</strong></span>
                <span>
                  <small>{partsDifference >= 0 ? "AHEAD" : "REMAINING"}</small>
                  <strong className={partsDifference >= 0 ? "budget-ahead" : ""}>{formatCurrency(Math.abs(partsDifference))}</strong>
                </span>
              </div>
            </div>
          </section>

          <section className="announcement-card">
            <span className="eyebrow">Announcements</span>
            <ul>
              <li>Update stage as work moves through the shop.</li>
              <li>Escalate blockers before demo time.</li>
              <li>Final clean and protection before customer arrival.</li>
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
