import { displayPageHref } from "../../shared/dealershipContext.js";
import { advanceDisplayRotation, initialDisplayRotation, restartBoardPass } from "./displayRotation";
import { paginatePortraitGroups } from "./pagination";
import { portraitCardHeight } from "./ProPakOptions";
import { PortraitDemoCard, workLabel } from "./PortraitDemoCard";
import { measurePortraitLayout, type PortraitDisplayDemo } from "./portraitLayout";
import type { CSSProperties } from "react";
import { startVisiblePolling } from "../api/visiblePolling";
import { BOARD_POLL_INTERVAL_MS, isDisplayPollingTime } from "../api/displayPolling";
import { subscribeDemoArchived, excludeArchivedDemos } from "../api/demoChanges";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { loadDisplayBootstrap, requestedDealershipCode, type DisplayBootstrap } from "../api/displayApi";
import type { DemoRecord, DemoStage, OverallStatus, NoticeItem } from "../types";

const LANDSCAPE_DEMOS_PER_PAGE = 9;
const FIRST_PAGE_DURATION_MS = 15000;
const OTHER_PAGE_DURATION_MS = 10000;
const NOTICE_DURATION_MS = 12000;
const MIN_NOTICE_TITLE_FONT_SIZE = 30;
const MIN_NOTICE_BODY_FONT_SIZE = 18;

type DemoGroup = {
  key: string;
  date: Date;
  demos: PortraitDisplayDemo[];
};

function displayDemoCount(demos: PortraitDisplayDemo[]) {
  return new Set(demos.map((demo) => demo.displaySourceId ?? demo.id)).size;
}

function overallStatus(demo: DemoRecord): OverallStatus {
  const required = [demo.service, demo.detail, demo.protection].filter((s) => s !== "na");
  const subletIncomplete = demo.sublet && demo.sublet.status !== "complete";

  if (demo.blocker) return "at-risk";
  if (required.every((s) => s === "complete") && !subletIncomplete) return "ready";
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
  if (stage === "work-remains") return "WORK REMAINS";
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
  return date.toLocaleDateString([], { month: "short", day: "numeric" }).toUpperCase();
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

function groupByDay(demos: PortraitDisplayDemo[]) {
  return demos.reduce<DemoGroup[]>((acc, demo) => {
    const key = dateKey(demo.scheduledAt);
    const existing = acc.find((group) => group.key === key);

    if (existing) existing.demos.push(demo);
    else acc.push({ key, date: demo.scheduledAt, demos: [demo] });

    return acc;
  }, []);
}

function isNoticeActive(item: NoticeItem, today: Date) {
  const start = new Date(item.startDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(item.endDate);
  end.setHours(0, 0, 0, 0);
  return today >= start && today <= end;
}

function sanitizeNoticeHtml(html: string) {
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

function NoticeSlide({
  item,
  index,
  total,
  durationMs,
}: {
  item: NoticeItem;
  index: number;
  total: number;
  durationMs: number;
}) {
  const imageLayout = item.imageUrl ? (item.imageLayout ?? "image-text") : "text";
  const imageFit = item.imageFit ?? "contain";
  const pageRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const richTextRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const page = pageRef.current;
    const content = contentRef.current;
    const title = titleRef.current;
    const richText = richTextRef.current;

    if (!page || !content || !title || !richText) return;

    let animationFrame = 0;

    const fitTypography = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        content.style.removeProperty("--notice-title-font-size");
        content.style.removeProperty("--notice-body-font-size");

        const preferredTitleSize = Number.parseFloat(window.getComputedStyle(title).fontSize);
        const preferredBodySize = Number.parseFloat(window.getComputedStyle(richText).fontSize);

        const applyScale = (scale: number) => {
          const titleSize = Math.max(MIN_NOTICE_TITLE_FONT_SIZE, preferredTitleSize * scale);
          const bodySize = Math.max(MIN_NOTICE_BODY_FONT_SIZE, preferredBodySize * scale);

          content.style.setProperty("--notice-title-font-size", `${titleSize}px`);
          content.style.setProperty("--notice-body-font-size", `${bodySize}px`);
        };

        const fits = () => (
          content.scrollHeight <= content.clientHeight + 1
          && content.scrollWidth <= content.clientWidth + 1
        );

        applyScale(1);
        if (fits()) return;

        let smallest = 0;
        let largest = 1;
        let bestFit = 0;

        applyScale(smallest);
        if (!fits()) return;

        for (let attempt = 0; attempt < 10; attempt += 1) {
          const candidate = (smallest + largest) / 2;
          applyScale(candidate);

          if (fits()) {
            bestFit = candidate;
            smallest = candidate;
          } else {
            largest = candidate;
          }
        }

        applyScale(bestFit);
      });
    };

    const resizeObserver = new ResizeObserver(fitTypography);
    resizeObserver.observe(page);
    resizeObserver.observe(content);
    window.addEventListener("resize", fitTypography);
    window.addEventListener("orientationchange", fitTypography);

    void document.fonts?.ready.then(fitTypography);
    fitTypography();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", fitTypography);
      window.removeEventListener("orientationchange", fitTypography);
    };
  }, [imageLayout, item.id, item.richTextHtml, item.title]);

  return (
    <section ref={pageRef} className={`notice-page notice-page--${imageLayout}`}>
      <div ref={contentRef} className="notice-page__content">
        {item.imageUrl && imageLayout !== "text" && (
          <div className="notice-page__image-wrap">
            <img
              className="notice-page__image"
              src={item.imageUrl}
              alt=""
              style={{ objectFit: imageFit }}
            />
          </div>
        )}

        {imageLayout !== "image-only" && (
          <div className="notice-page__copy">
            <span className="notice-page__eyebrow">{item.label ?? "Team Notice"}</span>
            <h2 ref={titleRef}>{item.title}</h2>
            <div
              ref={richTextRef}
              className="notice-page__rich-text"
              dangerouslySetInnerHTML={{ __html: sanitizeNoticeHtml(item.richTextHtml) }}
            />
          </div>
        )}
      </div>
      <div className="notice-page__footer">
        <span>{total > 1 ? `Notice ${index + 1} of ${total}` : "Team Notice"}</span>
        <span>Auto-advances in {durationMs / 1000} seconds</span>
      </div>
    </section>
  );
}

function DemoRow({ demo, portrait = false, minHeight }: { demo: PortraitDisplayDemo; portrait?: boolean; minHeight?: number }) {
  const status = overallStatus(demo);
  const tone = rowTone(demo);

  if (portrait) return (
    <PortraitDemoCard demo={demo} tone={tone} stageLabel={stageText(demo.stage, demo.pdiTech)}
      dateLabel={formatNextDemoCalendarDate(demo.scheduledAt)} timeLabel={formatTime(demo.scheduledAt)} minHeight={minHeight} notesContinuation={demo.notesContinuation} />
  );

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rotation, setRotation] = useState(initialDisplayRotation);
  const { pageIndex } = rotation;
  const [displayData, setDisplayData] = useState<DisplayBootstrap | null>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const measurementRef = useRef<HTMLDivElement>(null);
  const [measurementWidth, setMeasurementWidth] = useState(0);
  const [measuredLayout, setMeasuredLayout] = useState<{
    source: DemoRecord[]; demos: PortraitDisplayDemo[]; heights: Record<string, number>;
  } | null>(null);
  const [fitError, setFitError] = useState(false);
  const [portraitSpace, setPortraitSpace] = useState({ height: 1600, cardHeight: 184, width: window.innerWidth });
  const [layout, setLayout] = useState<"landscape" | "portrait">(() => {
    const requestedLayout = new URLSearchParams(window.location.search).get("layout");
    if (requestedLayout === "portrait" || requestedLayout === "landscape") return requestedLayout;

    const savedLayout = window.localStorage.getItem("arrkann-display-layout");
    if (savedLayout === "portrait" || savedLayout === "landscape") return savedLayout;

    return window.innerHeight > window.innerWidth ? "portrait" : "landscape";
  });

  const todayStart = startOfToday();
  const now = new Date();
  const demos = displayData?.demos ?? [];
  const noticeItems = displayData?.notices ?? [];
  const dealershipName = displayData?.dealership.name.toUpperCase() ?? requestedDealershipCode();
  const firstPageDurationMs = (displayData?.settings.boardFirstPageSeconds ?? FIRST_PAGE_DURATION_MS / 1000) * 1000;
  const otherPageDurationMs = (displayData?.settings.boardOtherPageSeconds ?? OTHER_PAGE_DURATION_MS / 1000) * 1000;
  const defaultNoticeDurationMs = (displayData?.settings.noticeDisplaySeconds ?? NOTICE_DURATION_MS / 1000) * 1000;

  const upcoming = useMemo(
    () => [...demos]
      .filter((d) => d.scheduledAt >= todayStart)
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime()),
    [demos, todayStart.getTime()],
  );

  const currentMeasurements = measuredLayout?.source === upcoming ? measuredLayout : null;
  const displayDemos = layout === "portrait" ? currentMeasurements?.demos ?? upcoming : upcoming;
  const groups = useMemo(() => groupByDay(displayDemos), [displayDemos]);
  const cardHeight = (demo: DemoRecord) => currentMeasurements?.heights[demo.id] ?? portraitCardHeight(demo, portraitSpace.cardHeight, portraitSpace.width);
  const pages = useMemo(() => layout === "portrait"
    ? paginatePortraitGroups(groups, portraitSpace.height, portraitSpace.cardHeight, cardHeight)
    : paginateGroups(groups, LANDSCAPE_DEMOS_PER_PAGE), [groups, layout, portraitSpace, currentMeasurements]);
  const activeNotices = useMemo(
    () => noticeItems.filter((item) => isNoticeActive(item, todayStart)),
    [noticeItems, todayStart.getTime()],
  );
  const boardPageCount = Math.max(1, pages.length);
  const cycleSlideCount = boardPageCount + activeNotices.length;
  const isNoticeSlide = activeNotices.length > 0 && pageIndex >= boardPageCount;
  const noticeIndex = isNoticeSlide ? pageIndex - boardPageCount : -1;
  const activeNotice = noticeIndex >= 0 ? activeNotices[noticeIndex] : undefined;
  const activePage = isNoticeSlide ? [] : (pages[pageIndex] ?? pages[0] ?? []);
  const pageDemoCount = displayDemoCount(activePage.flatMap((group) => group.demos));
  const activeNoticeDisplaySeconds = activeNotice && "displaySeconds" in activeNotice
    ? Number(activeNotice.displaySeconds ?? 0)
    : 0;
  const noticeDurationMs = activeNoticeDisplaySeconds > 0
    ? activeNoticeDisplaySeconds * 1000
    : defaultNoticeDurationMs;
  const pageDuration = isNoticeSlide
    ? noticeDurationMs
    : pageIndex === 0
      ? firstPageDurationMs
      : otherPageDurationMs;
  const upcomingRisk = upcoming.filter((d) => overallStatus(d) === "at-risk").length;
  const nextDemo = upcoming.find((d) => d.scheduledAt >= now);
  const nextDemos = nextDemo
    ? upcoming.filter((d) => scheduledSlotKey(d.scheduledAt) === scheduledSlotKey(nextDemo.scheduledAt))
    : [];

  useLayoutEffect(() => {
    const schedule = scheduleRef.current;
    if (layout !== "portrait" || !schedule) return;
    const measure = () => {
      const height = Math.max(0, schedule.clientHeight - 48);
      const cardHeight = window.innerWidth < 600 ? 268 : window.innerWidth >= 900 ? 184 : 156;
      const width = window.innerWidth;
      setMeasurementWidth(schedule.clientWidth - 16);
      setPortraitSpace((current) => current.height === height && current.cardHeight === cardHeight && current.width === width
        ? current : { height, cardHeight, width });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(schedule);
    window.addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [layout, displayData !== null, isNoticeSlide]);

  useLayoutEffect(() => {
    const container = measurementRef.current;
    if (layout !== "portrait" || !container || measurementWidth <= 0) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      try {
        const result = measurePortraitLayout(upcoming, container, portraitSpace.height - 36, portraitSpace.cardHeight);
        setFitError(false);
        setMeasuredLayout((current) => current?.source === upcoming && JSON.stringify(current.heights) === JSON.stringify(result.heights)
          && JSON.stringify(current.demos) === JSON.stringify(result.demos) ? current : { source: upcoming, ...result });
      } catch (error) {
        console.error("Unable to fit portrait cards", error);
        setFitError(true);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    void document.fonts?.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [layout, upcoming, measurementWidth, portraitSpace.height, portraitSpace.cardHeight, isNoticeSlide]);

  useEffect(() => {
    let mounted = true;

    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const data = await loadDisplayBootstrap();
        if (mounted) { setDisplayData({ ...data, demos: excludeArchivedDemos(data.demos) }); setLoadError(null); }
      } catch (error) {
        console.error("Unable to refresh display data.", error);
        if (mounted) setLoadError("Live data unavailable. Check your connection and retry.");
      }
    };

    const stopPolling = startVisiblePolling(refresh, BOARD_POLL_INTERVAL_MS, isDisplayPollingTime);
    const unsubscribe = subscribeDemoArchived((id) => {
      setDisplayData((current) => current
        ? { ...current, demos: current.demos.filter((demo) => demo.id !== id) }
        : current);
      if (isDisplayPollingTime()) void refresh();
    });

    return () => {
      mounted = false;
      stopPolling();
      unsubscribe();
    };
  }, []);

  function changeLayout(nextLayout: "landscape" | "portrait") {
    setLayout(nextLayout);
    window.localStorage.setItem("arrkann-display-layout", nextLayout);
    const url = new URL(window.location.href);
    url.searchParams.set("view", "board");
    url.searchParams.set("layout", nextLayout);
    window.history.replaceState({}, "", url);
  }

  function goToKpis() {
    window.location.assign(displayPageHref("kpis", layout, displayData?.dealership.code ?? requestedDealershipCode()));
  }

  useEffect(() => {
    if (cycleSlideCount <= 1) return;

    const timer = window.setTimeout(() => {
      setRotation((current) => advanceDisplayRotation(current, boardPageCount, activeNotices.length));
    }, pageDuration);

    return () => window.clearTimeout(timer);
  }, [boardPageCount, activeNotices.length, pageIndex, pageDuration]);

  useEffect(() => {
    // Remeasurement or notice changes restart at the board without losing
    // our place in the notice queue on every live-data refresh.
    setRotation((current) => restartBoardPass(current, activeNotices.length));
  }, [boardPageCount, activeNotices.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "2" || event.key === "ArrowRight") goToKpis();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout]);

  if (!displayData) return (
    <main className={`board-shell board-shell--${layout}`}><div className="staff-empty" role="status">
      <h1>{requestedDealershipCode()} · Demo Board</h1>
      <p>{loadError ?? "Loading dealership data…"}</p>
      {loadError && <button className="staff-primary-button" onClick={() => window.location.reload()}>Retry</button>}
    </div></main>
  );

  return (
    <main className={`board-shell board-shell--${layout}`}>
      {loadError && <p className="display-data-warning" role="status">Data may be stale. Last updated {new Date(displayData.generatedAt).toLocaleString()}. <button onClick={() => window.location.reload()}>Retry</button></p>}
      <header className="board-header">
        <div className="brand-lockup">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <div>
            <span>{dealershipName}</span>
            <h1>{isNoticeSlide ? "NOTICES" : "DEMO / DELIVERY BOARD"}</h1>
          </div>
        </div>

        <div className="date-lockup">
          <div className="date-lockup__top">
            <strong>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</strong>
            <div className="display-toggle" aria-label="Display page">
              <button type="button" className="display-toggle__button--active" aria-current="page">Board</button>
              <button type="button" onClick={goToKpis}>KPIs</button>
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
            {isNoticeSlide
              ? <span>NOTICE {noticeIndex + 1} OF {activeNotices.length}</span>
              : pages.length > 1
                ? <span>BOARD PAGE {pageIndex + 1} OF {pages.length} · {pageDemoCount} DEMOS</span>
                : <span>{upcoming.length} UPCOMING DEMOS</span>}
            {!isNoticeSlide && upcomingRisk > 0 && <span className="page-risk">● {upcomingRisk} AT RISK</span>}
            {!isNoticeSlide && activeNotices.length > 0 && (
              <span className="page-notice">★ {activeNotices.length} {activeNotices.length === 1 ? "NOTICE" : "NOTICES"}</span>
            )}
            <span>1 BOARD · 2 KPIs</span>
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
        {isNoticeSlide && activeNotice ? (
          <NoticeSlide
            item={activeNotice}
            index={noticeIndex}
            total={activeNotices.length}
            durationMs={noticeDurationMs}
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

        <section ref={scheduleRef} className="schedule-card">
          <div className="board-grid board-grid--header">
            <span>Time</span><span>Customer</span><span>Unit / Stock / VIN</span><span>Demo Tech</span>
            <span>PDI Tech</span><span>PDI</span><span>Clean</span><span>ProPak</span><span>Sublet</span><span>Stage</span>
          </div>

          <div className="weekly-rows" style={layout === "portrait" && !fitError ? {
            gridTemplateRows: activePage.flatMap((group) => ["28px", ...group.demos.map((demo) => `minmax(${cardHeight(demo) - 8}px, ${cardHeight(demo)}fr)`)]).join(" "),
            maxHeight: activePage.reduce((total, group) => total + 36 + group.demos.reduce((sum, demo) => sum + Math.max(368, cardHeight(demo)), 0), 0),
          } as CSSProperties : undefined}>
            {layout === "portrait" && fitError ? <p role="status">Increase the window height to display a complete demo card.</p> : activePage.map((group) => (
              <div className="day-group" key={group.key}>
                <div className="day-divider">
                  <strong>{formatDay(group.date)}</strong>
                  <span>{displayDemoCount(group.demos)} demo{displayDemoCount(group.demos) === 1 ? "" : "s"}</span>
                </div>
                {group.demos.map((demo) => <DemoRow key={demo.id} demo={demo} portrait={layout === "portrait"} minHeight={layout === "portrait" ? cardHeight(demo) - 8 : undefined} />)}
              </div>
            ))}
          </div>

          {cycleSlideCount > 1 && (
            <div className="page-footer">
              <div className="page-dots" aria-label="Display cycle">
                {Array.from({ length: cycleSlideCount }).map((_, index) => {
                  const noticeDot = index >= boardPageCount;
                  return (
                    <button
                      key={index}
                      type="button"
                      className={[
                        "page-dot",
                        noticeDot ? "page-dot--notice" : "",
                        index === pageIndex ? "page-dot--active" : "",
                      ].filter(Boolean).join(" ")}
                      aria-label={noticeDot
                        ? `Show notice ${index - boardPageCount + 1}`
                        : `Show board page ${index + 1}`}
                      onClick={() => setRotation((current) => ({ ...current, pageIndex: index }))}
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
      {layout === "portrait" && !isNoticeSlide && <div ref={measurementRef} className="portrait-card-measurements" aria-hidden="true" style={{ width: measurementWidth }}>
        {upcoming.map((demo) => <DemoRow key={demo.id} demo={demo} portrait minHeight={0} />)}
      </div>}
    </main>
  );
}
