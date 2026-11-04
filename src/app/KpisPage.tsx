import { displayPageHref } from "../../shared/dealershipContext.js";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createKpiPeriod,
  loadStaffKpis,
  updateKpiPeriod,
  type SaveKpiPayload,
  type StaffKpiPeriod,
  type StaffKpiStatus,
} from "../api/staffApi";

interface KpiDraft {
  id?: string;
  periodStart: string;
  periodEnd: string;
  serviceGpActual: string;
  serviceGpBudget: string;
  partsGpActual: string;
  partsGpBudget: string;
  totalWorkdays: string;
  workdaysRemaining: string;
  scheduledTechs: string;
  averageBillingRate: string;
  shopEfficiencyPercent: string;
  status: StaffKpiStatus;
  notes: string;
}

function localDateValue(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function firstOfMonth(date = new Date()) {
  return localDateValue(new Date(date.getFullYear(), date.getMonth(), 1));
}

function newKpiDraft(): KpiDraft {
  return {
    periodStart: firstOfMonth(),
    periodEnd: localDateValue(),
    serviceGpActual: "",
    serviceGpBudget: "",
    partsGpActual: "",
    partsGpBudget: "",
    totalWorkdays: "",
    workdaysRemaining: "",
    scheduledTechs: "",
    averageBillingRate: "",
    shopEfficiencyPercent: "",
    status: "draft",
    notes: "",
  };
}

function draftFromPeriod(period: StaffKpiPeriod): KpiDraft {
  return {
    id: period.id,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    serviceGpActual: String(period.serviceGpActual),
    serviceGpBudget: String(period.serviceGpBudget),
    partsGpActual: String(period.partsGpActual),
    partsGpBudget: String(period.partsGpBudget),
    totalWorkdays: period.totalWorkdays == null ? "" : String(period.totalWorkdays),
    workdaysRemaining: period.workdaysRemaining == null ? "" : String(period.workdaysRemaining),
    scheduledTechs: period.scheduledTechs == null ? "" : String(period.scheduledTechs),
    averageBillingRate: period.averageBillingRate == null ? "" : String(period.averageBillingRate),
    shopEfficiencyPercent: period.shopEfficiencyPercent == null ? "" : String(period.shopEfficiencyPercent),
    status: period.status,
    notes: period.notes,
  };
}

function numberOrNull(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function requiredNumber(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number) {
  return value.toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  });
}

function percent(actual: number, budget: number) {
  if (budget <= 0) return 0;
  return (actual / budget) * 100;
}

function periodLabel(period: StaffKpiPeriod) {
  const start = new Date(`${period.periodStart}T00:00:00`);
  const end = new Date(`${period.periodEnd}T00:00:00`);
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();

  if (sameMonth) {
    return `${start.toLocaleDateString([], { month: "short", day: "numeric" })} – ${end.toLocaleDateString([], { day: "numeric", year: "numeric" })}`;
  }
  return `${start.toLocaleDateString()} – ${end.toLocaleDateString()}`;
}

export function KpisPage({
  dealershipName,
  dealershipCode,
}: {
  dealershipName: string;
  dealershipCode: string;
}) {
  const [periods, setPeriods] = useState<StaffKpiPeriod[]>([]);
  const [draft, setDraft] = useState<KpiDraft | null>(null);
  const [kpisEnabled, setKpisEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function reload() {
    const data = await loadStaffKpis(dealershipCode);
    setPeriods(data.periods);
    setKpisEnabled(data.kpisEnabled);
  }

  useEffect(() => {
    let mounted = true;
    loadStaffKpis(dealershipCode)
      .then((data) => {
        if (!mounted) return;
        setPeriods(data.periods);
        setKpisEnabled(data.kpisEnabled);
        setSaveError(null);
      })
      .catch((error) => {
        if (!mounted) return;
        setSaveError(error instanceof Error ? error.message : "Unable to load KPI data.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [dealershipCode]);

  const latestPublished = useMemo(
    () => periods
      .filter((period) => period.status === "published")
      .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0],
    [periods],
  );

  function payloadFor(status: StaffKpiStatus): SaveKpiPayload {
    if (!draft) throw new Error("No KPI period selected.");

    return {
      dealershipCode,
      periodStart: draft.periodStart,
      periodEnd: draft.periodEnd,
      serviceGpActual: requiredNumber(draft.serviceGpActual),
      serviceGpBudget: requiredNumber(draft.serviceGpBudget),
      partsGpActual: requiredNumber(draft.partsGpActual),
      partsGpBudget: requiredNumber(draft.partsGpBudget),
      totalWorkdays: numberOrNull(draft.totalWorkdays),
      workdaysRemaining: numberOrNull(draft.workdaysRemaining),
      scheduledTechs: numberOrNull(draft.scheduledTechs),
      averageBillingRate: numberOrNull(draft.averageBillingRate),
      shopEfficiencyPercent: numberOrNull(draft.shopEfficiencyPercent),
      status,
      notes: draft.notes,
    };
  }

  async function save(status: StaffKpiStatus) {
    if (!draft || saving) return;
    if (!draft.periodStart || !draft.periodEnd) {
      setSaveError("Period start and reporting through dates are required.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const payload = payloadFor(status);
      if (draft.id) {
        await updateKpiPeriod(draft.id, payload);
      } else {
        await createKpiPeriod(payload);
      }
      await reload();
      setDraft(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to save KPI period.");
    } finally {
      setSaving(false);
    }
  }

  function submitDraft(event: FormEvent) {
    event.preventDefault();
    void save(draft?.status === "published" ? "published" : "draft");
  }

  const serviceActual = draft ? requiredNumber(draft.serviceGpActual) : 0;
  const serviceBudget = draft ? requiredNumber(draft.serviceGpBudget) : 0;
  const partsActual = draft ? requiredNumber(draft.partsGpActual) : 0;
  const partsBudget = draft ? requiredNumber(draft.partsGpBudget) : 0;
  const servicePercent = percent(serviceActual, serviceBudget);
  const partsPercent = percent(partsActual, partsBudget);

  return (
    <>
      <div className="staff-app__title-row">
        <div>
          <span className="eyebrow">{dealershipName} · Manager</span>
          <h1>KPI Administration</h1>
          <p>Prepare monthly Fixed Operations results, save them as a draft, then publish them to the KPI display.</p>
        </div>
        <div className="kpi-admin__title-actions">
          <a className="kpi-admin__display-link" href={displayPageHref("kpis", "landscape", dealershipCode)}>Open KPI Display</a>
          <button type="button" className="staff-primary-button" onClick={() => {
            setSaveError(null);
            setDraft(newKpiDraft());
          }}>
            + New KPI Period
          </button>
        </div>
      </div>

      <div className="staff-preview-banner staff-preview-banner--live">
        <strong>{kpisEnabled ? "LIVE KPI WORKFLOW" : "KPI DISPLAY DISABLED"}</strong>
        <span>
          {latestPublished
            ? `Published display: ${periodLabel(latestPublished)} · updated ${new Date(latestPublished.updatedAt).toLocaleString()}`
            : "No KPI period has been published yet."}
        </span>
      </div>

      {saveError && <div className="auth-message auth-message--error admin-save-error">{saveError}</div>}

      <section className="kpi-admin-layout">
        <div className="kpi-admin-list">
          <header>
            <div>
              <h2>KPI Periods</h2>
              <span>Drafts stay off the TV until you publish them.</span>
            </div>
          </header>

          {loading ? (
            <div className="staff-loading">Loading KPI periods…</div>
          ) : periods.length === 0 ? (
            <div className="staff-empty">No KPI periods have been created yet.</div>
          ) : (
            <div className="kpi-admin-periods">
              {periods.map((period) => {
                const servicePct = percent(period.serviceGpActual, period.serviceGpBudget);
                const partsPct = percent(period.partsGpActual, period.partsGpBudget);
                return (
                  <button
                    type="button"
                    key={period.id}
                    className={[
                      "kpi-admin-period",
                      draft?.id === period.id ? "kpi-admin-period--selected" : "",
                    ].filter(Boolean).join(" ")}
                    onClick={() => {
                      setSaveError(null);
                      setDraft(draftFromPeriod(period));
                    }}
                  >
                    <div className="kpi-admin-period__top">
                      <strong>{periodLabel(period)}</strong>
                      <span className={`kpi-admin-status kpi-admin-status--${period.status}`}>
                        {period.status.toUpperCase()}
                      </span>
                    </div>
                    <div className="kpi-admin-period__metrics">
                      <span>
                        Service GP
                        <strong>{money(period.serviceGpActual)}</strong>
                        <small>{servicePct.toFixed(0)}% of budget</small>
                      </span>
                      <span>
                        Parts GP
                        <strong>{money(period.partsGpActual)}</strong>
                        <small>{partsPct.toFixed(0)}% of budget</small>
                      </span>
                      <span>
                        Efficiency
                        <strong>{period.shopEfficiencyPercent == null ? "—" : `${period.shopEfficiencyPercent}%`}</strong>
                        <small>{period.workdaysRemaining == null ? "Workdays —" : `${period.workdaysRemaining} workdays left`}</small>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className={draft ? "kpi-editor kpi-editor--open" : "kpi-editor"}>
          {!draft ? (
            <div className="admin-editor__empty">
              <strong>Select a KPI period to edit</strong>
              <span>or use + New KPI Period to start the current month.</span>
            </div>
          ) : (
            <form onSubmit={submitDraft}>
              <header className="admin-editor__header">
                <div>
                  <span className="eyebrow">{draft.id ? "Edit KPI Period" : "New KPI Period"}</span>
                  <h2>{draft.status === "published" ? "Published KPIs" : "KPI Draft"}</h2>
                </div>
                <button type="button" onClick={() => setDraft(null)}>×</button>
              </header>

              <div className="kpi-editor__fields">
                <div className="admin-form-grid">
                  <label className="admin-field">
                    <span>Period Start</span>
                    <input
                      type="date"
                      value={draft.periodStart}
                      onChange={(event) => setDraft({ ...draft, periodStart: event.target.value })}
                      required
                    />
                  </label>
                  <label className="admin-field">
                    <span>Reporting Through</span>
                    <input
                      type="date"
                      value={draft.periodEnd}
                      onChange={(event) => setDraft({ ...draft, periodEnd: event.target.value })}
                      required
                    />
                  </label>
                </div>

                <section className="kpi-editor__group">
                  <header>
                    <strong>Service</strong>
                    <span>{serviceBudget > 0 ? `${servicePercent.toFixed(1)}% of GP budget` : "Enter actual and budget"}</span>
                  </header>
                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Service GP Actual</span>
                      <div className="kpi-money-input"><i>$</i><input type="number" min="0" step="0.01" value={draft.serviceGpActual} onChange={(event) => setDraft({ ...draft, serviceGpActual: event.target.value })} required /></div>
                    </label>
                    <label className="admin-field">
                      <span>Service GP Budget</span>
                      <div className="kpi-money-input"><i>$</i><input type="number" min="0" step="0.01" value={draft.serviceGpBudget} onChange={(event) => setDraft({ ...draft, serviceGpBudget: event.target.value })} required /></div>
                    </label>
                  </div>
                  <div className="kpi-editor__progress"><span style={{ width: `${Math.min(servicePercent, 100)}%` }} /></div>
                </section>

                <section className="kpi-editor__group">
                  <header>
                    <strong>Parts</strong>
                    <span>{partsBudget > 0 ? `${partsPercent.toFixed(1)}% of GP budget` : "Enter actual and budget"}</span>
                  </header>
                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Parts GP Actual</span>
                      <div className="kpi-money-input"><i>$</i><input type="number" min="0" step="0.01" value={draft.partsGpActual} onChange={(event) => setDraft({ ...draft, partsGpActual: event.target.value })} required /></div>
                    </label>
                    <label className="admin-field">
                      <span>Parts GP Budget</span>
                      <div className="kpi-money-input"><i>$</i><input type="number" min="0" step="0.01" value={draft.partsGpBudget} onChange={(event) => setDraft({ ...draft, partsGpBudget: event.target.value })} required /></div>
                    </label>
                  </div>
                  <div className="kpi-editor__progress kpi-editor__progress--parts"><span style={{ width: `${Math.min(partsPercent, 100)}%` }} /></div>
                </section>

                <section className="kpi-editor__group">
                  <header>
                    <strong>Shop</strong>
                    <span>Operational KPIs</span>
                  </header>
                  <div className="admin-form-grid kpi-admin-shop-grid">
                    <label className="admin-field">
                      <span>Total Workdays</span>
                      <input type="number" min="0" step="1" value={draft.totalWorkdays} onChange={(event) => setDraft({ ...draft, totalWorkdays: event.target.value })} />
                    </label>
                    <label className="admin-field">
                      <span>Workdays Remaining</span>
                      <input type="number" min="0" step="1" value={draft.workdaysRemaining} onChange={(event) => setDraft({ ...draft, workdaysRemaining: event.target.value })} />
                    </label>
                    <label className="admin-field">
                      <span>Scheduled Techs</span>
                      <input type="number" min="0" step="0.1" value={draft.scheduledTechs} onChange={(event) => setDraft({ ...draft, scheduledTechs: event.target.value })} />
                    </label>
                    <label className="admin-field">
                      <span>Avg Billing Rate</span>
                      <div className="kpi-money-input"><i>$</i><input type="number" min="0" step="0.01" value={draft.averageBillingRate} onChange={(event) => setDraft({ ...draft, averageBillingRate: event.target.value })} /></div>
                    </label>
                    <label className="admin-field">
                      <span>Shop Efficiency</span>
                      <div className="kpi-percent-input"><input type="number" min="0" step="0.1" value={draft.shopEfficiencyPercent} onChange={(event) => setDraft({ ...draft, shopEfficiencyPercent: event.target.value })} /><i>%</i></div>
                    </label>
                  </div>
                </section>

                <label className="admin-field admin-field--wide">
                  <span>Manager Notes</span>
                  <textarea
                    className="kpi-notes-input"
                    value={draft.notes}
                    onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                    placeholder="Optional internal notes. These do not appear on the TV."
                  />
                </label>
              </div>

              <div className="kpi-admin-preview">
                <span className="eyebrow">DISPLAY PREVIEW</span>
                <div className="kpi-admin-preview__cards">
                  <div>
                    <span>Service GP</span>
                    <strong>{money(serviceActual)}</strong>
                    <small>{serviceBudget > 0 ? `${servicePercent.toFixed(0)}% of ${money(serviceBudget)} budget` : "Budget not entered"}</small>
                  </div>
                  <div>
                    <span>Parts GP</span>
                    <strong>{money(partsActual)}</strong>
                    <small>{partsBudget > 0 ? `${partsPercent.toFixed(0)}% of ${money(partsBudget)} budget` : "Budget not entered"}</small>
                  </div>
                  <div>
                    <span>Efficiency</span>
                    <strong>{draft.shopEfficiencyPercent ? `${draft.shopEfficiencyPercent}%` : "—"}</strong>
                    <small>{draft.workdaysRemaining ? `${draft.workdaysRemaining} workdays remaining` : "Workdays —"}</small>
                  </div>
                </div>
              </div>

              <footer className="admin-editor__footer kpi-editor__footer">
                <span className={`kpi-admin-status kpi-admin-status--${draft.status}`}>
                  {draft.status === "published" ? "CURRENTLY PUBLISHED" : "DRAFT"}
                </span>
                <button type="button" onClick={() => setDraft(null)}>Cancel</button>
                {draft.status === "draft" && (
                  <button type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save Draft"}
                  </button>
                )}
                <button
                  type="button"
                  className="staff-primary-button"
                  disabled={saving}
                  onClick={() => void save("published")}
                >
                  {saving
                    ? "Saving…"
                    : draft.status === "published"
                      ? "Save Live Changes"
                      : "Publish to KPI Display"}
                </button>
              </footer>
            </form>
          )}
        </aside>
      </section>
    </>
  );
}
