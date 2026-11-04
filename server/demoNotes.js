import { writeActivity } from "./demoRepository.js";

export function validateNoteIdsToRemove(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(id => typeof id !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
    throw Object.assign(new Error("Invalid notes to remove"), { status: 400, code: "INVALID_NOTE_IDS" });
  }
  return [...new Set(value)];
}

// Called inside the Demo update transaction, after its dealership permission check.
// Keep resolved records and activity history; repeated saves are safe.
export async function removeDemoNotes(client, demoId, actorId, noteIds) {
  const ids = validateNoteIdsToRemove(noteIds);
  if (!ids.length) return;
  const existing = await client.query(
    `SELECT id FROM demo_notes WHERE demo_id = $1 AND id = ANY($2::uuid[]) FOR UPDATE`, [demoId, ids]);
  if (existing.rowCount !== ids.length) {
    throw Object.assign(new Error("Note or blocker not found on this Demo"), { status: 404, code: "NOTE_NOT_FOUND" });
  }
  const removed = await client.query(
    `UPDATE demo_notes SET is_active = false, resolved_at = now(), resolved_by = $3, updated_by = $3
     WHERE demo_id = $1 AND id = ANY($2::uuid[]) AND is_active = true
     RETURNING note_type, body`, [demoId, ids, actorId]);
  for (const note of removed.rows) {
    await writeActivity(client, demoId, actorId, "note-resolved", note.note_type, note.body, null);
  }
}
