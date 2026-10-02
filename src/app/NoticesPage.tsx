import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  archiveNotice,
  createNotice,
  loadStaffNotices,
  updateNotice,
  type SaveNoticePayload,
  type StaffNotice,
  type StaffNoticeDealership,
  type StaffNoticeScope,
} from "../api/staffApi";

interface NoticeDraft {
  id?: string;
  audienceScope: StaffNoticeScope;
  targetDealershipCodes: string[];
  startDate: string;
  endDate: string;
  label: string;
  title: string;
  bodyText: string;
  displaySeconds: number;
  isActive: boolean;
  canEdit: boolean;
}

function localDateValue(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function newNoticeDraft(): NoticeDraft {
  const today = localDateValue();
  return {
    audienceScope: "dealership",
    targetDealershipCodes: [],
    startDate: today,
    endDate: today,
    label: "",
    title: "",
    bodyText: "",
    displaySeconds: 12,
    isActive: true,
    canEdit: true,
  };
}

function draftFromNotice(notice: StaffNotice): NoticeDraft {
  return {
    id: notice.id,
    audienceScope: notice.audienceScope,
    targetDealershipCodes: [...notice.targetDealershipCodes],
    startDate: notice.startDate,
    endDate: notice.endDate,
    label: notice.label,
    title: notice.title,
    bodyText: notice.bodyText,
    displaySeconds: notice.displaySeconds,
    isActive: notice.isActive,
    canEdit: notice.canEdit,
  };
}

function noticeStatus(notice: StaffNotice) {
  const today = localDateValue();
  if (!notice.isActive) return { label: "INACTIVE", tone: "inactive" };
  if (notice.endDate < today) return { label: "EXPIRED", tone: "expired" };
  if (notice.startDate > today) return { label: "SCHEDULED", tone: "scheduled" };
  return { label: "LIVE", tone: "live" };
}

function audienceLabel(notice: StaffNotice, dealershipName: string) {
  if (notice.audienceScope === "corporate") return "All Dealerships";
  if (notice.audienceScope === "selected") {
    return notice.targetDealershipCodes.length
      ? notice.targetDealershipCodes.join(", ")
      : "Selected Dealerships";
  }
  return dealershipName;
}

export function NoticesPage({
  dealershipName,
  dealershipCode,
  canManageCorporateNotices,
}: {
  dealershipName: string;
  dealershipCode: string;
  canManageCorporateNotices: boolean;
}) {
  const [notices, setNotices] = useState<StaffNotice[]>([]);
  const [dealerships, setDealerships] = useState<StaffNoticeDealership[]>([]);
  const [draft, setDraft] = useState<NoticeDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const data = await loadStaffNotices(dealershipCode);
    setNotices(data.notices);
    setDealerships(data.dealerships);
    setError(null);
  }

  useEffect(() => {
    let mounted = true;

    loadStaffNotices(dealershipCode)
      .then((data) => {
        if (!mounted) return;
        setNotices(data.notices);
        setDealerships(data.dealerships);
        setError(null);
      })
      .catch((reason) => {
        if (!mounted) return;
        setError(reason instanceof Error ? reason.message : "Unable to load Notices.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [dealershipCode]);

  const orderedNotices = useMemo(
    () => [...notices].sort((a, b) => {
      const aStatus = noticeStatus(a).tone;
      const bStatus = noticeStatus(b).tone;
      const order: Record<string, number> = { live: 0, scheduled: 1, inactive: 2, expired: 3 };
      const toneDelta = order[aStatus] - order[bStatus];
      if (toneDelta !== 0) return toneDelta;
      return b.startDate.localeCompare(a.startDate);
    }),
    [notices],
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving || !draft.canEdit) return;

    const payload: SaveNoticePayload = {
      dealershipCode,
      audienceScope: canManageCorporateNotices ? draft.audienceScope : "dealership",
      targetDealershipCodes: draft.targetDealershipCodes,
      startDate: draft.startDate,
      endDate: draft.endDate,
      label: draft.label,
      title: draft.title,
      bodyText: draft.bodyText,
      displaySeconds: draft.displaySeconds,
      isActive: draft.isActive,
    };

    setSaving(true);
    setError(null);

    try {
      if (draft.id) {
        await updateNotice(draft.id, payload);
      } else {
        await createNotice(payload);
      }
      await reload();
      setDraft(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save Notice.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveCurrent() {
    if (!draft?.id || !draft.canEdit || saving) return;
    if (!window.confirm("Archive this Notice? It will stop appearing on the Demo Board.")) return;

    setSaving(true);
    setError(null);
    try {
      await archiveNotice(draft.id);
      await reload();
      setDraft(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to archive Notice.");
    } finally {
      setSaving(false);
    }
  }

  function toggleTarget(code: string) {
    if (!draft) return;
    const selected = draft.targetDealershipCodes.includes(code);
    setDraft({
      ...draft,
      targetDealershipCodes: selected
        ? draft.targetDealershipCodes.filter((item) => item !== code)
        : [...draft.targetDealershipCodes, code],
    });
  }

  return (
    <>
      <div className="staff-app__title-row">
        <div>
          <span className="eyebrow">{dealershipName} · Admin / Manager</span>
          <h1>Notices</h1>
          <p>Create announcements that automatically join the Demo Board rotation during their scheduled dates.</p>
        </div>
        <button
          type="button"
          className="staff-primary-button"
          onClick={() => setDraft(newNoticeDraft())}
        >
          + Add Notice
        </button>
      </div>

      <div className="staff-preview-banner staff-preview-banner--live">
        <strong>LIVE WORKFLOW</strong>
        <span>Active Notices are stored in Neon and picked up by the TV board within about 15 seconds.</span>
      </div>

      {error && <div className="auth-message auth-message--error notice-page__error">{error}</div>}

      <section className="notice-admin-layout">
        <div className="notice-admin-list">
          <header>
            <div>
              <h2>Board Notices</h2>
              <span>{orderedNotices.length} notice{orderedNotices.length === 1 ? "" : "s"}</span>
            </div>
          </header>

          {loading ? (
            <div className="staff-loading">Loading Notices…</div>
          ) : orderedNotices.length === 0 ? (
            <div className="staff-empty">No Notices have been created yet.</div>
          ) : (
            <div className="notice-admin-cards">
              {orderedNotices.map((notice) => {
                const status = noticeStatus(notice);
                return (
                  <button
                    type="button"
                    className={[
                      "notice-admin-card",
                      draft?.id === notice.id ? "notice-admin-card--selected" : "",
                    ].filter(Boolean).join(" ")}
                    key={notice.id}
                    onClick={() => setDraft(draftFromNotice(notice))}
                  >
                    <div className="notice-admin-card__top">
                      <span className={`notice-admin-status notice-admin-status--${status.tone}`}>
                        {status.label}
                      </span>
                      <small>{notice.startDate} → {notice.endDate}</small>
                    </div>
                    {notice.label && <em>{notice.label}</em>}
                    <strong>{notice.title}</strong>
                    <p>{notice.bodyText}</p>
                    <footer>
                      <span>{audienceLabel(notice, dealershipName)}</span>
                      {!notice.canEdit && <span>Read only</span>}
                    </footer>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className={draft ? "notice-editor notice-editor--open" : "notice-editor"}>
          {!draft ? (
            <div className="admin-editor__empty">
              <strong>Select a Notice to edit</strong>
              <span>or use + Add Notice to create one.</span>
            </div>
          ) : (
            <form onSubmit={save}>
              <header className="admin-editor__header">
                <div>
                  <span className="eyebrow">{draft.id ? "Edit Notice" : "New Notice"}</span>
                  <h2>{draft.title || "New Notice"}</h2>
                </div>
                <button type="button" onClick={() => setDraft(null)}>×</button>
              </header>

              {!draft.canEdit && (
                <div className="notice-readonly">
                  This Notice applies to {dealershipName}, but only Corporate can edit it.
                </div>
              )}

              <div className="notice-editor__fields">
                {canManageCorporateNotices ? (
                  <label className="admin-field admin-field--wide">
                    <span>Audience</span>
                    <select
                      value={draft.audienceScope}
                      disabled={!draft.canEdit}
                      onChange={(event) => setDraft({
                        ...draft,
                        audienceScope: event.target.value as StaffNoticeScope,
                        targetDealershipCodes: [],
                      })}
                    >
                      <option value="dealership">{dealershipName}</option>
                      <option value="selected">Selected Dealerships</option>
                      <option value="corporate">All Dealerships</option>
                    </select>
                  </label>
                ) : (
                  <div className="notice-audience-lock">
                    <span>Audience</span>
                    <strong>{dealershipName}</strong>
                  </div>
                )}

                {canManageCorporateNotices && draft.audienceScope === "selected" && (
                  <fieldset className="notice-targets">
                    <legend>Dealerships</legend>
                    {dealerships.map((dealership) => (
                      <label key={dealership.code}>
                        <input
                          type="checkbox"
                          checked={draft.targetDealershipCodes.includes(dealership.code)}
                          disabled={!draft.canEdit}
                          onChange={() => toggleTarget(dealership.code)}
                        />
                        <span>{dealership.name}</span>
                      </label>
                    ))}
                  </fieldset>
                )}

                <div className="admin-form-grid">
                  <label className="admin-field">
                    <span>Category / Label</span>
                    <input
                      value={draft.label}
                      disabled={!draft.canEdit}
                      onChange={(event) => setDraft({ ...draft, label: event.target.value })}
                      placeholder="Celebration, Reminder, Customer Review…"
                    />
                  </label>
                  <label className="admin-field">
                    <span>Display Time</span>
                    <select
                      value={draft.displaySeconds}
                      disabled={!draft.canEdit}
                      onChange={(event) => setDraft({ ...draft, displaySeconds: Number(event.target.value) })}
                    >
                      {[8, 10, 12, 15, 20, 30].map((seconds) => (
                        <option value={seconds} key={seconds}>{seconds} seconds</option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-field">
                    <span>Start Date</span>
                    <input
                      type="date"
                      value={draft.startDate}
                      disabled={!draft.canEdit}
                      onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
                      required
                    />
                  </label>
                  <label className="admin-field">
                    <span>End Date</span>
                    <input
                      type="date"
                      value={draft.endDate}
                      disabled={!draft.canEdit}
                      onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
                      required
                    />
                  </label>
                </div>

                <label className="admin-field admin-field--wide">
                  <span>Headline</span>
                  <input
                    value={draft.title}
                    disabled={!draft.canEdit}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                    placeholder="Great Review!"
                    required
                  />
                </label>

                <label className="admin-field admin-field--wide">
                  <span>Message</span>
                  <textarea
                    className="notice-message-input"
                    value={draft.bodyText}
                    disabled={!draft.canEdit}
                    onChange={(event) => setDraft({ ...draft, bodyText: event.target.value })}
                    placeholder="Enter the message that should appear on the TV board."
                    required
                  />
                </label>

                <label className="notice-active-toggle">
                  <input
                    type="checkbox"
                    checked={draft.isActive}
                    disabled={!draft.canEdit}
                    onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })}
                  />
                  <span>
                    <strong>Active</strong>
                    <small>Show this Notice during its scheduled dates.</small>
                  </span>
                </label>
              </div>

              <div className="notice-preview">
                <span className="eyebrow">{draft.label || "NOTICE"}</span>
                <h3>{draft.title || "Notice headline"}</h3>
                <p>{draft.bodyText || "Your Notice message will appear here."}</p>
                <small>{draft.startDate} → {draft.endDate} · {draft.displaySeconds} sec</small>
              </div>

              {draft.canEdit && (
                <footer className="admin-editor__footer">
                  {draft.id ? (
                    <button type="button" className="notice-archive-button" onClick={() => void archiveCurrent()} disabled={saving}>
                      Archive
                    </button>
                  ) : <span />}
                  <button type="button" onClick={() => setDraft(null)}>Cancel</button>
                  <button type="submit" className="staff-primary-button" disabled={saving}>
                    {saving ? "Saving…" : draft.id ? "Save Changes" : "Create Notice"}
                  </button>
                </footer>
              )}
            </form>
          )}
        </aside>
      </section>
    </>
  );
}
