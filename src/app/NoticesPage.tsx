import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  archiveNotice,
  createNotice,
  loadStaffNotices,
  removeNoticeImage,
  updateNotice,
  uploadNoticeImage,
  type SaveNoticePayload,
  type StaffNotice,
  type StaffNoticeDealership,
  type StaffNoticeScope,
} from "../api/staffApi";

type NoticeImageLayout = "text" | "image-text" | "image-only";
type NoticeImageFit = "contain" | "cover";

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
  imageLayout: NoticeImageLayout;
  imageFit: NoticeImageFit;
  imageUrl?: string;
  hasImage: boolean;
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
    imageLayout: "text",
    imageFit: "contain",
    hasImage: false,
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
    imageLayout: notice.imageLayout,
    imageFit: notice.imageFit,
    imageUrl: notice.imageUrl,
    hasImage: notice.hasImage,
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
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function clearPendingImage() {
    if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
    setPendingImage(null);
    setPendingImageUrl(null);
  }

  function openDraft(next: NoticeDraft) {
    clearPendingImage();
    setRemoveExistingImage(false);
    setError(null);
    setDraft(next);
  }

  function closeDraft() {
    clearPendingImage();
    setRemoveExistingImage(false);
    setDraft(null);
  }

  useEffect(() => () => {
    if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
  }, [pendingImageUrl]);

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

  const previewImageUrl = pendingImageUrl
    ?? (!removeExistingImage ? draft?.imageUrl : undefined);
  const effectiveHasImage = Boolean(pendingImage || (draft?.hasImage && !removeExistingImage));

  function chooseImage(file?: File) {
    if (!file || !draft) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Use a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("The image must be 5 MB or smaller.");
      return;
    }

    clearPendingImage();
    setPendingImage(file);
    setPendingImageUrl(URL.createObjectURL(file));
    setRemoveExistingImage(false);
    setError(null);
    if (draft.imageLayout === "text") {
      setDraft({ ...draft, imageLayout: "image-text" });
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving || !draft.canEdit) return;

    if (draft.imageLayout !== "text" && !effectiveHasImage) {
      setError("Choose an image, or change the display style to Text only.");
      return;
    }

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
      imageLayout: draft.imageLayout,
      imageFit: draft.imageFit,
    };

    setSaving(true);
    setError(null);

    try {
      let noticeId = draft.id;
      const isNew = !noticeId;

      if (noticeId) {
        await updateNotice(noticeId, payload);
      } else {
        const createPayload = pendingImage && payload.isActive
          ? { ...payload, isActive: false }
          : payload;
        const created = await createNotice(createPayload);
        noticeId = created.id;
      }

      if (!noticeId) throw new Error("Notice could not be created.");

      if (removeExistingImage && draft.hasImage) {
        await removeNoticeImage(noticeId);
      }

      if (pendingImage) {
        await uploadNoticeImage(noticeId, pendingImage);
      }

      if (isNew && pendingImage && payload.isActive) {
        await updateNotice(noticeId, payload);
      }

      await reload();
      closeDraft();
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
      closeDraft();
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
          onClick={() => openDraft(newNoticeDraft())}
        >
          + Add Notice
        </button>
      </div>

      <div className="staff-preview-banner staff-preview-banner--live">
        <strong>LIVE WORKFLOW</strong>
        <span>The TV board refreshes every 20 seconds, Monday–Saturday from 6 a.m. to 8 p.m. Calgary time.</span>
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
                    onClick={() => openDraft(draftFromNotice(notice))}
                  >
                    <div className="notice-admin-card__top">
                      <span className={`notice-admin-status notice-admin-status--${status.tone}`}>
                        {status.label}
                      </span>
                      <small>{notice.startDate} → {notice.endDate}</small>
                    </div>
                    <div className="notice-admin-card__body">
                      {notice.imageUrl && (
                        <img src={notice.imageUrl} alt="" className="notice-admin-card__thumb" />
                      )}
                      <div>
                        {notice.label && <em>{notice.label}</em>}
                        <strong>{notice.title}</strong>
                        <p>{notice.bodyText || (notice.hasImage ? "Image Notice" : "")}</p>
                      </div>
                    </div>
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
                <button type="button" onClick={closeDraft}>×</button>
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
                    placeholder={draft.imageLayout === "image-only"
                      ? "Optional for Image only Notices"
                      : "Enter the message that should appear on the TV board."}
                    required={draft.imageLayout !== "image-only"}
                  />
                </label>

                <section className="notice-image-editor">
                  <div className="notice-image-editor__heading">
                    <div>
                      <strong>Image</strong>
                      <span>Optional · JPG, PNG or WebP · maximum 5 MB</span>
                    </div>
                    {draft.canEdit && (
                      <label className="notice-image-upload-button">
                        {effectiveHasImage ? "Replace Image" : "Choose Image"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(event) => chooseImage(event.target.files?.[0])}
                        />
                      </label>
                    )}
                  </div>

                  {previewImageUrl ? (
                    <div className="notice-image-editor__preview">
                      <img src={previewImageUrl} alt="Notice preview" />
                      {draft.canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            clearPendingImage();
                            setRemoveExistingImage(true);
                            setDraft({ ...draft, imageLayout: "text" });
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="notice-image-editor__empty">No image selected</div>
                  )}

                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Display Style</span>
                      <select
                        value={draft.imageLayout}
                        disabled={!draft.canEdit}
                        onChange={(event) => setDraft({
                          ...draft,
                          imageLayout: event.target.value as NoticeImageLayout,
                        })}
                      >
                        <option value="text">Text only</option>
                        <option value="image-text">Image + Text</option>
                        <option value="image-only">Image only</option>
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Image Fit</span>
                      <select
                        value={draft.imageFit}
                        disabled={!draft.canEdit || draft.imageLayout === "text"}
                        onChange={(event) => setDraft({
                          ...draft,
                          imageFit: event.target.value as NoticeImageFit,
                        })}
                      >
                        <option value="contain">Fit entire image</option>
                        <option value="cover">Fill image area</option>
                      </select>
                    </label>
                  </div>
                </section>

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

              <div className={`notice-preview notice-preview--${draft.imageLayout}`}>
                {previewImageUrl && draft.imageLayout !== "text" && (
                  <div className="notice-preview__image">
                    <img
                      src={previewImageUrl}
                      alt=""
                      style={{ objectFit: draft.imageFit }}
                    />
                  </div>
                )}
                {draft.imageLayout !== "image-only" && (
                  <div className="notice-preview__copy">
                    <span className="eyebrow">{draft.label || "NOTICE"}</span>
                    <h3>{draft.title || "Notice headline"}</h3>
                    <p>{draft.bodyText || "Your Notice message will appear here."}</p>
                  </div>
                )}
                {draft.imageLayout === "image-only" && !previewImageUrl && (
                  <div className="notice-preview__copy">
                    <h3>Choose an image</h3>
                  </div>
                )}
                <small>{draft.startDate} → {draft.endDate} · {draft.displaySeconds} sec</small>
              </div>

              {draft.canEdit && (
                <footer className="admin-editor__footer">
                  {draft.id ? (
                    <button type="button" className="notice-archive-button" onClick={() => void archiveCurrent()} disabled={saving}>
                      Archive
                    </button>
                  ) : <span />}
                  <button type="button" onClick={closeDraft}>Cancel</button>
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
