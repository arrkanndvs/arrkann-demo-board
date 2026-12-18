import { getAuthJwtToken } from "../auth/authClient";
import type { DemoRecord, NoticeItem } from "../types";
import { assertDealershipPayload } from "../../shared/dealershipContext.js";

export interface DisplayWorkCatalogItem {
  id: string;
  code: string;
  name: string;
  category: "detail" | "protection";
  defaultAssigned: boolean;
  isSystem: boolean;
  displayOrder: number;
}

export interface DisplayKpi {
  id: string;
  periodStart: string;
  periodEnd: string;
  workDaysInMonth: number | null;
  workDaysRemaining: number | null;
  scheduledTechs: number;
  averageBillingRate: number;
  service: {
    actualGp: number;
    budgetGp: number;
  };
  parts: {
    actualGp: number;
    budgetGp: number;
  };
  shopEfficiency: {
    percent: number;
  };
  status: "draft" | "published" | "archived";
}

export interface DisplayBootstrap {
  dealership: {
    code: string;
    name: string;
    timezone: string;
  };
  settings: {
    defaultLayout: "landscape" | "portrait";
    boardFirstPageSeconds: number;
    boardOtherPageSeconds: number;
    noticeDisplaySeconds: number;
    kpisEnabled: boolean;
    noticesEnabled: boolean;
  };
  demos: DemoRecord[];
  workCatalog: DisplayWorkCatalogItem[];
  notices: Array<NoticeItem & {
    displaySeconds?: number;
    audienceScope?: "dealership" | "selected" | "corporate";
  }>;
  kpi: DisplayKpi | null;
  generatedAt: string;
}

function parseLocalDate(value: string) {
  // PostgreSQL DATE values may arrive as either YYYY-MM-DD or an ISO timestamp.
  // Normalize to the calendar date before creating a local Date so Notice/KPI
  // date comparisons are not invalidated by an appended second time component.
  const datePart = value.slice(0, 10);
  return new Date(`${datePart}T00:00:00`);
}

function apiBaseUrl() {
  const value = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (!value) throw new Error("VITE_API_BASE_URL is not configured");
  return value.replace(/\/$/, "");
}

export function requestedDealershipCode() {
  const queryCode = new URLSearchParams(window.location.search).get("dealership");
  const configuredCode = import.meta.env.VITE_DEALERSHIP_CODE as string | undefined;
  return (queryCode || configuredCode || "ACE").toUpperCase();
}

export async function loadDisplayBootstrap(selectedCode = requestedDealershipCode(), staff = false): Promise<DisplayBootstrap> {
  const token = staff ? await getAuthJwtToken() : null;
  if (staff && !token) throw new Error("Your Demo Board sign-in has expired. Please sign in again.");
  const response = await fetch(
    `${apiBaseUrl()}/api/${staff ? "staff" : "display"}/bootstrap?dealership=${encodeURIComponent(selectedCode)}`,
    { cache: "no-store", headers: token ? { Authorization: `Bearer ${token}` } : undefined },
  );

  if (!response.ok) {
    throw new Error(`Display API returned ${response.status}`);
  }

  const payload = await response.json() as Omit<DisplayBootstrap, "demos" | "notices"> & {
    demos: Array<Omit<DemoRecord, "scheduledAt" | "sublet" | "workItems" | "notes" | "detailClaimedAt"> & {
      scheduledAt: string;
      detailClaimedAt?: string | null;
      workItems?: Array<{
        id: string;
        catalogId: string;
        name: string;
        category: "detail" | "protection";
        status: "not-started" | "complete";
        completedAt?: string | null;
      }>;
      notes?: Array<{
        id: string;
        type: "note" | "blocker";
        body: string;
        createdAt?: string | null;
      }>;
      sublet?: {
        id?: string;
        type: string;
        status: "required" | "scheduled" | "complete";
        scheduledAt?: string;
      };
    }>;
    notices: Array<Omit<NoticeItem, "startDate" | "endDate"> & {
      startDate: string;
      endDate: string;
      displaySeconds?: number;
      audienceScope?: "dealership" | "selected" | "corporate";
    }>;
  };

  assertDealershipPayload(payload, selectedCode);
  return {
    ...payload,
    demos: payload.demos.map((demo) => ({
      ...demo,
      scheduledAt: new Date(demo.scheduledAt),
      detailClaimedAt: demo.detailClaimedAt ? new Date(demo.detailClaimedAt) : undefined,
      workItems: demo.workItems?.map((item) => ({
        ...item,
        completedAt: item.completedAt ? new Date(item.completedAt) : undefined,
      })),
      notes: demo.notes?.map((note) => ({
        ...note,
        createdAt: note.createdAt ? new Date(note.createdAt) : undefined,
      })),
      sublet: demo.sublet
        ? {
            ...demo.sublet,
            scheduledAt: demo.sublet.scheduledAt ? new Date(demo.sublet.scheduledAt) : undefined,
          }
        : undefined,
    })),
    notices: payload.notices.map((notice) => ({
      ...notice,
      startDate: parseLocalDate(notice.startDate),
      endDate: parseLocalDate(notice.endDate),
      imageUrl: notice.imageUrl
        ? notice.imageUrl.startsWith("http")
          ? notice.imageUrl
          : `${apiBaseUrl()}${notice.imageUrl}`
        : undefined,
    })),
  };
}

export function formatPeriodDate(value: string) {
  return parseLocalDate(value).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}
