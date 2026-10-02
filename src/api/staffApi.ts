import { getAuthJwtToken } from "../auth/authClient";

export type StaffNoteKind = "note" | "blocker";
export type StaffPdiStatus = "not-started" | "in-progress" | "complete";
export type StaffWorkItemStatus = "not-started" | "complete";
export type StaffSubletStatus = "required" | "scheduled" | "complete";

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
      body: JSON.stringify({ status, scheduledDate }),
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
      body: JSON.stringify({ status }),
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
