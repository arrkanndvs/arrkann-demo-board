import { useEffect, useMemo, useState } from "react";
import { mockDemos } from "../data/mockDemos";
import { mockRecognitionItems } from "../data/mockRecognition";
import type { DemoRecord, DemoStage, OverallStatus, RecognitionItem, WorkStatus } from "../types";

const LANDSCAPE_DEMOS_PER_PAGE = 9;
const PORTRAIT_DEMOS_PER_PAGE = 24;
const FIRST_PAGE_DURATION_MS = 15000;
const OTHER_PAGE_DURATION_MS = 10000;
const RECOGNITION_DURATION_MS = 12000;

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

function formatNextDemoDay(date: Date) {
  return formatDay(date);
}

function formatNextDemoCalendarDate(date: Date) {
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  }).toUpperCase();
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function scheduledSlotKey(date: Date) {
  return `${dateKey(date)}-${date.getHours()}-${date.getMinutes()}`;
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

function isRecognitionActive(item: RecognitionItem, today: Date) {
  const start = new Date(item.startDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(item.endDate);
  end.setHours(0, 0, 0, 0);
  return today >= start && today <= end;
}

function sanitizeRecognitionHtml(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;

  const allowedTags = new Set(["p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote"]);

  for (const element of Array.from(template.content.querySelectorAll("*"))) {
    const tagName = element.tagName.toLowerCase();

    if (!allowedTags.has(tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }

    for (const attribute of Array.from(element.attributes)) {
      element.removeAttribute(attribute.name);
    }
  }

  return template.innerHTML;
}

function paginateGroups(groups: DemoGroup[], targetDemosPerPage: number) {
  const pages: DemoGroup[][] = [];
  let page: DemoGroup[] = [];
  let demoCount = 0;

  for (const group of groups) {
    const wouldOverflow = page.length > 0 && demoCount + group.demos.length > targetDemosPerPage;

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

function RecognitionSlide({
  item,
  index,
  total,
}: {
  item: RecognitionItem;
  index: number;
  total: number;
}) {
  return (
    <section className="recognition-page">
      <div className="recognition-page__content">
        <span className="recognition-page__eyebrow">{item.label ?? "Team Recognition"}</span>
        <h2>{item.title}</h2>
        <div
          className="recognition-page__rich-text"
          dangerouslySetInnerHTML={{ __html: sanitizeRecognitionHtml(item.richTextHtml) }}
        />
      </div>
      <div className="recognition-page__footer">
        <span>{total > 1 ? `Recognition ${index + 1} of ${total}` : "Team Recognition"}</span>
        <span>Auto-advances in {RECOGNITION_DURATION_MS / 1000} seconds</span>
      </div>
    </section>
  );
}

function DemoRow({ demo }: { demo: DemoRecord }) {
  const status = overallStatus(demo);
  const tone = rowTone(demo);

  return (
    <div className={`demo-row demo-row--${status} demo-row-tone--${tone}`}>
      <div className="time-cell">{formatTime(demo.scheduledAt)}</div>
      <div className="customer-cell">
        <strong>{demo.customer}</strong>
      </div>
      <div className="unit-stock-cell">
        <strong className="unit-name">{demo.unit}</strong>
        <span className="stock-meta">
          <strong>Stk {demo.stockNumber}</strong>
          <small className="vin-last6">VIN# {demo.vinLast6}</small>
        </span>
      </div>
      <div className="demo-tech-cell">{demo.demoTech}</div>
      <div className="pdi-tech-cell">{demo.pdiTech}</div>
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
  const targetDemosPerPage = layout === "portrait" ? PORTRAIT_DEMOS_PER_PAGE : LANDSCAPE_DEMOS_PER_PAGE;
  const pages = useMemo(() => paginateGroups(groups, targetDemosPerPage), [groups, targetDemosPerPage]);
  const activeRecognitions = useMemo(
    () => mockRecognitionItems.filter((item) => isRecognitionActive(item, todayStart)),
    [todayStart.getTime()],
  );
  const boardPageCount = pages.length;
  const cycleSlideCount = boardPageCount + activeRecognitions.length;
  const isRecognitionSlide = activeRecognitions.length > 0 && pageIndex >= boardPageCount;
  const recognitionIndex = isRecognitionSlide ? pageIndex - boardPageCount : -1;
  const activeRecognition = recognitionIndex >= 0 ? activeRecognitions[recognitionIndex] : undefined;
  const activePage = isRecognitionSlide ? [] : (pages[pageIndex] ?? pages[0] ?? []);
  const pageDemoCount = activePage.reduce((total, group) => total + group.demos.length, 0);
  const pageDuration = isRecognitionSlide
    ? RECOGNITION_DURATION_MS
    : pageIndex === 0
      ? FIRST_PAGE_DURATION_MS
      : OTHER_PAGE_DURATION_MS;
  const upcomingRisk = upcoming.filter((d) => overallStatus(d) === "at-risk").length;
  const nextDemo = upcoming.find((d) => d.scheduledAt >= now);
  const nextDemos = nextDemo
    ? upcoming.filter((d) => scheduledSlotKey(d.scheduledAt) === scheduledSlotKey(nextDemo.scheduledAt))
    : [];

  function changeLayout(nextLayout: "landscape" | "portrait") {
    setLayout(nextLayout);
    const url = new URL(window.location.href);
    url.searchParams.set("view", "board");
    url.searchParams.set("layout", nextLayout);
    window.history.replaceState({}, "", url);
  }

  function goToHuddle() {
    window.location.assign(`/?view=huddle&layout=${layout}`);
  }

  useEffect(() => {
    if (cycleSlideCount <= 1) return;

    const timer = window.setTimeout(() => {
      setPageIndex((current) => (current + 1) % cycleSlideCount);
    }, pageDuration);

    return () => window.clearTimeout(timer);
  }, [cycleSlideCount, pageIndex, pageDuration]);

  useEffect(() => {
    if (cycleSlideCount === 0) {
      if (pageIndex !== 0) setPageIndex(0);
      return;
    }

    if (pageIndex >= cycleSlideCount) setPageIndex(0);
  }, [cycleSlideCount, pageIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "2" || event.key === "ArrowRight") goToHuddle();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout]);

  return (
    <main className={`board-shell board-shell--${layout}`}>
      <header className="board-header">
        <div className="brand-lockup">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <div>
            <span>CALGARY EAST</span>
            <h1>{isRecognitionSlide ? "TEAM RECOGNITION" : "DEMO / DELIVERY BOARD"}</h1>
          </div>
        </div>

        <div className="date-lockup">
          <div className="date-lockup__top">
            <strong>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</strong>
            <div className="display-toggle" aria-label="Display page">
              <button type="button" className="display-toggle__button--active" aria-current="page">Board</button>
              <button type="button" onClick={goToHuddle}>Huddle</button>
            </div>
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
            {isRecognitionSlide
              ? <span>RECOGNITION {recognitionIndex + 1} OF {activeRecognitions.length}</span>
              : pages.length > 1
                ? <span>BOARD PAGE {pageIndex + 1} OF {pages.length} · {pageDemoCount} DEMOS</span>
                : <span>{upcoming.length} UPCOMING DEMOS</span>}
            {!isRecognitionSlide && upcomingRisk > 0 && <span className="page-risk">● {upcomingRisk} AT RISK</span>}
            {!isRecognitionSlide && activeRecognitions.length > 0 && (
              <span className="page-recognition">★ {activeRecognitions.length} RECOGNITION</span>
            )}
            <span>1 BOARD · 2 HUDDLE</span>
          </div>
        </div>

        {cycleSlideCount > 1 && (
          <div
            key={`progress-${pageIndex}`}
            className="page-progress"
            style={{ animationDuration: `${pageDuration}ms` }}
          />
        )}
      </header>

      <div className="board-body">
        {isRecognitionSlide && activeRecognition ? (
          <RecognitionSlide
            item={activeRecognition}
            index={recognitionIndex}
            total={activeRecognitions.length}
          />
        ) : <>
        <section className="next-card next-card--board">
          {nextDemo ? <>
            <div className="next-card__label">
              <span className="eyebrow">{nextDemos.length > 1 ? "Next Demos" : "Next Demo"}</span>
              {nextDemos.length > 1 && <small>{nextDemos.length} AT THIS TIME</small>}
            </div>
            <div className="next-card__when">
              <div className="next-card__date-block">
                <strong className="next-card__day">{formatNextDemoDay(nextDemo.scheduledAt)}</strong>
                <span className="next-card__calendar-date">{formatNextDemoCalendarDate(nextDemo.scheduledAt)}</span>
              </div>
              <strong className="next-card__time">{formatTime(nextDemo.scheduledAt)}</strong>
            </div>
            <div className="next-card__demos">
              {nextDemos.map((demo) => (
                <div className="next-card__demo" key={demo.id}>
                  <div className="next-card__unit">
                    <h3>{demo.customer}</h3>
                    <p>{demo.unit}</p>
                  </div>
                  <div className={`stage-chip stage-chip--${demo.stage}`}>
                    {stageText(demo.stage, demo.pdiTech)}
                  </div>
                </div>
              ))}
            </div>
          </> : <p>No more demos scheduled.</p>}
        </section>

        <section className="schedule-card">
          <div className="board-grid board-grid--header">
            <span>Time</span><span>Customer</span><span>Unit / Stock / VIN</span><span>Demo Tech</span>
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

          {cycleSlideCount > 1 && (
            <div className="page-footer">
              <div className="page-dots" aria-label="Display cycle">
                {Array.from({ length: cycleSlideCount }).map((_, index) => {
                  const recognitionDot = index >= boardPageCount;
                  return (
                    <button
                      key={index}
                      type="button"
                      className={[
                        "page-dot",
                        recognitionDot ? "page-dot--recognition" : "",
                        index === pageIndex ? "page-dot--active" : "",
                      ].filter(Boolean).join(" ")}
                      aria-label={recognitionDot
                        ? `Show recognition ${index - boardPageCount + 1}`
                        : `Show board page ${index + 1}`}
                      onClick={() => setPageIndex(index)}
                    />
                  );
                })}
              </div>
              <span>Auto-advances in {pageDuration / 1000} seconds</span>
            </div>
          )}
        </section>
        </>}
      </div>
    </main>
  );
}
