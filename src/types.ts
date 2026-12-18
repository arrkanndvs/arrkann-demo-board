export type WorkStatus = "not-started" | "in-progress" | "complete" | "na";
export type PdiStatus = "not-started" | "in-progress" | "complete";
export type DetailStatus = "not-started" | "in-progress" | "complete";
export type OverallStatus = "scheduled" | "in-progress" | "ready" | "at-risk";
export type DemoStage = "unscheduled" | "queued" | "in-pdi" | "ready-detail" | "in-detail" | "work-remains" | "complete";
export type SubletStatus = "required" | "scheduled" | "complete";
export type DemoWorkCategory = "detail" | "protection";
export type DemoWorkItemStatus = "not-started" | "complete";
export type DemoNoteType = "note" | "blocker";

export interface SubletWork {
  id?: string;
  type: string;
  status: SubletStatus;
  scheduledAt?: Date;
}

export interface DemoWorkItem {
  id: string;
  catalogId: string;
  name: string;
  category: DemoWorkCategory;
  status: DemoWorkItemStatus;
  completedAt?: Date;
}

export interface DemoNote {
  id: string;
  type: DemoNoteType;
  body: string;
  createdAt?: Date;
}

export interface DemoRecord {
  id: string;
  scheduledAt: Date;
  customer: string;
  unit: string;
  stockNumber: string;
  vinLast6: string;
  demoTech: string;
  demoTechEmployeeId?: string | null;
  pdiTechEmployeeId?: string | null;
  pdiTech: string;
  stage: DemoStage;
  service: WorkStatus;
  detail: WorkStatus;
  protection: WorkStatus;
  pdiStatus?: PdiStatus;
  detailStatus?: DetailStatus;
  detailClaimedAt?: Date;
  workItems?: DemoWorkItem[];
  notes?: DemoNote[];
  sublet?: SubletWork;
  blocker?: string;
}

export interface NoticeItem {
  id: string;
  startDate: Date;
  endDate: Date;
  title: string;
  richTextHtml: string;
  label?: string;
  imageUrl?: string;
  imageLayout?: "text" | "image-text" | "image-only";
  imageFit?: "contain" | "cover";
}
