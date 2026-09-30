export type WorkStatus = "not-started" | "in-progress" | "complete" | "na";
export type OverallStatus = "scheduled" | "in-progress" | "ready" | "at-risk";
export type DemoStage = "unscheduled" | "queued" | "in-pdi" | "ready-detail" | "in-detail" | "complete";
export type SubletStatus = "required" | "scheduled" | "complete";

export interface SubletWork {
  type: string;
  status: SubletStatus;
  scheduledAt?: Date;
}

export interface DemoRecord {
  id: string;
  scheduledAt: Date;
  customer: string;
  unit: string;
  stockNumber: string;
  vinLast6: string;
  demoTech: string;
  pdiTech: string;
  stage: DemoStage;
  service: WorkStatus;
  detail: WorkStatus;
  protection: WorkStatus;
  sublet?: SubletWork;
  blocker?: string;
}


export interface RecognitionItem {
  id: string;
  startDate: Date;
  endDate: Date;
  title: string;
  richTextHtml: string;
  label?: string;
}
