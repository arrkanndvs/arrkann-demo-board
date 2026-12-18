import { detailProgress } from "../shared/demoWorkflow.js";
import { writeActivity } from "./demoRepository.js";

export async function syncDetailStatusFromWork(client, demoId, actorUserId, { resetClaimIfNoCompletedWork = false } = {}) {
  const stateResult = await client.query(
    `SELECT detail_status, detail_claimed_at,
       (SELECT max(al.occurred_at) FROM demo_activity_log al
        WHERE al.demo_id = demo_records.id AND al.event_type = 'work-item-status-changed'
          AND al.old_value = 'complete' AND al.new_value = 'not-started') AS last_detail_reset_at
     FROM demo_records
     WHERE id = $1
     FOR UPDATE`,
    [demoId],
  );
  if (stateResult.rowCount === 0) throw Object.assign(new Error("Demo not found"), { status: 404, code: "DEMO_NOT_FOUND" });

  const workResult = await client.query(
    `SELECT
       count(*) FILTER (
         WHERE archived_at IS NULL
           AND category_snapshot IN ('detail', 'protection')
       )::int AS assigned_count,
       count(*) FILTER (
         WHERE archived_at IS NULL
           AND category_snapshot IN ('detail', 'protection')
           AND status = 'complete'
       )::int AS completed_count
     FROM demo_work_items
     WHERE demo_id = $1`,
    [demoId],
  );

  const current = stateResult.rows[0];
  const assigned = Number(workResult.rows[0]?.assigned_count || 0);
  const completed = Number(workResult.rows[0]?.completed_count || 0);
  const progress = detailProgress({
    assignedCount: assigned, completedCount: completed,
    claimedAt: current.detail_claimed_at, lastResetAt: current.last_detail_reset_at,
    resetClaim: resetClaimIfNoCompletedWork && completed === 0,
  });
  const next = progress.status;
  const clearClaim = !progress.claimed && Boolean(current.detail_claimed_at);

  if (next !== current.detail_status || clearClaim) {
    await client.query(
      `UPDATE demo_records
       SET detail_status = $2,
           detail_claimed_at = CASE WHEN $4 THEN NULL ELSE detail_claimed_at END,
           detail_claimed_by = CASE WHEN $4 THEN NULL ELSE detail_claimed_by END,
           updated_by = $3
       WHERE id = $1`,
      [demoId, next, actorUserId, clearClaim],
    );
    await writeActivity(
      client,
      demoId,
      actorUserId,
      "detail-status-changed",
      "detail_status",
      current.detail_status,
      next,
      { automatic: true, claimReset: clearClaim },
    );
  }

  return next;
}

