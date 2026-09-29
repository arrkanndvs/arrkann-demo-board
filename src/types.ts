export type WorkStatus = "not-started" | "in-progress" | "complete" | "na";
export type OverallStatus = "scheduled" | "in-progress" | "ready" | "at-risk";
export type RockGuardStatus = "required" | "scheduled" | "complete";

export interface RockGuardWork {
  status: RockGuardStatus;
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
  service: WorkStatus;
  detail: WorkStatus;
  protection: WorkStatus;
  rockGuard?: RockGuardWork;
  blocker?: string;
}
