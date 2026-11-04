import { resolveStaffDealership } from "../../shared/dealershipContext.js";
import { validateVinSuffix } from "../../shared/vin.js";
import { detailProgress } from "../../shared/demoWorkflow.js";
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { loadDisplayBootstrap, type DisplayWorkCatalogItem } from "../api/displayApi";
import {
  loadStoreUsers,
  saveStoreUserAccess,
  loadStaffTechnicians,
  saveStaffTechnician,
  type StaffTechnician,
  addDemoNote,
  archiveDemoRecord,
  createDemo,
  resolveDemoNote,
  updateDemoRecord,
  updateDetailStatus,
  updatePdiStatus,
  updateSubletStatus,
  updateWorkItemStatus,
} from "../api/staffApi";
import {
  defaultDetailCatalog,
  protectionCatalog,
  type DemoWorkCategory,
} from "../data/workCatalog";
import type { DemoRecord, DetailStatus, SubletStatus, WorkStatus } from "../types";
import { DeleteDemoDialog } from "./DeleteDemoDialog";
import { announceDemoArchived, subscribeDemoArchived, excludeArchivedDemos } from "../api/demoChanges";
import { NoticesPage } from "./NoticesPage";
import { KpisPage } from "./KpisPage";
import { TechniciansPage } from "./TechniciansPage";
import { UsersPage } from "./UsersPage";
import { TechnicianSelect } from "./TechnicianSelect";

type PdiStatus = Exclude<WorkStatus, "na">;
type NoteKind = "note" | "blocker";

export interface StaffPermissions {
  shop: boolean;
  updatePdi: boolean;
  updateDetail: boolean;
  updateWorkItems: boolean;
  updateSublets: boolean;
  addNotesAndBlockers: boolean;
  manageDemos: boolean;
  manageAssignments: boolean;
  manageSublets: boolean;
  manageNotices: boolean;
  manageKpis: boolean;
  manageUsers: boolean;
  manageTechnicians: boolean;
  manageCorporateNotices: boolean;
  multiDealership: boolean;
}

export interface StaffDealershipAccess {
  id: string;
  code: string;
  name: string;
  role: "technician" | "admin" | "manager";
  permissions: StaffPermissions;
}

export interface StaffIdentity {
  id: string;
  email: string | null;
  displayName: string;
  globalRole: "user" | "corporate" | "system-admin";
  dealerships: StaffDealershipAccess[];
}

interface StaffNote {
  id: string;
  kind: NoteKind;
  body: string;
}

interface StaffWorkItem {
  catalogId: string;
  name: string;
  category: DemoWorkCategory;
  complete: boolean;
}

interface StaffDemo extends Omit<DemoRecord, "workItems" | "notes"> {
  pdi: PdiStatus;
  detailStatus: DetailStatus;
  workItems: StaffWorkItem[];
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
  demoTechEmployeeId?: string | null;
  pdiTechEmployeeId?: string | null;
  pdiTech: string;
  pdi: PdiStatus;
  workItems: StaffWorkItem[];
  subletType: string;
  subletStatus: SubletStatus;
  subletScheduledDate: string;
  notes: StaffNote[];
}

const pdiOptions: PdiStatus[] = ["not-started", "in-progress", "complete"];
const subletOptions: SubletStatus[] = ["required", "scheduled", "complete"];

function pdiFromStage(demo: DemoRecord): PdiStatus {
  if (demo.stage === "in-pdi") return "in-progress";
  if (demo.stage === "ready-detail" || demo.stage === "in-detail" || demo.stage === "complete") return "complete";
  return "not-started";
}

function defaultDetailWork(demo?: DemoRecord): StaffWorkItem[] {
  const detailComplete = demo?.detail === "complete";
  const detailInProgress = demo?.detail === "in-progress";

  return defaultDetailCatalog.map((item, index) => ({
    catalogId: item.id,
    name: item.name,
    category: item.category,
    complete: detailComplete || (detailInProgress && index === 0),
  }));
}

function existingProtectionWork(demo?: DemoRecord): StaffWorkItem[] {
  if (!demo || demo.protection === "na") return [];

  // The current database stores only one aggregate ProPak status. Until work-item
  // assignments are persisted, map that legacy value to one preview product.
  const item = protectionCatalog[0];
  return item
    ? [{
        catalogId: item.id,
        name: item.name,
        category: item.category,
        complete: demo.protection === "complete",
      }]
    : [];
}

function toStaffDemo(demo: DemoRecord): StaffDemo {
  const liveWorkItems = demo.workItems?.map((item) => ({
    catalogId: item.catalogId,
    name: item.name,
    category: item.category,
    complete: item.status === "complete",
  }));

  const workItems = liveWorkItems?.length
    ? liveWorkItems
    : [...defaultDetailWork(demo), ...existingProtectionWork(demo)];

  const liveNotes = demo.notes?.map((note) => ({
    id: note.id,
    kind: note.type,
    body: note.body,
  }));

  const detailerWork = workItems.filter((item) =>
    item.category === "detail" || item.category === "protection"
  );
  const allDetailerWorkComplete = detailerWork.length > 0
    && detailerWork.every((item) => item.complete);
  const anyDetailerWorkComplete = detailerWork.some((item) => item.complete);

  const detailStatus: DetailStatus = demo.detailStatus
    ?? (allDetailerWorkComplete
      ? "complete"
      : demo.stage === "in-detail" || anyDetailerWorkComplete
        ? "in-progress"
        : "not-started");

  return {
    ...demo,
    pdi: demo.pdiStatus ?? pdiFromStage(demo),
    detailStatus,
    workItems,
    notes: liveNotes ?? (demo.blocker
      ? [{ id: `${demo.id}-blocker`, kind: "blocker", body: demo.blocker }]
      : []),
  };
}

function statusLabel(status: PdiStatus | SubletStatus) {
  if (status === "not-started") return "Not Started";
  if (status === "in-progress") return "In Progress";
  if (status === "complete") return "Complete";
  if (status === "required") return "Required";
  return "Scheduled";
}

function derivedStage(demo: StaffDemo) {
  const workComplete = demo.workItems.every((item) => item.complete);
  const subletComplete = !demo.sublet || demo.sublet.status === "complete";

  if (demo.pdi === "complete" && demo.detailStatus === "complete" && workComplete && subletComplete) return "COMPLETE";
  if (demo.pdi === "complete" && demo.detailStatus === "complete" && !subletComplete) return "WORK REMAINS";
  if (demo.detailStatus === "in-progress") return "IN DETAIL";
  if (demo.pdi === "in-progress") {
    return demo.pdiTech && demo.pdiTech !== "—"
      ? `PDI: ${demo.pdiTech.toUpperCase()}`
      : "IN PDI";
  }
  if (demo.pdi === "complete") return "READY FOR DETAIL";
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

function toDateInputValue(date?: Date) {
  if (!date) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toDateTimeLocal(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function emptyDraft(
  detailCatalog: Array<Pick<DisplayWorkCatalogItem, "id" | "name" | "category">> = defaultDetailCatalog,
): DemoDraft {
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
    workItems: detailCatalog.map((item) => ({
      catalogId: item.id,
      name: item.name,
      category: item.category,
      complete: false,
    })),
    subletType: "",
    subletStatus: "required",
    subletScheduledDate: "",
    notes: [],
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
    demoTechEmployeeId: demo.demoTechEmployeeId,
    pdiTechEmployeeId: demo.pdiTechEmployeeId,
    pdiTech: demo.pdiTech,
    pdi: demo.pdi,
    workItems: demo.workItems.map((item) => ({ ...item })),
    subletType: demo.sublet?.type ?? "",
    subletStatus: demo.sublet?.status ?? "required",
    subletScheduledDate: toDateInputValue(demo.sublet?.scheduledAt),
    notes: demo.notes.map((note) => ({ ...note })),
  };
}

function StaffNav({
  section,
  permissions,
  dealershipCode,
}: {
  section: "shop" | "demos" | "notices" | "kpis" | "technicians" | "users";
  dealershipCode: string;
  permissions: StaffPermissions;
}) {
  return (
    <nav className="staff-app__nav" aria-label="Staff workspace">
      {permissions.shop && (
        <a className={section === "shop" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href={`/?view=app&section=shop&dealership=${encodeURIComponent(dealershipCode)}`}>
          Shop Status
        </a>
      )}
      {permissions.manageDemos && (
        <a className={section === "demos" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href={`/?view=app&section=demos&dealership=${encodeURIComponent(dealershipCode)}`}>
          Demo Management
        </a>
      )}
      {permissions.manageNotices && (
        <a className={section === "notices" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href={`/?view=app&section=notices&dealership=${encodeURIComponent(dealershipCode)}`}>
          Notices
        </a>
      )}
      {permissions.manageTechnicians && (
        <a className={section === "technicians" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href={`/?view=app&section=technicians&dealership=${encodeURIComponent(dealershipCode)}`}>Technicians</a>
      )}
      {permissions.manageUsers && (
        <a className={section === "users" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href={`/?view=app&section=users&dealership=${encodeURIComponent(dealershipCode)}`}>Users</a>
      )}
      {permissions.manageKpis && (
        <a className={section === "kpis" ? "staff-app__nav-link staff-app__nav-link--active" : "staff-app__nav-link"} href={`/?view=app&section=kpis&dealership=${encodeURIComponent(dealershipCode)}`}>
          KPIs
        </a>
      )}
    </nav>
  );
}

function WorkChecklist({
  demo,
  onWorkItemChange,
}: {
  demo: StaffDemo;
  onWorkItemChange: (demoId: string, catalogId: string, complete: boolean) => Promise<void>;
}) {
  const detailItems = demo.workItems.filter((item) => item.category === "detail");
  const protectionItems = demo.workItems.filter((item) => item.category === "protection");

  return (
    <div className="shop-work">
      <div className="shop-work__group">
        <div className="shop-work__heading">
          <strong>Detail</strong>
          <span>Always required</span>
        </div>
        <div className="shop-work__items">
          {detailItems.map((item) => (
            <button
              type="button"
              className={item.complete ? "shop-work-item shop-work-item--complete" : "shop-work-item"}
              key={item.catalogId}
              onClick={() => void onWorkItemChange(demo.id, item.catalogId, !item.complete)}
            >
              <i aria-hidden="true">{item.complete ? "✓" : ""}</i>
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="shop-work__group">
        <div className="shop-work__heading">
          <strong>Protection</strong>
          <span>{protectionItems.length ? "Assigned products" : "No package assigned"}</span>
        </div>
        <div className="shop-work__items">
          {protectionItems.length ? protectionItems.map((item) => (
            <button
              type="button"
              className={item.complete ? "shop-work-item shop-work-item--complete" : "shop-work-item"}
              key={item.catalogId}
              onClick={() => void onWorkItemChange(demo.id, item.catalogId, !item.complete)}
            >
              <i aria-hidden="true">{item.complete ? "✓" : ""}</i>
              <span>{item.name}</span>
            </button>
          )) : (
            <div className="shop-work__none">N/A</div>
          )}
        </div>
      </div>
    </div>
  );
}

function ShopPage({
  demos,
  dealershipName,
  onPdiChange,
  onDetailChange,
  onWorkItemChange,
  onSubletChange,
  onAddNote,
  onResolveNote,
}: {
  demos: StaffDemo[];
  dealershipName: string;
  onPdiChange: (demoId: string, status: PdiStatus) => Promise<void>;
  onDetailChange: (demoId: string, status: "in-progress") => Promise<void>;
  onWorkItemChange: (demoId: string, catalogId: string, complete: boolean) => Promise<void>;
  onSubletChange: (demoId: string, subletId: string, status: SubletStatus, scheduledDate?: string) => Promise<void>;
  onAddNote: (demoId: string, kind: NoteKind, body: string) => Promise<void>;
  onResolveNote: (demoId: string, noteId: string) => Promise<void>;
}) {
  const [range, setRange] = useState<"today" | "week" | "all">("all");
  const [noteDemoId, setNoteDemoId] = useState<string | null>(null);
  const [noteKind, setNoteKind] = useState<NoteKind>("note");
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);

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

  async function addNote(event: FormEvent, demoId: string) {
    event.preventDefault();
    const body = noteBody.trim();
    if (!body || savingNote) return;

    setSavingNote(true);
    try {
      await onAddNote(demoId, noteKind, body);
      setNoteBody("");
      setNoteDemoId(null);
      setNoteKind("note");
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <>
      <div className="staff-app__title-row">
        <div>
          <span className="eyebrow">{dealershipName} · Technician</span>
          <h1>Shop Status</h1>
          <p>Update PDI, complete assigned Detail/Protection work, and add Notes or Blockers. Demo information is read-only.</p>
        </div>
        <div className="staff-app__view-links">
          <a href="/?view=board&layout=landscape">Open TV Board</a>
        </div>
      </div>

      <div className="staff-preview-banner staff-preview-banner--live">
        <strong>LIVE WORKFLOW</strong>
        <span>Changes save to Neon and are reflected on the Demo Board automatically.</span>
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
        {visibleDemos.length === 0 && <div className="staff-empty">No demos in this time range.</div>}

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

              <div className="shop-job__pdi">
                <div>
                  <span>PDI / Service Status</span>
                  <small>PDI is the Service status for the Demo.</small>
                </div>
                <button
                  type="button"
                  className={`shop-pdi-button shop-pdi-button--${demo.pdi}`}
                  onClick={() => void onPdiChange(demo.id, cycleStatus(demo.pdi, pdiOptions))}
                >
                  {statusLabel(demo.pdi)}
                </button>
              </div>

              <div className="shop-job__pdi shop-job__detail-claim">
                <div>
                  <span>Detail Status</span>
                  <small>
                    {demo.detailStatus === "not-started"
                      ? "Mark In Detail to claim this unit."
                      : demo.detailStatus === "in-progress"
                        ? "Unit has been claimed by Detail."
                        : "All assigned Detail and Protection work is complete."}
                  </small>
                </div>
                <button
                  type="button"
                  className={`shop-pdi-button shop-pdi-button--${demo.detailStatus}`}
                  disabled={demo.detailStatus !== "not-started"}
                  onClick={() => {
                    if (demo.detailStatus === "not-started") {
                      void onDetailChange(demo.id, "in-progress");
                    }
                  }}
                >
                  {demo.detailStatus === "not-started"
                    ? "Mark In Detail"
                    : demo.detailStatus === "in-progress"
                      ? "In Detail"
                      : "Complete"}
                </button>
              </div>

              <WorkChecklist demo={demo} onWorkItemChange={onWorkItemChange} />

              {demo.sublet && (
                <div className="shop-job__sublet">
                  <div>
                    <strong>Sublet</strong>
                    <span>{demo.sublet.type}</span>
                  </div>
                  <div className="shop-sublet__controls">
                    {demo.sublet.status === "scheduled" && demo.sublet.id && (
                      <input
                        className="shop-sublet__date"
                        type="date"
                        aria-label="Sublet scheduled date"
                        value={toDateInputValue(demo.sublet.scheduledAt)}
                        onChange={(event) => void onSubletChange(
                          demo.id,
                          demo.sublet!.id!,
                          "scheduled",
                          event.target.value,
                        )}
                      />
                    )}
                    <button
                      type="button"
                      className={`shop-sublet shop-sublet--${demo.sublet.status}`}
                      disabled={!demo.sublet.id}
                      onClick={() => {
                        if (!demo.sublet?.id) return;
                        void onSubletChange(
                          demo.id,
                          demo.sublet.id,
                          cycleStatus(demo.sublet.status, subletOptions),
                        );
                      }}
                    >
                      {statusLabel(demo.sublet.status)}
                    </button>
                  </div>
                </div>
              )}

              <div className="shop-job__communication">
                <div>
                  <strong>Job Notes & Blockers</strong>
                  <span>Blockers place the job At Risk on the Demo Board.</span>
                </div>
                <div className="shop-job__actions">
                  <button type="button" onClick={() => {
                    setNoteDemoId(demo.id);
                    setNoteKind("note");
                    setNoteBody("");
                  }}>+ Job Note</button>
                  <button type="button" className="shop-job__blocker-button" onClick={() => {
                    setNoteDemoId(demo.id);
                    setNoteKind("blocker");
                    setNoteBody("");
                  }}>+ Blocker / At Risk</button>
                </div>
              </div>

              {(blockers.length > 0 || notes.length > 0) && (
                <div className="shop-job__notes">
                  {blockers.map((note) => (
                    <div className="shop-note shop-note--blocker" key={note.id}>
                      <strong>BLOCKER / AT RISK</strong>
                      <span>{note.body}</span>
                      <button
                        type="button"
                        className="shop-note__resolve"
                        onClick={() => void onResolveNote(demo.id, note.id)}
                      >
                        Resolve
                      </button>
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

              {noteDemoId === demo.id && (
                <form className="shop-note-composer" onSubmit={(event) => void addNote(event, demo.id)}>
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
                    <button type="submit" className="is-primary" disabled={savingNote}>
                      {savingNote ? "Saving…" : "Add Note"}
                    </button>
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
  dealershipCode,
  workCatalog,
  reloadDemos,
}: {
  demos: StaffDemo[];
  dealershipName: string;
  dealershipCode: string;
  workCatalog: DisplayWorkCatalogItem[];
  reloadDemos: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<DemoDraft | null>(null);
  const [search, setSearch] = useState("");
  const [noteKind, setNoteKind] = useState<NoteKind>("note");
  const [noteBody, setNoteBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffDemo | null>(null);
  const [deletedMessage, setDeletedMessage] = useState<string | null>(null);
  const detailCatalog = workCatalog
    .filter((item) => item.category === "detail" && item.defaultAssigned)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const availableProtectionCatalog = workCatalog
    .filter((item) => item.category === "protection")
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const [technicians, setTechnicians] = useState<StaffTechnician[]>([]);
  const [rosterLoading, setRosterLoading] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    setRosterLoading(true);
    void loadStaffTechnicians(dealershipCode).then((result) => {
      if (mounted) { setTechnicians(result.technicians); setRosterError(null); }
    }).catch((error) => {
      if (mounted) setRosterError(error instanceof Error ? error.message : "Unable to load technician roster");
    }).finally(() => { if (mounted) setRosterLoading(false); });
    return () => { mounted = false; };
  }, [dealershipCode]);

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

  function toggleProtection(catalogId: string) {
    if (!draft) return;
    const existing = draft.workItems.find((item) => item.catalogId === catalogId);
    const catalogItem = availableProtectionCatalog.find((item) => item.id === catalogId);
    if (!catalogItem) return;

    setDraft({
      ...draft,
      workItems: existing
        ? draft.workItems.filter((item) => item.catalogId !== catalogId)
        : [...draft.workItems, {
            catalogId: catalogItem.id,
            name: catalogItem.name,
            category: catalogItem.category,
            complete: false,
          }],
    });
  }

  function addDraftNote(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const body = noteBody.trim();
    if (!body) return;

    setDraft({
      ...draft,
      notes: [...draft.notes, {
        id: `${draft.id ?? "new"}-preview-${Date.now()}`,
        kind: noteKind,
        body,
      }],
    });
    setNoteBody("");
    setNoteKind("note");
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;

    const scheduledAt = new Date(draft.scheduledLocal);
    if (Number.isNaN(scheduledAt.getTime())) {
      setSaveError("Enter a valid Demo date and time.");
      return;
    }

    const existing = draft.id ? demos.find((demo) => demo.id === draft.id) : undefined;
    let vinSuffix: string;
    try { vinSuffix = validateVinSuffix(draft.vinLast6, existing?.vinLast6); }
    catch (error) { setSaveError(error instanceof Error ? error.message : "Enter the last 8 VIN characters."); return; }
    const protectionCatalogIds = draft.workItems
      .filter((item) => item.category === "protection")
      .map((item) => item.catalogId);
    const notesToAdd = draft.notes
      .filter((note) => note.id.includes("-preview-"))
      .map((note) => ({ type: note.kind, body: note.body }));

    const payload = {
      dealershipCode,
      scheduledAt: scheduledAt.toISOString(),
      customer: draft.customer.trim(),
      unit: draft.unit.trim(),
      stockNumber: draft.stockNumber.trim(),
      vinLast6: vinSuffix,
      demoTech: draft.demoTech,
      demoTechEmployeeId: draft.demoTechEmployeeId,
      pdiTechEmployeeId: draft.pdiTechEmployeeId,
      pdiTech: draft.pdiTech,
      pdiStatus: draft.pdi,
      protectionCatalogIds,
      sublet: draft.subletType.trim()
        ? {
            id: existing?.sublet?.id,
            type: draft.subletType.trim(),
            status: draft.subletStatus,
            scheduledDate: draft.subletScheduledDate || undefined,
          }
        : null,
      notesToAdd,
    };

    setSaving(true);
    setSaveError(null);

    try {
      if (draft.id) {
        await updateDemoRecord(draft.id, payload);
      } else {
        await createDemo(payload);
      }

      await reloadDemos();
      setDraft(null);
      setNoteBody("");
      setNoteKind("note");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to save this Demo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="staff-app__title-row">
        <div>
          <span className="eyebrow">{dealershipName} · Admin / Manager</span>
          <h1>Demo Management</h1>
          <p>Admins and Managers control Demo information, scheduling, assignments, work requirements and operational notes.</p>
        </div>
        <button className="staff-primary-button" type="button" onClick={() => setDraft(emptyDraft(detailCatalog))}>+ Add Demo</button>
      </div>

      <div className="staff-preview-banner staff-preview-banner--live">
        <strong>LIVE WORKFLOW</strong>
        <span>Demo changes save directly to Neon and flow to the TV board automatically.</span>
      </div>

      {rosterLoading && <p role="status">Loading technician roster…</p>}
      {rosterError && <p role="alert" className="auth-message auth-message--error">{rosterError}. Reload this page to retry loading assignment choices.</p>}
      {!rosterLoading && !rosterError && !technicians.some((technician) => technician.active) && <p className="auth-message">No active technicians are set up. Ask a manager to add them on the Technicians page.</p>}
      {deletedMessage && <p role="status" className="auth-message">{deletedMessage}</p>}
      {deleteTarget && (
        <DeleteDemoDialog demo={deleteTarget} onClose={() => setDeleteTarget(null)}
          onConfirm={async (reason, reasonDetail) => {
            await archiveDemoRecord(deleteTarget.id, reason, reasonDetail);
            announceDemoArchived(deleteTarget.id);
            if (draft?.id === deleteTarget.id) setDraft(null);
            setDeletedMessage(`Stock #${deleteTarget.stockNumber} removed from the Demo Board.`);
            setDeleteTarget(null);
            // Deletion has succeeded even if the follow-up read is unavailable.
            void reloadDemos().catch(() => {});
          }} />
      )}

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
                  <span>VIN Last 8</span>
                  {draft.id && demos.find((demo) => demo.id === draft.id)?.vinLast6.length === 6 && <small>Existing VIN has 6 characters. Enter the last 8 when available.</small>}
                  <input required maxLength={17} value={draft.vinLast6} placeholder="Full VIN or last 8 characters" onChange={(event) => {
                    const value = event.target.value.trim().toUpperCase();
                    setDraft({ ...draft, vinLast6: /^[A-Z0-9]{17}$/.test(value) ? validateVinSuffix(value) : value });
                  }} onPaste={(event) => {
                    const value = event.clipboardData.getData("text").trim().toUpperCase();
                    if (/^[A-Z0-9]{17}$/.test(value)) {
                      event.preventDefault();
                      setDraft({ ...draft, vinLast6: validateVinSuffix(value) });
                    }
                  }} />
                </label>
                <TechnicianSelect label="Demo Tech" name={draft.demoTech} employeeId={draft.demoTechEmployeeId} technicians={technicians}
                  disabled={rosterLoading || Boolean(rosterError)} onChange={(id, name) => setDraft({ ...draft, demoTech: name, demoTechEmployeeId: id })} />
                <TechnicianSelect label="PDI Tech" name={draft.pdiTech} employeeId={draft.pdiTechEmployeeId} technicians={technicians}
                  disabled={rosterLoading || Boolean(rosterError)} onChange={(id, name) => setDraft({ ...draft, pdiTech: name, pdiTechEmployeeId: id })} />
              </div>

              <div className="admin-editor__section">
                <h3>PDI / Service Status</h3>
                <div className="admin-status-grid admin-status-grid--single">
                  <label>
                    <span>PDI</span>
                    <select value={draft.pdi} onChange={(event) => setDraft({ ...draft, pdi: event.target.value as PdiStatus })}>
                      {pdiOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              <div className="admin-editor__section">
                <h3>Detail Requirements</h3>
                <p className="admin-editor__help">Interior and Exterior Clean are always assigned to every Demo.</p>
                <div className="admin-assignment-list admin-assignment-list--fixed">
                  {detailCatalog.map((item) => (
                    <div className="admin-assignment" key={item.id}>
                      <i>✓</i>
                      <span>{item.name}</span>
                      <small>Always assigned</small>
                    </div>
                  ))}
                </div>
              </div>

              <div className="admin-editor__section">
                <h3>Protection Packages</h3>
                <p className="admin-editor__help">Select every product assigned to this Demo. The list will come from an administrable database catalog.</p>
                <div className="admin-protection-grid">
                  {availableProtectionCatalog.map((item) => {
                    const selected = draft.workItems.some((work) => work.catalogId === item.id);
                    return (
                      <label className={selected ? "admin-protection-option admin-protection-option--selected" : "admin-protection-option"} key={item.id}>
                        <input type="checkbox" checked={selected} onChange={() => toggleProtection(item.id)} />
                        <span>{item.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="admin-editor__section">
                <h3>Sublet</h3>
                <div className="admin-form-grid">
                  <label className="admin-field admin-field--wide">
                    <span>Sublet Type</span>
                    <input value={draft.subletType} onChange={(event) => setDraft({ ...draft, subletType: event.target.value })} placeholder="Leave blank if no sublet" />
                  </label>
                  <label className="admin-field">
                    <span>Status</span>
                    <select
                      value={draft.subletStatus}
                      onChange={(event) => {
                        const status = event.target.value as SubletStatus;
                        setDraft({
                          ...draft,
                          subletStatus: status,
                          subletScheduledDate: status === "required" ? "" : draft.subletScheduledDate,
                        });
                      }}
                      disabled={!draft.subletType.trim()}
                    >
                      {subletOptions.map((value) => <option value={value} key={value}>{statusLabel(value)}</option>)}
                    </select>
                  </label>
                  <label className="admin-field">
                    <span>Scheduled Date</span>
                    <input
                      type="date"
                      value={draft.subletScheduledDate}
                      onChange={(event) => setDraft({ ...draft, subletScheduledDate: event.target.value })}
                      disabled={!draft.subletType.trim() || draft.subletStatus === "required"}
                    />
                  </label>
                </div>
              </div>

              <div className="admin-editor__section">
                <h3>Job Notes & Blockers</h3>
                <div className="admin-note-list">
                  {draft.notes.map((note) => (
                    <div className={note.kind === "blocker" ? "admin-note admin-note--blocker" : "admin-note"} key={note.id}>
                      <strong>{note.kind === "blocker" ? "BLOCKER / AT RISK" : "JOB NOTE"}</strong>
                      <span>{note.body}</span>
                    </div>
                  ))}
                </div>
                <div className="admin-note-composer">
                  <div className="shop-note-composer__kind">
                    <button type="button" className={noteKind === "note" ? "is-active" : ""} onClick={() => setNoteKind("note")}>Job Note</button>
                    <button type="button" className={noteKind === "blocker" ? "is-active is-blocker" : ""} onClick={() => setNoteKind("blocker")}>Blocker / At Risk</button>
                  </div>
                  <textarea
                    value={noteBody}
                    onChange={(event) => setNoteBody(event.target.value)}
                    placeholder={noteKind === "blocker"
                      ? "Example: Waiting parts — thermostat ETA 1:00 PM"
                      : "Add an operational note"}
                  />
                  <button type="button" onClick={(event) => addDraftNote(event as unknown as FormEvent)}>Add Note to Preview</button>
                </div>
              </div>

              {saveError && <div className="auth-message auth-message--error admin-save-error">{saveError}</div>}
              {draft.id && <div className="admin-editor__danger">
                <button type="button" className="staff-danger-button" disabled={saving}
                  onClick={() => {
                    const demo = demos.find((item) => item.id === draft.id);
                    if (demo) setDeleteTarget(demo);
                  }}>Delete Demo</button>
              </div>}
              <footer className="admin-editor__footer">
                <button type="button" onClick={() => setDraft(null)}>Cancel</button>
                <button type="submit" className="staff-primary-button" disabled={saving}>
                  {saving ? "Saving…" : "Save Changes"}
                </button>
              </footer>
            </form>
          )}
        </aside>
      </section>
    </>
  );
}

export function StaffPage({
  identity,
  onSignOut,
}: {
  identity: StaffIdentity;
  onSignOut: () => void;
}) {
  const sectionParam = new URLSearchParams(window.location.search).get("section");
  const requestedCode = new URLSearchParams(window.location.search).get("dealership");
  const access = resolveStaffDealership(identity.dealerships, requestedCode);
  const dealershipCode = access?.code ?? requestedCode?.toUpperCase() ?? "";
  const permissions = access?.permissions ?? {
    shop: false,
    updatePdi: false,
    updateDetail: false,
    updateWorkItems: false,
    updateSublets: false,
    addNotesAndBlockers: false,
    manageDemos: false,
    manageAssignments: false,
    manageSublets: false,
    manageNotices: false,
    manageKpis: false,
    manageUsers: false,
    manageTechnicians: false,
    manageCorporateNotices: false,
    multiDealership: false,
  };
  const requestedSection: "shop" | "demos" | "notices" | "kpis" | "technicians" | "users" =
    sectionParam === "shop"
      ? "shop"
      : sectionParam === "notices"
        ? "notices"
        : sectionParam === "users"
          ? "users"
          : sectionParam === "technicians"
            ? "technicians"
            : sectionParam === "kpis"
              ? "kpis"
              : "demos";
  const section: "shop" | "demos" | "notices" | "kpis" | "technicians" | "users" =
    requestedSection === "users" && !permissions.manageUsers
      ? (permissions.manageDemos ? "demos" : "shop")
      : requestedSection === "technicians" && !permissions.manageTechnicians
      ? (permissions.manageDemos ? "demos" : "shop")
      : requestedSection === "kpis" && !permissions.manageKpis
      ? (permissions.manageDemos ? "demos" : "shop")
      : requestedSection === "notices" && !permissions.manageNotices
        ? (permissions.manageDemos ? "demos" : "shop")
        : requestedSection === "demos" && !permissions.manageDemos
          ? "shop"
          : requestedSection;
  const [demos, setDemos] = useState<StaffDemo[]>([]);
  const [dealershipName, setDealershipName] = useState(access?.name ?? "Dealership unavailable");
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"live" | "error">("live");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workCatalog, setWorkCatalog] = useState<DisplayWorkCatalogItem[]>([
    ...defaultDetailCatalog.map((item) => ({ ...item, isSystem: item.defaultAssigned })),
    ...protectionCatalog.map((item) => ({ ...item, isSystem: false })),
  ]);

  async function reloadDemos() {
    if (!access) throw new Error("You do not have access to this dealership");
    try {
      const data = await loadDisplayBootstrap(dealershipCode, true);
      setDemos(excludeArchivedDemos(data.demos).map(toStaffDemo));
      setDealershipName(data.dealership.name);
      if (data.workCatalog.length > 0) setWorkCatalog(data.workCatalog);
      setSource("live");
      setLoadError(null);
    } catch (error) {
      console.error("Unable to load live staff data.", error);
      setSource("error");
      setLoadError(error instanceof Error ? error.message : "Unable to load live Demo data.");
      throw error;
    }
  }

  useEffect(() => {
    let mounted = true;

    if (!access) { setLoading(false); return; }
    loadDisplayBootstrap(dealershipCode, true)
      .then((data) => {
        if (!mounted) return;
        setDemos(excludeArchivedDemos(data.demos).map(toStaffDemo));
        setDealershipName(data.dealership.name);
        if (data.workCatalog.length > 0) setWorkCatalog(data.workCatalog);
        setSource("live");
        setLoadError(null);
      })
      .catch((error) => {
        console.error("Unable to load live staff data.", error);
        if (!mounted) return;
        setSource("error");
        setLoadError(error instanceof Error ? error.message : "Unable to load live Demo data.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => subscribeDemoArchived((id) => {
    setDemos((current) => current.filter((demo) => demo.id !== id));
  }), []);

  function updateDemoLocal(id: string, updater: (demo: StaffDemo) => StaffDemo) {
    setDemos((current) => current.map((demo) => demo.id === id ? updater(demo) : demo));
  }

  async function recoverFromWriteError(error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to save the change.";
    try {
      await reloadDemos();
    } catch {
      // Keep the original write error as the message shown to the user.
    }
    window.alert(message);
  }

  async function persistPdi(demoId: string, status: PdiStatus) {
    updateDemoLocal(demoId, (demo) => ({ ...demo, pdi: status }));
    try {
      await updatePdiStatus(demoId, status);
    } catch (error) {
      await recoverFromWriteError(error);
    }
  }

  async function persistDetail(demoId: string, status: "in-progress") {
    updateDemoLocal(demoId, (demo) => ({ ...demo, detailStatus: status, detailClaimedAt: new Date() }));
    try {
      await updateDetailStatus(demoId, status);
    } catch (error) {
      await recoverFromWriteError(error);
    }
  }

  async function persistWorkItem(demoId: string, catalogId: string, complete: boolean) {
    updateDemoLocal(demoId, (demo) => {
      const workItems = demo.workItems.map((item) =>
        item.catalogId === catalogId ? { ...item, complete } : item
      );
      const detailerWork = workItems.filter((item) =>
        item.category === "detail" || item.category === "protection"
      );
      const resetClaim = !complete && Boolean(demo.workItems.find((item) => item.catalogId === catalogId)?.complete)
        && !detailerWork.some((item) => item.complete);
      const progress = detailProgress({
        assignedCount: detailerWork.length,
        completedCount: detailerWork.filter((item) => item.complete).length,
        claimedAt: demo.detailClaimedAt,
        resetClaim,
      });
      return {
        ...demo,
        workItems,
        detailStatus: progress.status,
        detailClaimedAt: progress.claimed ? demo.detailClaimedAt : undefined,
      };
    });

    try {
      await updateWorkItemStatus(demoId, catalogId, complete ? "complete" : "not-started");
    } catch (error) {
      await recoverFromWriteError(error);
    }
  }

  async function persistSublet(
    demoId: string,
    subletId: string,
    status: SubletStatus,
    scheduledDate?: string,
  ) {
    updateDemoLocal(demoId, (demo) => ({
      ...demo,
      sublet: demo.sublet
        ? {
            ...demo.sublet,
            status,
            scheduledAt: scheduledDate
              ? new Date(`${scheduledDate}T12:00:00`)
              : status === "required"
                ? undefined
                : demo.sublet.scheduledAt,
          }
        : undefined,
    }));

    try {
      await updateSubletStatus(demoId, subletId, status, scheduledDate);
    } catch (error) {
      await recoverFromWriteError(error);
    }
  }

  async function persistNote(demoId: string, kind: NoteKind, body: string) {
    try {
      const result = await addDemoNote(demoId, kind, body);
      updateDemoLocal(demoId, (demo) => ({
        ...demo,
        blocker: kind === "blocker" ? body : demo.blocker,
        notes: [...demo.notes, {
          id: result.note.id,
          kind: result.note.type,
          body: result.note.body,
        }],
      }));
    } catch (error) {
      await recoverFromWriteError(error);
      throw error;
    }
  }

  async function persistResolveNote(demoId: string, noteId: string) {
    const target = demos.find((demo) => demo.id === demoId)?.notes.find((note) => note.id === noteId);
    updateDemoLocal(demoId, (demo) => {
      const remaining = demo.notes.filter((note) => note.id !== noteId);
      const activeBlocker = [...remaining].reverse().find((note) => note.kind === "blocker");
      return {
        ...demo,
        notes: remaining,
        blocker: activeBlocker?.body,
      };
    });

    try {
      await resolveDemoNote(demoId, noteId);
    } catch (error) {
      await recoverFromWriteError(error);
      if (target) throw error;
    }
  }

  return (
    <main className="staff-app">
      <header className="staff-app__topbar">
        <a className="staff-app__brand" href={`/?view=app&section=demos&dealership=${encodeURIComponent(dealershipCode)}`}>
          <img src="/arrkann-logo.jpg" alt="ArrKann RV" />
          <span>
            <strong>Demo Tracking</strong>
            <small>{dealershipName}</small>
          </span>
        </a>
        {identity.dealerships.length > 1 && <label className="staff-store-selector">Dealership
          <select aria-label="Active dealership" value={access?.code ?? ""} onChange={(event) => {
            const url = new URL(window.location.href);
            url.searchParams.set("dealership", event.target.value);
            window.location.assign(url.toString());
          }}>
            {!access && <option value="">Select a dealership</option>}
            {identity.dealerships.map((store) => <option key={store.id} value={store.code}>{store.name}</option>)}
          </select>
        </label>}
        <StaffNav section={section} permissions={permissions} dealershipCode={access?.code ?? dealershipCode} />
        <div className="staff-app__identity">
          <span className={source === "live" ? "staff-data-source staff-data-source--live" : "staff-data-source"}>
            {source === "live" ? "● LIVE DATA" : "● DATA ERROR"}
          </span>
          <span className="staff-user-name">{identity.displayName}</span>
          <strong>{access?.role ?? identity.globalRole}</strong>
          <button type="button" className="staff-signout" onClick={onSignOut}>Sign Out</button>
        </div>
      </header>

      <div className="staff-app__content">
        {!access ? (
          <div className="staff-empty" role="alert"><strong>You do not have access to this dealership.</strong><p>Open a dealership assigned to your account.</p></div>
        ) : section === "users" ? (
          <UsersPage key={dealershipCode} dealershipCode={dealershipCode} dealershipName={dealershipName} currentUserId={identity.id}
            loadUsers={loadStoreUsers} saveUser={saveStoreUserAccess} />
        ) : section === "technicians" ? (
          <TechniciansPage key={access?.code ?? dealershipCode} dealershipCode={access?.code ?? dealershipCode} dealershipName={dealershipName}
            loadTechnicians={loadStaffTechnicians} saveTechnician={saveStaffTechnician} />
        ) : loading ? (
          <div className="staff-loading">Loading {dealershipName} Demo data…</div>
        ) : loadError && demos.length === 0 ? (
          <div className="staff-empty">
            <strong>Live Demo data is unavailable.</strong>
            <div>{loadError}</div>
            <button type="button" className="staff-primary-button" onClick={() => {
              setLoading(true);
              void reloadDemos().finally(() => setLoading(false));
            }}>Retry</button>
          </div>
        ) : section === "shop" ? (
          <ShopPage
            demos={demos}
            dealershipName={dealershipName}
            onPdiChange={persistPdi}
            onDetailChange={persistDetail}
            onWorkItemChange={persistWorkItem}
            onSubletChange={persistSublet}
            onAddNote={persistNote}
            onResolveNote={persistResolveNote}
          />
        ) : section === "notices" ? (
          <NoticesPage
            dealershipName={dealershipName}
            dealershipCode={access?.code ?? dealershipCode}
            canManageCorporateNotices={permissions.manageCorporateNotices}
          />
        ) : section === "kpis" ? (
          <KpisPage
            dealershipName={dealershipName}
            dealershipCode={access?.code ?? dealershipCode}
          />
        ) : (
          <DemoManagementPage
            demos={demos}
            dealershipName={dealershipName}
            dealershipCode={access?.code ?? dealershipCode}
            workCatalog={workCatalog}
            reloadDemos={reloadDemos}
          />
        )}
      </div>
    </main>
  );
}
