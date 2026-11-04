export async function loadDemoForWrite(client, demoId) {
  const result = await client.query(
    `SELECT id, dealership_id, pdi_status, detail_status, detail_claimed_at, customer_name, scheduled_at,
       demo_tech_employee_id, pdi_tech_employee_id, demo_tech_name_snapshot, pdi_tech_name_snapshot, vin_last6
     FROM demo_records
     WHERE id = $1
       AND archived_at IS NULL
     FOR UPDATE`,
    [demoId],
  );
  if (result.rowCount === 0) throw Object.assign(new Error("Demo not found"), { status: 404, code: "DEMO_NOT_FOUND" });
  return result.rows[0];
}

export async function writeActivity(client, demoId, actorUserId, eventType, fieldName, oldValue, newValue, metadata = {}) {
  await client.query(
    `INSERT INTO demo_activity_log
       (demo_id, actor_user_id, event_type, field_name, old_value, new_value, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      demoId,
      actorUserId,
      eventType,
      fieldName || null,
      oldValue == null ? null : String(oldValue),
      newValue == null ? null : String(newValue),
      JSON.stringify(metadata),
    ],
  );
}

