import { getAuthJwtToken } from "../auth/authClient";
import type { StaffGlobalRole } from "../../shared/staffRoles.js";

export type StaffNoteKind = "note" | "blocker";
export type StaffPdiStatus = "not-started" | "in-progress" | "complete";
export type StaffWorkItemStatus = "not-started" | "complete";
export type StaffSubletStatus = "required" | "scheduled" | "complete";
export type DemoDeleteReason = "customer-cancelled" | "created-in-error" | "other";

export async function archiveDemoRecord(demoId: string, reason: DemoDeleteReason, reasonDetail: string) {
  return staffRequest<{ ok: true; id: string }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/archive`,
    { method: "POST", body: JSON.stringify({ confirmed: true, reason, reasonDetail }) },
  );
}

function apiBaseUrl() {
  const value = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (!value) throw new Error("VITE_API_BASE_URL is not configured");
  return value.replace(/\/$/, "");
}

async function staffRequest<T>(path: string, options: RequestInit): Promise<T> {
  const token = await getAuthJwtToken();
  if (!token) throw new Error("Your Demo Board sign-in has expired. Please sign in again.");

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    cache: "no-store",
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload?.error || `Unable to save change (${response.status})`);
  }

  return payload as T;
}

export async function updatePdiStatus(demoId: string, status: StaffPdiStatus) {
  return staffRequest<{ ok: true; status: StaffPdiStatus }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/pdi`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
}

export async function updateDetailStatus(
  demoId: string,
  status: "not-started" | "in-progress",
) {
  return staffRequest<{ ok: true; status: "not-started" | "in-progress" }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/detail`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
}

export async function updateWorkItemStatus(
  demoId: string,
  catalogId: string,
  status: StaffWorkItemStatus,
) {
  return staffRequest<{ ok: true; status: StaffWorkItemStatus }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/work-items/${encodeURIComponent(catalogId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
}

export async function addDemoNote(demoId: string, type: StaffNoteKind, body: string) {
  return staffRequest<{
    ok: true;
    note: { id: string; type: StaffNoteKind; body: string; createdAt: string };
  }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/notes`,
    {
      method: "POST",
      body: JSON.stringify({ type, body }),
    },
  );
}

export async function resolveDemoNote(demoId: string, noteId: string) {
  return staffRequest<{ ok: true }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/notes/${encodeURIComponent(noteId)}/resolve`,
    {
      method: "PATCH",
      body: JSON.stringify({}),
    },
  );
}

export async function updateSubletStatus(
  demoId: string,
  subletId: string,
  status: StaffSubletStatus,
  scheduledDate?: string,
) {
  return staffRequest<{ ok: true; status: StaffSubletStatus }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}/sublets/${encodeURIComponent(subletId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status, scheduledDate }),
    },
  );
}

export interface SaveDemoPayload {
  dealershipCode: string;
  scheduledAt: string;
  customer: string;
  unit: string;
  stockNumber: string;
  vinLast6: string;
  demoTech: string;
  demoTechEmployeeId?: string | null;
  pdiTechEmployeeId?: string | null;
  pdiTech: string;
  pdiStatus: StaffPdiStatus;
  protectionCatalogIds: string[];
  sublet: null | {
    id?: string;
    type: string;
    status: StaffSubletStatus;
    scheduledDate?: string;
  };
  notesToAdd: Array<{
    type: StaffNoteKind;
    body: string;
  }>;
  notesToRemove?: string[];
}

export async function createDemo(payload: SaveDemoPayload) {
  return staffRequest<{ ok: true; id: string }>("/api/staff/demos", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateDemoRecord(demoId: string, payload: SaveDemoPayload) {
  return staffRequest<{ ok: true; id: string }>(
    `/api/staff/demos/${encodeURIComponent(demoId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}


export type StaffNoticeScope = "dealership" | "selected" | "corporate";

export interface StaffNotice {
  id: string;
  audienceScope: StaffNoticeScope;
  dealershipCode?: string;
  targetDealershipCodes: string[];
  startDate: string;
  endDate: string;
  label: string;
  title: string;
  bodyText: string;
  richTextHtml: string;
  displaySeconds: number;
  priority: number;
  isActive: boolean;
  imageLayout: "text" | "image-text" | "image-only";
  imageFit: "contain" | "cover";
  imageUrl?: string;
  hasImage: boolean;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffNoticeDealership {
  code: string;
  name: string;
}

export interface StaffNoticesResponse {
  notices: StaffNotice[];
  dealerships: StaffNoticeDealership[];
  canManageCorporateNotices: boolean;
}

export interface SaveNoticePayload {
  dealershipCode: string;
  audienceScope: StaffNoticeScope;
  targetDealershipCodes?: string[];
  startDate: string;
  endDate: string;
  label: string;
  title: string;
  bodyText: string;
  displaySeconds: number;
  isActive: boolean;
  imageLayout: "text" | "image-text" | "image-only";
  imageFit: "contain" | "cover";
}

export async function loadStaffNotices(dealershipCode: string) {
  const data = await staffRequest<StaffNoticesResponse>(
    `/api/staff/notices?dealership=${encodeURIComponent(dealershipCode)}`,
    { method: "GET" },
  );

  return {
    ...data,
    notices: data.notices.map((notice) => ({
      ...notice,
      imageUrl: notice.imageUrl
        ? notice.imageUrl.startsWith("http")
          ? notice.imageUrl
          : `${apiBaseUrl()}${notice.imageUrl}`
        : undefined,
    })),
  };
}

export async function createNotice(payload: SaveNoticePayload) {
  return staffRequest<{ ok: true; id: string }>("/api/staff/notices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateNotice(noticeId: string, payload: SaveNoticePayload) {
  return staffRequest<{ ok: true; id: string }>(
    `/api/staff/notices/${encodeURIComponent(noticeId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export async function archiveNotice(noticeId: string) {
  return staffRequest<{ ok: true }>(
    `/api/staff/notices/${encodeURIComponent(noticeId)}/archive`,
    {
      method: "PATCH",
      body: JSON.stringify({}),
    },
  );
}


export async function uploadNoticeImage(noticeId: string, file: File) {
  const token = await getAuthJwtToken();
  if (!token) throw new Error("Your Demo Board sign-in has expired. Please sign in again.");

  const response = await fetch(
    `${apiBaseUrl()}/api/staff/notices/${encodeURIComponent(noticeId)}/image`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": file.type,
        "X-File-Name": encodeURIComponent(file.name),
      },
      body: file,
      cache: "no-store",
    },
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Unable to upload image (${response.status})`);
  }
  return payload as { ok: true; imageUrl: string };
}

export async function removeNoticeImage(noticeId: string) {
  return staffRequest<{ ok: true }>(
    `/api/staff/notices/${encodeURIComponent(noticeId)}/image`,
    {
      method: "DELETE",
      body: JSON.stringify({}),
    },
  );
}


export type StaffKpiStatus = "draft" | "published";

export interface StaffKpiPeriod {
  id: string;
  periodStart: string;
  periodEnd: string;
  serviceGpActual: number;
  serviceGpBudget: number;
  partsGpActual: number;
  partsGpBudget: number;
  totalWorkdays: number | null;
  workdaysRemaining: number | null;
  scheduledTechs: number | null;
  averageBillingRate: number | null;
  shopEfficiencyPercent: number | null;
  status: StaffKpiStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffKpisResponse {
  periods: StaffKpiPeriod[];
  kpisEnabled: boolean;
}

export interface SaveKpiPayload {
  dealershipCode: string;
  periodStart: string;
  periodEnd: string;
  serviceGpActual: number;
  serviceGpBudget: number;
  partsGpActual: number;
  partsGpBudget: number;
  totalWorkdays: number | null;
  workdaysRemaining: number | null;
  scheduledTechs: number | null;
  averageBillingRate: number | null;
  shopEfficiencyPercent: number | null;
  status: StaffKpiStatus;
  notes: string;
}

export async function loadStaffKpis(dealershipCode: string) {
  return staffRequest<StaffKpisResponse>(
    `/api/staff/kpis?dealership=${encodeURIComponent(dealershipCode)}`,
    { method: "GET" },
  );
}

export async function createKpiPeriod(payload: SaveKpiPayload) {
  return staffRequest<{ ok: true; id: string; status: StaffKpiStatus }>("/api/staff/kpis", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateKpiPeriod(kpiId: string, payload: SaveKpiPayload) {
  return staffRequest<{ ok: true; id: string; status: StaffKpiStatus }>(
    `/api/staff/kpis/${encodeURIComponent(kpiId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export interface StaffTechnician {
  id: string;
  displayName: string;
  active: boolean;
  shared: boolean;
}

export async function loadStaffTechnicians(dealershipCode: string) {
  return staffRequest<{ technicians: StaffTechnician[] }>(
    `/api/staff/technicians?dealership=${encodeURIComponent(dealershipCode)}`, { method: "GET" },
  );
}

export async function saveStaffTechnician(dealershipCode: string, technician: { id?: string; displayName: string; active: boolean }) {
  return staffRequest<{ ok: true; id: string }>(
    `/api/staff/technicians${technician.id ? `/${encodeURIComponent(technician.id)}` : ""}`,
    { method: technician.id ? "PATCH" : "POST", body: JSON.stringify({ dealershipCode, ...technician }) },
  );
}

export type StaffUserRole = "technician" | "admin" | "manager";
export interface ManagedStoreUser {
  id: string;
  displayName: string;
  email: string | null;
  role: StaffUserRole;
  globalRole: StaffGlobalRole;
  active: boolean;
  accountActive: boolean;
  accountLinked: boolean;
  editable: boolean;
}
export interface SaveStoreUserPayload {
  id?: string;
  displayName?: string;
  email?: string;
  role: StaffUserRole;
  active: boolean;
}
export async function loadStoreUsers(dealershipCode: string) {
  return staffRequest<{ users: ManagedStoreUser[] }>(
    `/api/staff/users?dealership=${encodeURIComponent(dealershipCode)}`, { method: "GET" },
  );
}
export async function saveStoreUserAccess(dealershipCode: string, user: SaveStoreUserPayload) {
  const body = user.id
    ? { dealershipCode, role: user.role, active: user.active }
    : { dealershipCode, displayName: user.displayName, email: user.email, role: user.role, active: user.active };
  return staffRequest<{ ok: true; id: string }>(
    `/api/staff/users${user.id ? `/${encodeURIComponent(user.id)}` : ""}`,
    { method: user.id ? "PATCH" : "POST", body: JSON.stringify(body) },
  );
}

export interface ManagedStore {
  id: string;
  code: string;
  name: string;
  timezone: string;
  active: boolean;
  defaultLayout: "landscape" | "portrait";
  boardFirstPageSeconds: number;
  boardOtherPageSeconds: number;
  noticeDisplaySeconds: number;
  kpisEnabled: boolean;
  noticesEnabled: boolean;
}
export type StoreSettingsDraft = Omit<ManagedStore, "id"> & { id?: string };
export async function loadStoreSettings(dealershipCode: string) {
  return staffRequest<{ stores: ManagedStore[] }>(`/api/staff/stores?dealership=${encodeURIComponent(dealershipCode)}`, { method: "GET" });
}
export async function saveStoreSettings(store: StoreSettingsDraft) {
  return staffRequest<{ ok: true; store: ManagedStore }>(`/api/staff/stores${store.id ? `/${encodeURIComponent(store.id)}` : ""}`,
    { method: store.id ? "PATCH" : "POST", body: JSON.stringify(store) });
}
