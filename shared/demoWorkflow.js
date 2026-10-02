export function detailProgress({ assignedCount, completedCount, claimedAt, lastResetAt, resetClaim = false }) {
  const claimed = !resetClaim && Boolean(claimedAt)
    && (completedCount > 0 || !lastResetAt || new Date(claimedAt).getTime() > new Date(lastResetAt).getTime());
  const status = assignedCount > 0 && completedCount === assignedCount
    ? "complete"
    : completedCount > 0 || claimed
      ? "in-progress"
      : "not-started";
  return { status, claimed };
}

export function deriveStage({ pdiStatus, detailStatus, protectionStatus, incompleteSublets, pdiTech }) {
  const allWorkComplete = detailStatus === "complete"
    && (protectionStatus === "complete" || protectionStatus === "na");
  if (pdiStatus === "complete" && allWorkComplete && incompleteSublets === 0) return "complete";
  if (pdiStatus === "complete" && allWorkComplete && incompleteSublets > 0) return "work-remains";
  if (detailStatus === "in-progress") return "in-detail";
  if (pdiStatus === "in-progress") return "in-pdi";
  if (pdiStatus === "complete") return "ready-detail";
  if (pdiTech && pdiTech !== "—") return "queued";
  return "unscheduled";
}
