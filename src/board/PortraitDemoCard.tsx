import React from "react";
import type { DemoRecord, WorkStatus } from "../types";
import { ProPakOptions } from "./ProPakOptions";
import { JobNotes } from "./JobNotes";

export function workLabel(status: WorkStatus) {
  if (status === "complete") return "✓";
  if (status === "in-progress") return "●";
  if (status === "na") return "—";
  return "○";
}

export function PortraitDemoCard({ demo, tone, stageLabel, timeLabel, dateLabel, minHeight, notesContinuation = 0 }: {
  demo: DemoRecord; tone: string; stageLabel: string; timeLabel: string; dateLabel: string; minHeight?: number; notesContinuation?: number;
}) {
  const interior = demo.workItems?.find((item) => item.category === "detail" && /^interior clean$/i.test(item.name));
  const exterior = demo.workItems?.find((item) => item.category === "detail" && /^exterior clean$/i.test(item.name));
  const cleanTask = (label: string, status: WorkStatus) => (
    <span className={status === "complete" ? "magnet-task--complete" : undefined} title={`${label}: ${status}`}>
      {workLabel(status)} <span>{label}</span>
    </span>
  );
  return (
    <article data-demo-id={demo.id} className={`portrait-demo-card magnet-card${demo.blocker ? " magnet-card--blocked" : ""}${notesContinuation ? " magnet-card--notes-continuation" : ""} demo-row-tone--${tone}`} style={{ minHeight }}>
      {demo.blocker && <div className="magnet-card__blocker" role="note" aria-label="At risk">
        <strong>AT RISK</strong>
        <span>{demo.blocker}</span>
      </div>}
      <div className="magnet-card__customer-work">
        <strong className="magnet-card__customer">{demo.customer}</strong>
        <div className="magnet-card__clean" aria-label="Clean status">
          {interior && exterior ? <>{cleanTask("INT", interior.status)}<span>/</span>{cleanTask("EXT", exterior.status)}</>
            : cleanTask("INT / EXT", demo.detail)}
        </div>
        {demo.protection !== "na" && <strong className="magnet-card__propak-status">{workLabel(demo.protection)} ProPak</strong>}
        <ProPakOptions items={demo.workItems} compact />
      </div>
      <div className="magnet-card__identifiers">
        <span className="magnet-card__stock"><small>Stk</small> <strong>{demo.stockNumber}</strong></span>
        <span className="magnet-card__vin"><small>VIN#</small> <strong>{demo.vinLast6}</strong></span>
      </div>
      <div className="magnet-card__unit-techs">
        <strong className="magnet-card__unit">{demo.unit}</strong>
        <span className="magnet-card__tech" title={`PDI: ${demo.service}`}><small>PDI Tech</small> <b>{workLabel(demo.service)} {demo.pdiTech}</b></span>
        <span className="magnet-card__tech"><small>Demo Tech</small> <b>{demo.demoTech}</b></span>
      </div>
      <div className="magnet-card__when-stage">
        <time dateTime={demo.scheduledAt.toISOString()}>
          <strong className="magnet-card__date">{dateLabel}</strong>
          <strong className="magnet-card__time">{timeLabel}</strong>
        </time>
        <div className={`stage-chip stage-chip--${demo.stage}`}>{stageLabel}</div>
      </div>
      {demo.sublet && <div className="magnet-card__sublet">
        <strong>Sublet: {demo.sublet.type}</strong>
        <span>{demo.sublet.status === "required" ? "NOT SCHEDULED" : demo.sublet.status.toUpperCase()}
          {demo.sublet.scheduledAt && ` · ${demo.sublet.scheduledAt.toLocaleDateString([], { month: "short", day: "numeric" }).toUpperCase()}`}</span>
      </div>}
      <JobNotes notes={demo.notes} continued={notesContinuation > 0} />
    </article>
  );
}
