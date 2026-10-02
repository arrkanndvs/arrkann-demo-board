import type { DetailStatus, DemoStage, PdiStatus, WorkStatus } from "../src/types";
export function detailProgress(input: {
  assignedCount: number;
  completedCount: number;
  claimedAt?: Date | string | null;
  lastResetAt?: Date | string | null;
  resetClaim?: boolean;
}): { status: DetailStatus; claimed: boolean };
export function deriveStage(input: {
  pdiStatus: PdiStatus;
  detailStatus: DetailStatus;
  protectionStatus: WorkStatus;
  incompleteSublets: number;
  pdiTech: string;
}): DemoStage;
