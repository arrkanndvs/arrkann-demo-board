import { test } from "node:test";
import assert from "node:assert/strict";
import { detailProgress, deriveStage } from "../shared/demoWorkflow.js";

test("zero work after undoing completion clears the previous claim; reclaim is explicit", () => {
  const counts = { assignedCount: 2, completedCount: 0 };
  const claimedAt = "2026-10-01T10:00:00Z";
  assert.deepEqual(detailProgress({ ...counts, claimedAt, resetClaim: true }), { status: "not-started", claimed: false });
  assert.deepEqual(detailProgress({ ...counts, claimedAt }), { status: "in-progress", claimed: true });
  assert.deepEqual(detailProgress(counts), { status: "not-started", claimed: false });
});
test("fresh claim wins over old reset history; old claim cannot keep undone work In Detail", () => {
  const counts = { assignedCount: 2, completedCount: 0 };
  const lastResetAt = "2026-10-01T11:00:00Z";
  assert.equal(detailProgress({ ...counts, lastResetAt, claimedAt: "2026-10-01T10:00:00Z" }).status, "not-started");
  assert.equal(detailProgress({ ...counts, lastResetAt, claimedAt: "2026-10-01T12:00:00Z" }).status, "in-progress");
});
test("partial work including Protection remains In Detail; full work completes", () => {
  assert.equal(detailProgress({ assignedCount: 3, completedCount: 1 }).status, "in-progress");
  assert.equal(detailProgress({ assignedCount: 3, completedCount: 3 }).status, "complete");
});
test("stage is recalculated from actual PDI and Detail progress", () => {
  const base = { detailStatus: "not-started", protectionStatus: "na", incompleteSublets: 0, pdiTech: "Martin" };
  assert.equal(deriveStage({ ...base, pdiStatus: "complete" }), "ready-detail");
  assert.equal(deriveStage({ ...base, pdiStatus: "not-started" }), "queued");
  assert.equal(deriveStage({ ...base, pdiStatus: "not-started", pdiTech: "—" }), "unscheduled");
  assert.equal(deriveStage({ ...base, pdiStatus: "in-progress" }), "in-pdi");
  assert.equal(deriveStage({ ...base, pdiStatus: "complete", detailStatus: "complete" }), "complete");
  assert.equal(deriveStage({ ...base, pdiStatus: "complete", detailStatus: "complete", incompleteSublets: 1 }), "work-remains");
});
