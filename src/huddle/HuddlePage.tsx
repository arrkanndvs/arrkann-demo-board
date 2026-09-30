import { useEffect, useState } from "react";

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

export function HuddlePage() {
  const [layout, setLayout] = useState<"landscape" | "portrait">(() => {
    const requestedLayout = new URLSearchParams(window.location.search).get("layout");
    return requestedLayout === "portrait" ? "portrait" : "landscape";
  });

  const servicePercent = budgetPercent(morningHuddle.service.actualGp, morningHuddle.service.budgetGp);
  const serviceDifference = morningHuddle.service.actualGp - morningHuddle.service.budgetGp;
  const serviceRemaining = Math.max(0, -serviceDifference);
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
    url.searchParams.set("view", "huddle");
    window.history.replaceState({}, "", url);
  }

  function goToBoard() {
    window.location.assign(`/?view=board&layout=${layout}`);
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "1" || event.key === "ArrowLeft") goToBoard();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout]);

  return (
    <main className={`huddle-screen huddle-screen--${layout}`}>
      <header className="board-header">
        <div className="brand-lockup">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <div>
            <span>CALGARY EAST</span>
            <h1>MORNING HUDDLE</h1>
          </div>
        </div>

        <div className="date-lockup">
          <div className="date-lockup__top">
            <strong>{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</strong>
            <div className="display-toggle" aria-label="Display page">
              <button type="button" onClick={goToBoard}>Board</button>
              <button type="button" className="display-toggle__button--active" aria-current="page">Huddle</button>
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
            <span>1 BOARD · 2 HUDDLE · ← / → SWITCH</span>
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
            <div><span>Gross Profit</span><strong>{formatCurrency(morningHuddle.service.actualGp)}</strong></div>
            <div><span>GP Budget</span><strong>{formatCurrency(morningHuddle.service.budgetGp)}</strong></div>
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
            <span><strong>{morningHuddle.workDaysRemaining}</strong> workdays remaining</span>
            <span><strong>{morningHuddle.scheduledTechs}</strong> scheduled techs</span>
            <span><strong>{formatCurrency(morningHuddle.averageBillingRate)}</strong> billing rate</span>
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
            <div><span>Gross Profit</span><strong>{formatCurrency(morningHuddle.parts.actualGp)}</strong></div>
            <div><span>GP Budget</span><strong>{formatCurrency(morningHuddle.parts.budgetGp)}</strong></div>
            <div>
              <span>{partsDifference >= 0 ? "Ahead" : "Remaining"}</span>
              <strong className={partsDifference >= 0 ? "budget-ahead" : ""}>
                {formatCurrency(Math.abs(partsDifference))}
              </strong>
            </div>
          </div>
        </section>

        <section className="huddle-screen__card huddle-screen__announcements">
          <div className="huddle-screen__title-row">
            <div>
              <span className="eyebrow">Announcements</span>
              <h2>Team Notes</h2>
            </div>
          </div>
          <ul>
            <li>Update demo stage as work moves through the shop.</li>
            <li>Escalate blockers before the scheduled demo time.</li>
            <li>Final clean and ProPak must be complete before customer arrival.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
