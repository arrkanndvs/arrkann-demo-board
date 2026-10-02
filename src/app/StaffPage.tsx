import { useEffect, useMemo, useState, type FormEvent } from "react";
import { loadDisplayBootstrap } from "../api/displayApi";
import { mockDemos } from "../data/mockDemos";
import type { DemoRecord, SubletStatus, WorkStatus } from "../types";

type PdiStatus = Exclude<WorkStatus, "na">;
type NoteKind = "note" | "blocker";

interface StaffNote {
  id: string;
  kind: NoteKind;
  body: string;
}

interface StaffDemo extends DemoRecord {
  pdi: PdiStatus;
  notes: StaffNote[];
}

interface DemoDraft {
  id?: string;
  scheduledLocal: string;
  customer: string;
  unit: string;
  stockNumber: string;
  vinLast6: string;
  demoTech: string;
  pdiTech: string;
  pdi: PdiStatus;
  service: WorkStatus;
  detail: WorkStatus;
  protection: WorkStatus;
  subletType: string;
  subletStatus: SubletStatus;
}

const workOptions: WorkStatus[] = ["not-started", "in-progress", "complete", "na"];
const pdiOptions: PdiStatus[] = ["not-started", "in-progress", "complete"];
const subletOptions: SubletStatus[] = ["required", "scheduled", "complete"];

function pdiFromStage(demo: DemoRecord): PdiStatus {
  if (demo.stage === "in-pdi") return "in-progress";
  if (demo.stage === "ready-detail" || demo.stage === "in-detail" || demo.stage === "complete") return "complete";
  return "not-started";
}

function toStaffDemo(demo: DemoRecord): StaffDemo {
  return {
    ...demo,
    pdi: pdiFromStage(demo),
    notes: demo.blocker
      ? [{ id: `${demo.id}-blocker`, kind: "blocker", body: demo.blocker }]
      : [],
  };
}

function statusLabel(status: WorkStatus | PdiStatus | SubletStatus) {
  if (status === "not-started") return "Not Started";
  if (status === "in-progress") return "In Progress";
  if (status === "complete") return "Complete";
  if (status === "required") return "Required";
  if (status === "scheduled") return "Scheduled";
  return "N/A";
}

function isDone(status: WorkStatus | PdiStatus) {
  return status === "complete" || status === "na";
}

function derivedStage(demo: StaffDemo) {
  const everythingComplete =
    isDone(demo.pdi)
    && isDone(demo.service)
    && isDone(demo.detail)
    && isDone(demo.protection)
    && (!demo.sublet || demo.sublet.status === "complete");

  if (everythingComplete) return "COMPLETE";
  if (demo.pdi === "in-progress") return demo.pdiTech && demo.pdiTech !== "—"
    ? `PDI: ${demo.pdiTech.toUpperCase()}`
    : "IN PDI";
  if (demo.pdi === "complete" && demo.detail === "in-progress") return "IN DETAIL";
  if (demo.pdi === "complete" && demo.detail === "not-started") return "READY FOR DETAIL";
  if (demo.pdi === "complete" && demo.detail === "complete") return "WORK REMAINS";
  if (demo.pdiTech && demo.pdiTech !== "—") return `NEXT: ${demo.pdiTech.toUpperCase()}`;
  return "UNSCHEDULED";
}

function stageTone(stage: string) {
  if (stage === "COMPLETE") return "complete";
  if (stage === "IN DETAIL") return "detail";
  if (stage === "READY FOR DETAIL") return "ready-detail";
  if (stage.startsWith("PDI:")) return "pdi";
  if (stage === "WORK REMAINS") return "work-remains";
  if (stage.startsWith("NEXT:")) return "next";
  return "unscheduled";
}

function cycleStatus<T extends string>(current: T, values: readonly T[]) {
  const index = values.indexOf(current);
  return values[(index + 1) % values.length];
}

function formatDemoDate(date: Date) {
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatDemoTime(date: Date) {
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function toDateTimeLocal(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function emptyDraft(): DemoDraft {
  const scheduled = new Date();
  scheduled.setMinutes(0, 0, 0);
  scheduled.setHours(scheduled.getHours() + 1);

  return {
    scheduledLocal: toDateTimeLocal(scheduled),
    customer: "",
    unit: "",
    stockNumber: "",
    vinLast6: "",
    demoTech: "—",
    pdiTech: "—",
    pdi: "not-started",
    service: "not-started",
    detail: "not-started",
    protection: "na",
    subletType: "",
    subletStatus: "required",
  };
}

function draftFromDemo(demo: StaffDemo): DemoDraft {
  return {
    id: demo.id,
    scheduledLocal: toDateTimeLocal(demo.scheduledAt),
    customer: demo.customer,
    unit: demo.unit,
    stockNumber: demo.stockNumber,
    vinLast6: demo.vinLast6,
    demoTech: demo.demoTech,
    pdiTech: demo.pdiTech,
    pdi: demo.pdi,
    service: demo.service,
    detail: demo.detail,
    protection: demo.protection,
    subletType: demo.sublet?.type ?? "",
    subletStatus: demo.sublet?.status ?? "required",
  };
}

function StatusButton({
  label,
  value,
  onClick,
}: {
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`shop-status shop-status--${value}`}
      onClick={onClick}
      title="Preview interaction only — not saved to Neon"
    >
      <span>{label}</span>
      <strong>{statusLabel(value as WorkStatus)}</strong>
    </button>
  );
}

function StaffNav({ section }: { section: "shop" | "demos" }) {
  return (
    <nav className="staff-app__nav" aria-label="Staff workspace">
      <a className={section === "shop" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href="/?view=app&section=shop">
        Shop Status
      </a>
      <a className={section === "demos" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href="/?view=app&section=demos">
        Demo Management
      </a>
      <span className="staff-app__nav-link staff-app__nav-link--future">Notices · next</span>
      <span className="staff-app__nav-link staff-app__nav-link--future">KPIs · next</span>
    </nav>
  );
}

function ShopPage({
  demos,
  dealershipName,
  updateDemo,
}: {
  demos: StaffDemo[];
  dealershipName: string;
  updateDemo: (id: string, updater: (demo: StaffDemo) => StaffDemo) => void;
}) {
  const [range, setRange] = useState<"today" | "week" | "all">("today");
  const [noteDemoId, setNoteDemoId] = useState<string | null>(null);
  const [noteKind, setNoteKind] = useState<NoteKind>("note");
  const [noteBody, setNoteBody] = useState("");

  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const weekEnd = new Date(start);
  weekEnd.setDate(weekEnd.getDate() + 7);

  const visibleDemos = useMemo(() => demos.filter((demo) => {
    if (range === "all") return demo.scheduledAt >= start;
    if (range === "week") return demo.scheduledAt >= start && demo.scheduledAt < weekEnd;
    return demo.scheduledAt >= start && demo.scheduledAt < new Date(start.getTime() + 86_400_000);
  }), [demos, range, start.getTime(), weekEnd.getTime()]);

  function addNote(event: FormEvent, demoId: string) {
    event.preventDefault();
    const body = noteBody.trim();
    if (!body) return;

    updateDemo(demoId, (demo) => ({
      ...demo,
      notes: [...demo.notes, {
        id: `${demo.id}-preview-${Date.now()}`,
        kind: noteKind,
        body,
      }],
    }));

    setNoteBody("");
    setNoteDemoId(null);
    setNoteKind("note");
  }

  return (
    <>
      <div className="staff-app__title-row">
        <div>
          <span className="eyebrow">{dealershipName} · Technician Preview</span>
          <h1>Shop Status</h1>
          <p>Fast job updates for PDI, Service, Clean, ProPak, Sublet, Notes and Blockers.</p>
        </div>
        <div className="staff-app__view-links">
          <a href="/?view=board&layout=landscape">Open TV Board</a>
        </div>
      </div>

      <div className="staff-preview-banner">
        <strong>WORKFLOW PREVIEW</strong>
        <span>These controls are interactive so we can test the design, but changes on this page are not saved to Neon yet.</span>
      </div>

      <div className="shop-toolbar">
        <div className="shop-toolbar__tabs">
          <button type="button" className={range === "today" ? "is-active" : ""} onClick={() => setRange("today")}>Today</button>
          <button type="button" className={range === "week" ? "is-active" : ""} onClick={() => setRange("week")}>Next 7 Days</button>
          <button type="button" className={range === "all" ? "is-active" : ""} onClick={() => setRange("all")}>All Upcoming</button>
        </div>
        <strong>{visibleDemos.length} demo{visibleDemos.length === 1 ? "" : "s"}</strong>
      </div>

      <section className="shop-list">
        {visibleDemos.length === 0 && (
          <div className="staff-empty">No demos in this time range.</div>
        )}

        {visibleDemos.map((demo) => {
          const stage = derivedStage(demo);
          const blockers = demo.notes.filter((note) => note.kind === "blocker");
          const notes = demo.notes.filter((note) => note.kind === "note");

          return (
            <article className="shop-job" key={demo.id}>
              <header className="shop-job__header">
                <div className="shop-job__time">
                  <strong>{formatDemoTime(demo.scheduledAt)}</strong>
                  <span>{formatDemoDate(demo.scheduledAt)}</span>
                </div>
                <div className="shop-job__identity">
                  <h2>{demo.customer}</h2>
                  <p>{demo.unit}</p>
                  <span>Stk {demo.stockNumber} · VIN# {demo.vinLast6}</span>
                </div>
                <div className="shop-job__assignment">
                  <span>PDI Tech</span>
                  <strong>{demo.pdiTech || "—"}</strong>
                </div>
                <div className={`shop-stage shop-stage--${stageTone(stage)}`}>{stage}</div>
              </header>

              <div className="shop-job__statuses">
                <StatusButton
                  label="PDI"
                  value={demo.pdi}
                  onClick={() => updateDemo(demo.id, (current) => ({
                    ...current,
                    pdi: cycleStatus(current.pdi, pdiOptions),
                  }))}
                />
                <StatusButton
                  label="SVC"
                  value={demo.service}
                  onClick={() => updateDemo(demo.id, (current) => ({
                    ...current,
                    service: cycleStatus(current.service, workOptions),
                  }))}
                />
                <StatusButton
                  label="CLEAN"
                  value={demo.detail}
                  onClick={() => updateDemo(demo.id, (current) => ({
                    ...current,
                    detail: cycleStatus(current.detail, workOptions),
                  }))}
                />
                <StatusButton
                  label="PROPAK"
                  value={demo.protection}
                  onClick={() => updateDemo(demo.id, (current) => ({
                    ...current,
                    protection: cycleStatus(current.protection, workOptions),
                  }))}
                />
                {demo.sublet ? (
                  <StatusButton
                    label={demo.sublet.type}
                    value={demo.sublet.status}
                    onClick={() => updateDemo(demo.id, (current) => ({
                      ...current,
                      sublet: current.sublet
                        ? {
                            ...current.sublet,
                            status: cycleStatus(current.sublet.status, subletOptions),
                          }
                        : undefined,
                    }))}
                  />
                ) : (
                  <div className="shop-status shop-status--na shop-status--static">
                    <span>SUBLET</span>
                    <strong>N/A</strong>
                  </div>
                )}
              </div>

              {(blockers.length > 0 || notes.length > 0) && (
                <div className="shop-job__notes">
                  {blockers.map((note) => (
                    <div className="shop-note shop-note--blocker" key={note.id}>
                      <strong>BLOCKER / AT RISK</strong>
                      <span>{note.body}</span>
                    </div>
                  ))}
                  {notes.map((note) => (
                    <div className="shop-note" key={note.id}>
                      <strong>JOB NOTE</strong>
                      <span>{note.body}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="shop-job__actions">
                <button type="button" onClick={() => {
                  setNoteDemoId(noteDemoId === demo.id ? null : demo.id);
                  setNoteKind("note");
                  setNoteBody("");
                }}>+ Job Note</button>
                <button type="button" className="shop-job__blocker-button" onClick={() => {
                  setNoteDemoId(demo.id);
                  setNoteKind("blocker");
                  setNoteBody("");
                }}>+ Blocker</button>
              </div>

              {noteDemoId === demo.id && (
                <form className="shop-note-composer" onSubmit={(event) => addNote(event, demo.id)}>
                  <div className="shop-note-composer__kind">
                    <button type="button" className={noteKind === "note" ? "is-active" : ""} onClick={() => setNoteKind("note")}>Job Note</button>
                    <button type="button" className={noteKind === "blocker" ? "is-active is-blocker" : ""} onClick={() => setNoteKind("blocker")}>Blocker / At Risk</button>
                  </div>
                  <textarea
                    value={noteBody}
                    onChange={(event) => setNoteBody(event.target.value)}
                    placeholder={noteKind === "blocker"
                      ? "Example: Waiting parts — thermostat ETA 1:00 PM"
                      : "Add an operational note for this job"}
                    autoFocus
                  />
                  <div className="shop-note-composer__actions">
                    <button type="button" onClick={() => setNoteDemoId(null)}>Cancel</button>
                    <button type="submit" className="is-primary">Add to Preview</button>
                  </div>
                </form>
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}

function DemoManagementPage({
  demos,
  dealershipName,
  setDemos,
}: {
  demos: StaffDemo[];
  dealershipName: string;
  setDemos: React.Dispatch<React.SetStateAction<StaffDemo[]>>;
}) {
  const [draft, setDraft] = useState<DemoDraft | null>(null);
  const [search, setSearch] = useState("");

  const technicians = useMemo(() => {
    const names = new Set<string>(["—"]);
    demos.forEach((demo) => {
      if (demo.demoTech) names.add(demo.demoTech);
      if (demo.pdiTech) names.add(demo.pdiTech);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [demos]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return demos;
    return demos.filter((demo) =>
      demo.customer.toLowerCase().includes(term)
      || demo.unit.toLowerCase().includes(term)
      || demo.stockNumber.toLowerCase().includes(term)
      || demo.vinLast6.toLowerCase().includes(term)
    );
  }, [demos, search]);

  function saveDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;

    const scheduledAt = new Date(draft.scheduledLocal);
    const existing = draft.id ? demos.find((demo) => demo.id === draft.id) : undefined;
    const next: StaffDemo = {
      id: draft.id ?? `preview-${Date.now()}`,
      scheduledAt,
      customer: draft.customer || "New Customer",
      unit: draft.unit || "Unit not entered",
      stockNumber: draft.stockNumber || "TBD",
      vinLast6: draft.vinLast6.toUpperCase().slice(-6).padStart(6, "0"),
      demoTech: draft.demoTech,
      pdiTech: draft.pdiTech,
      pdi: draft.pdi,
      service: draft.service,
      detail: draft.detail,
      protection: draft.protection,
      stage: existing?.stage ?? "unscheduled",
      blocker: existing?.blocker,
      notes: existing?.notes ?? [],
      sublet: draft.subletType.trim()
        ? {
            type: draft.subletType.trim(),
            status: draft.subletStatus,
            scheduledAt: existing?.sublet?.scheduledAt,
          }
        : undefined,
    };

    setDemos((current) => {
      const without = current.filter((demo) => demo.id !== next.id);
      return [...without, next].sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
    });
    setDraft(null);
  }

  return (
    <>
      <div className="staff-app__title-row">
        <div>
          <span className="eyebrow">{dealershipName} · Admin / Manager Preview</span>
          <h1>Demo Management</h1>
          <p>Create and schedule demos, assign staff, update work status and manage sublets.</p>
        </div>
        <button className="staff-primary-button" type="button" onClick={() => setDraft(emptyDraft())}>+ Add Demo</button>
      </div>

      <div className="staff-preview-banner">
        <strong>WORKFLOW PREVIEW</strong>
        <span>Live Demo data is loaded from Neon, but edits and newly added jobs stay in this browser only for now.</span>
      </div>

      <section className="admin-workspace">
        <div className="admin-list">
          <div className="admin-list__toolbar">
            <div>
              <h2>Upcoming Demos</h2>
              <span>{filtered.length} shown</span>
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customer, unit, stock or VIN"
            />
          </div>

          <div className="admin-table">
            <div className="admin-row admin-row--header">
              <span>Date / Time</span>
              <span>Customer / Unit</span>
              <span>PDI Tech</span>
              <span>Stage</span>
              <span></span>
            </div>
            {filtered.map((demo) => {
              const stage = derivedStage(demo);
              return (
                <div className="admin-row" key={demo.id}>
                  <span>
                    <strong>{formatDemoDate(demo.scheduledAt)}</strong>
                    <small>{formatDemoTime(demo.scheduledAt)}</small>
                  </span>
                  <span>
                    <strong>{demo.customer}</strong>
                    <small>{demo.unit} · Stk {demo.stockNumber}</small>
                  </span>
                  <span>{demo.pdiTech}</span>
                  <span><i className={`admin-stage admin-stage--${stageTone(stage)}`}>{stage}</i></span>
                  <button type="button" onClick={() => setDraft(draftFromDemo(demo))}>Edit</button>
                </div>
              );
            })}
          </div>
        </div>

        <aside className={draft ? "admin-editor admin-editor--open" : "admin-editor"}>
          {!draft ? (
            <div className="admin-editor__empty">
              <strong>Select a Demo to edit</strong>
              <span>or use + Add Demo to preview the new-job form.</span>
            </div>
          ) : (
            <form onSubmit={saveDraft}>
              <header className="admin-editor__header">
                <div>
                  <span className="eyebrow">{draft.id ? "Edit Demo" : "New Demo"}</span>
                  <h2>{draft.customer || "New Demo"}</h2>
                </div>
                <button type="button" onClick={() => setDraft(null)}>×</button>
              </header>

              <div className="admin-form-grid">
                <label className="admin-field admin-field--wide">
                  <span>Demo Date / Time</span>
                  <input type="datetime-local" value={draft.scheduledLocal} onChange={(event) => setDraft({ ...draft, scheduledLocal: event.target.value })} required />
                </label>
                <label className="admin-field">
                  <span>Customer</span>
                  <input value={draft.customer} onChange={(event) => setDraft({ ...draft, customer: event.target.value })} />
                </label>
                <label className="admin-field">
                  <span>Unit</span>
                  <input value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} />
                </label>
                <label className="admin-field">
                  <span>Stock #</span>
                  <input value={draft.stockNumber} onChange={(event) => setDraft({ ...draft, stockNumber: event.target.value })} />
                </label>
                <label className="admin-field">
                  <span>VIN Last 6</span>
                  <input maxLength={6} value={draft.vinLast6} onChange={(event) => setDraft({ ...draft, vinLast6: event.target.value.toUpperCase() })} />
                </label>
                <label className="admin-field">
                  <span>Demo Tech</span>
                  <select value={draft.demoTech} onChange={(event) => setDraft({ ...draft, demoTech: event.target.value })}>
                    {technicians.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                <label className="admin-field">
                  <span>PDI Tech</span>
                  <select value={draft.pdiTech} onChange={(event) => setDraft({ ...draft, pdiTech: event.target.value })}>
                    {technicians.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
              </div>

              <div className="admin-editor__section">
                <h3>Work Status</h3>
                <div className="admin-status-grid">
                  <label><span>PDI</span><select value={draft.pdi} onChange={(event) => setDraft({ ...draft, pdi: event.target.value as PdiStatus })}>{pdiOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}</select></label>
                  <label><span>Service</span><select value={draft.service} onChange={(event) => setDraft({ ...draft, service: event.target.value as WorkStatus })}>{workOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}</select></label>
                  <label><span>Clean</span><select value={draft.detail} onChange={(event) => setDraft({ ...draft, detail: event.target.value as WorkStatus })}>{workOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}</select></label>
                  <label><span>ProPak</span><select value={draft.protection} onChange={(event) => setDraft({ ...draft, protection: event.target.value as WorkStatus })}>{workOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}</select></label>
                </div>
              </div>

              <div className="admin-editor__section">
                <h3>Sublet</h3>
                <div className="admin-form-grid">
                  <label className="admin-field admin-field--wide">
                    <span>Sublet Type</span>
                    <input value={draft.subletType} onChange={(event) => setDraft({ ...draft, subletType: event.target.value })} placeholder="Leave blank if no sublet" />
                  </label>
                  <label className="admin-field admin-field--wide">
                    <span>Status</span>
                    <select value={draft.subletStatus} onChange={(event) => setDraft({ ...draft, subletStatus: event.target.value as SubletStatus })} disabled={!draft.subletType.trim()}>
                      {subletOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              <footer className="admin-editor__footer">
                <button type="button" onClick={() => setDraft(null)}>Cancel</button>
                <button type="submit" className="staff-primary-button">Save Preview Changes</button>
              </footer>
            </form>
          )}
        </aside>
      </section>
    </>
  );
}

export function StaffPage() {
  const sectionParam = new URLSearchParams(window.location.search).get("section");
  const section: "shop" | "demos" = sectionParam === "shop" ? "shop" : "demos";
  const [demos, setDemos] = useState<StaffDemo[]>([]);
  const [dealershipName, setDealershipName] = useState("Calgary East");
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"live" | "fallback">("live");

  useEffect(() => {
    let mounted = true;

    loadDisplayBootstrap()
      .then((data) => {
        if (!mounted) return;
        setDemos(data.demos.map(toStaffDemo));
        setDealershipName(data.dealership.name);
        setSource("live");
      })
      .catch((error) => {
        console.error("Unable to load staff preview data; using local fallback.", error);
        if (!mounted) return;
        setDemos(mockDemos.map(toStaffDemo));
        setSource("fallback");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  function updateDemo(id: string, updater: (demo: StaffDemo) => StaffDemo) {
    setDemos((current) => current.map((demo) => demo.id === id ? updater(demo) : demo));
  }

  return (
    <main className="staff-app">
      <header className="staff-app__topbar">
        <a className="staff-app__brand" href="/?view=app&section=demos">
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <span>
            <strong>Demo Tracking</strong>
            <small>{dealershipName}</small>
          </span>
        </a>
        <StaffNav section={section} />
        <div className="staff-app__identity">
          <span className={source === "live" ? "staff-data-source staff-data-source--live" : "staff-data-source"}>
            {source === "live" ? "● LIVE DATA" : "● FALLBACK DATA"}
          </span>
          <strong>Auth coming next</strong>
        </div>
      </header>

      <div className="staff-app__content">
        {loading ? (
          <div className="staff-loading">Loading Calgary East Demo data…</div>
        ) : section === "shop" ? (
          <ShopPage
            demos={demos}
            dealershipName={dealershipName}
            updateDemo={updateDemo}
          />
        ) : (
          <DemoManagementPage
            demos={demos}
            dealershipName={dealershipName}
            setDemos={setDemos}
          />
        )}
      </div>
    </main>
  );
}
