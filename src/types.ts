export type WorkStatus = "not-started" | "in-progress" | "complete" | "na";
export type OverallStatus = "scheduled" | "in-progress" | "ready" | "at-risk";

export interface DemoRecord {
  id: string;
  scheduledAt: Date;
  customer: string;
  unit: string;
  stockNumber: string;
  vinLast6: string;
  demoTech: string;
  pdiTech: string;
  service: WorkStatus;
  detail: WorkStatus;
  protection: WorkStatus;
  blocker?: string;
}
