import { requireDealershipPermission } from "./permissions.js";
import { loadDemoForWrite, writeActivity as saveActivity } from "./demoRepository.js";

const reasons = new Set(["customer-cancelled", "created-in-error", "other"]);

function invalid(message, code) {
  return Object.assign(new Error(message), { status: 400, code });
}

export function validateArchiveRequest(body) {
  if (body?.confirmed !== true) {
    throw invalid("Confirm deletion before removing this Demo.", "CONFIRMATION_REQUIRED");
  }
  if (!reasons.has(body.reason)) {
    throw invalid("Select a reason for deleting this Demo.", "DELETE_REASON_REQUIRED");
  }
  const reasonDetail = typeof body.reasonDetail === "string" ? body.reasonDetail.trim() : "";
  if (reasonDetail.length > 500) {
    throw invalid("Keep the explanation to 500 characters or fewer.", "DELETE_REASON_TOO_LONG");
  }
  if (body.reason === "other" && !reasonDetail) {
    throw invalid("Explain why this Demo is being deleted.", "DELETE_REASON_DETAIL_REQUIRED");
  }
  return { reason: body.reason, reasonDetail };
}

export async function archiveDemo({ pool, identity, demoId, body, writeActivity = saveActivity }) {
  const reason = validateArchiveRequest(body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // This locks the active parent, just like every other demo write. Concurrent
    // edits and repeat deletions cannot modify an already archived demo.
    const demo = await loadDemoForWrite(client, demoId);
    requireDealershipPermission(identity, demo.dealership_id, "manageDemos");
    const result = await client.query(
      `UPDATE demo_records
       SET archived_at = now(), archived_by = $2, updated_by = $2
       WHERE id = $1 AND archived_at IS NULL
       RETURNING archived_at`,
      [demo.id, identity.id],
    );
    await writeActivity(client, demo.id, identity.id, "demo-archived", "archived_at",
      null, result.rows[0].archived_at.toISOString(), reason);
    // Related work, sublets, notes, scheduling and history retain their parent
    // and their original state. All active reads already exclude archived parents.
    await client.query("COMMIT");
    return { ok: true, id: demo.id };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* Preserve original error. */ }
    throw error;
  } finally {
    client.release();
  }
}
