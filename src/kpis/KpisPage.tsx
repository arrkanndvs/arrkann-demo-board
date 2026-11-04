import { displayPageHref } from "../../shared/dealershipContext.js";
import { useEffect, useMemo, useState } from "react";
import { formatPeriodDate, loadDisplayBootstrap, requestedDealershipCode, type DisplayBootstrap } from "../api/displayApi";

const emptyKpis = {
  workDaysInMonth: 0,
  workDaysRemaining: 0,
  scheduledTechs: 0,
  averageBillingRate: 0,
  service: {
    actualGp: 0,
    budgetGp: 0,
  },
  parts: {
    actualGp: 0,
    budgetGp: 0,
  },
  shopEfficiency: {
    periodStart: "—",
    periodEnd: "—",
    percent: 0,
  },
};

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

export function KpisPage() {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [displayData, setDisplayData] = useState<DisplayBootstrap | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [layout, setLayout] = useState<"landscape" | "portrait">(() => {
    const requestedLayout = new URLSearchParams(window.location.search).get("layout");
    if (requestedLayout === "portrait" || requestedLayout === "landscape") return requestedLayout;

    const savedLayout = window.localStorage.getItem("arrkann-display-layout");
    if (savedLayout === "portrait" || savedLayout === "landscape") return savedLayout;

    return window.innerHeight > window.innerWidth ? "portrait" : "landscape";
  });

  const kpis = useMemo(() => {
    if (!displayData?.kpi) return emptyKpis;

    return {
      workDaysInMonth: displayData.kpi.workDaysInMonth ?? emptyKpis.workDaysInMonth,
      workDaysRemaining: displayData.kpi.workDaysRemaining ?? 0,
      scheduledTechs: displayData.kpi.scheduledTechs,
      averageBillingRate: displayData.kpi.averageBillingRate,
      service: displayData.kpi.service,
      parts: displayData.kpi.parts,
      shopEfficiency: {
        periodStart: formatPeriodDate(displayData.kpi.periodStart),
        periodEnd: formatPeriodDate(displayData.kpi.periodEnd),
        percent: displayData.kpi.shopEfficiency.percent,
      },
    };
  }, [displayData]);

  const dealershipName = displayData?.dealership.name.toUpperCase() ?? requestedDealershipCode();
  const servicePercent = budgetPercent(kpis.service.actualGp, kpis.service.budgetGp);
  const serviceDifference = kpis.service.actualGp - kpis.service.budgetGp;
  const serviceRemaining = Math.max(0, -serviceDifference);
  const serviceHoursRequired = kpis.averageBillingRate > 0
    ? serviceRemaining / kpis.averageBillingRate
    : 0;
  const remainingTechDays = kpis.workDaysRemaining * kpis.scheduledTechs;
  const serviceHoursPerTechDay = remainingTechDays > 0
    ? serviceHoursRequired / remainingTechDays
    : 0;

  const partsPercent = budgetPercent(kpis.parts.actualGp, kpis.parts.budgetGp);
  const partsDifference = kpis.parts.actualGp - kpis.parts.budgetGp;

  useEffect(() => {
    let mounted = true;

    const refresh = async () => {
      try {
        const data = await loadDisplayBootstrap();
        if (mounted) { setDisplayData(data); setLoadError(null); }
      } catch (error) {
        console.error("Unable to refresh KPI data.", error);
        if (mounted) setLoadError("Live KPI data unavailable. Check your connection and retry.");
      }
    };

    // Fetch on entry and each explicit KPI click, with no recurring polling.
    void refresh();

    return () => {
      mounted = false;
    };
  }, [refreshVersion]);

  function changeLayout(nextLayout: "landscape" | "portrait") {
    setLayout(nextLayout);
    window.localStorage.setItem("arrkann-display-layout", nextLayout);
    const url = new URL(window.location.href);
    url.searchParams.set("layout", nextLayout);
    url.searchParams.set("view", "kpis");
    window.history.replaceState({}, "", url);
  }

  function goToBoard() {
    window.location.assign(displayPageHref("board", layout, displayData?.dealership.code ?? requestedDealershipCode()));
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "1" || event.key === "ArrowLeft") goToBoard();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout]);

  if (!displayData?.kpi) return (
    <main className={`huddle-screen huddle-screen--${layout}`}><div className="staff-empty" role="status">
      <h1>{dealershipName} · KPIs</h1>
      <p>{loadError ?? (displayData ? "No published KPIs for this dealership." : "Loading dealership KPIs…")}</p>
      <button className="staff-primary-button" onClick={() => setRefreshVersion((version) => version + 1)}>Retry KPIs</button>
      <button className="staff-secondary-button" onClick={goToBoard}>Board</button>
    </div></main>
  );

  return (
    <main className={`huddle-screen huddle-screen--${layout}`}>
      {loadError && <p className="display-data-warning" role="status">Data may be stale. Last updated {new Date(displayData.generatedAt).toLocaleString()}. Click KPIs to retry.</p>}
      <header className="board-header">
        <div className="brand-lockup">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <div>
            <span>{dealershipName}</span>
            <h1>KPIs</h1>
          </div>
        </div>

        <div className="date-lockup">
          <div className="date-lockup__top">
            <strong>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</strong>
            <div className="display-toggle" aria-label="Display page">
              <button type="button" onClick={goToBoard}>Board</button>
              <button type="button" className="display-toggle__button--active" aria-current="page" onClick={() => setRefreshVersion((version) => version + 1)}>KPIs</button>
            </div>
            <div className="orientation-toggle" aria-label="Display orientation">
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
            <span>1 BOARD · 2 KPIs · ← / → SWITCH</span>
          </div>
        </div>
      </header>

      <div className="huddle-screen__body">
        <section className="huddle-screen__card huddle-screen__card--service">
          <div className="huddle-screen__title-row">
            <div>
              <span className="eyebrow">Service</span>
              <h2>Month to Date</h2>
            </div>
            <strong>{servicePercent}% <small>TO BUDGET</small></strong>
          </div>

          <div className="huddle-screen__progress" aria-label={`Service ${servicePercent}% to budget`}>
            <span style={{ width: `${Math.min(servicePercent, 100)}%` }} />
          </div>

          <div className="huddle-screen__metrics">
            <div><span>Gross Profit</span><strong>{formatCurrency(kpis.service.actualGp)}</strong></div>
            <div><span>GP Budget</span><strong>{formatCurrency(kpis.service.budgetGp)}</strong></div>
            <div>
              <span>{serviceDifference >= 0 ? "Ahead" : "Remaining"}</span>
              <strong className={serviceDifference >= 0 ? "budget-ahead" : ""}>
                {formatCurrency(Math.abs(serviceDifference))}
              </strong>
            </div>
          </div>

          <div className="huddle-screen__hours">
            <div className="huddle-screen__hours-main">
              <strong>{serviceHoursPerTechDay.toFixed(1)}</strong>
              <span>HRS / TECH / DAY</span>
            </div>
            <div className="huddle-screen__hours-detail">
              <strong>{Math.round(serviceHoursRequired)} collectable hours</strong>
              <span>required to reach Service budget</span>
            </div>
          </div>

          <div className="huddle-screen__context">
            <span><strong>{kpis.workDaysRemaining}</strong> workdays remaining</span>
            <span><strong>{kpis.scheduledTechs}</strong> scheduled techs</span>
            <span><strong>{formatCurrency(kpis.averageBillingRate)}</strong> billing rate</span>
          </div>
        </section>

        <section className="huddle-screen__card huddle-screen__card--parts">
          <div className="huddle-screen__title-row">
            <div>
              <span className="eyebrow">Parts</span>
              <h2>Month to Date</h2>
            </div>
            <strong className={partsPercent >= 100 ? "budget-ahead" : ""}>{partsPercent}% <small>TO BUDGET</small></strong>
          </div>

          <div className="huddle-screen__progress huddle-screen__progress--parts" aria-label={`Parts ${partsPercent}% to budget`}>
            <span style={{ width: `${Math.min(partsPercent, 100)}%` }} />
          </div>

          <div className="huddle-screen__metrics huddle-screen__metrics--parts">
            <div><span>Gross Profit</span><strong>{formatCurrency(kpis.parts.actualGp)}</strong></div>
            <div><span>GP Budget</span><strong>{formatCurrency(kpis.parts.budgetGp)}</strong></div>
            <div>
              <span>{partsDifference >= 0 ? "Ahead" : "Remaining"}</span>
              <strong className={partsDifference >= 0 ? "budget-ahead" : ""}>
                {formatCurrency(Math.abs(partsDifference))}
              </strong>
            </div>
          </div>
        </section>

        <section className="huddle-screen__card huddle-screen__card--efficiency">
          <div className="efficiency-kpi__label">Average Shop Efficiency</div>
          <div className="efficiency-kpi__period">
            For Period {kpis.shopEfficiency.periodStart}–{kpis.shopEfficiency.periodEnd}
          </div>
          <strong className="efficiency-kpi__value">{kpis.shopEfficiency.percent}%</strong>
        </section>
      </div>
    </main>
  );
}
