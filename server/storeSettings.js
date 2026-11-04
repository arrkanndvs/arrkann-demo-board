import { requireDealershipPermission } from "./permissions.js";

const invalid = (status, message) => Object.assign(new Error(message), { status, code: "STORE_SETTINGS_ERROR" });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const selectStores = `SELECT d.id,d.code,d.name,d.timezone,d.is_active AS active,
  s.default_layout AS "defaultLayout",s.board_first_page_seconds AS "boardFirstPageSeconds",
  s.board_other_page_seconds AS "boardOtherPageSeconds",s.notice_display_seconds AS "noticeDisplaySeconds",
  s.kpis_enabled AS "kpisEnabled",s.notices_enabled AS "noticesEnabled"
  FROM dealerships d JOIN dealership_settings s ON s.dealership_id=d.id`;

export async function listStoreSettings({ pool, identity, dealershipCode }) {
  if (identity.globalRole === "system-admin") return (await pool.query(`${selectStores} ORDER BY d.name`)).rows;
  const access = identity.dealerships.find((row) => row.code === dealershipCode);
  if (!access) throw invalid(403, "You cannot administer this dealership");
  requireDealershipPermission(identity, access.id, "manageStoreSettings");
  return (await pool.query(`${selectStores} WHERE d.id=$1`, [access.id])).rows;
}

export async function saveStoreSettings({ pool, identity, storeId, body }) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid(400, "Enter valid store settings");
  if (storeId && !uuid.test(storeId)) throw invalid(400, "Invalid dealership ID");
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const timezone = typeof body.timezone === "string" ? body.timezone.trim() : "";
  if (!/^[A-Z0-9-]{2,16}$/.test(code) || !name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) throw invalid(400, "Enter a store code and a name up to 100 characters");
  if (!["landscape","portrait"].includes(body.defaultLayout) || typeof body.active !== "boolean" || typeof body.kpisEnabled !== "boolean" || typeof body.noticesEnabled !== "boolean") throw invalid(400, "Choose valid display settings and store status");
  if (![body.boardFirstPageSeconds,body.boardOtherPageSeconds,body.noticeDisplaySeconds].every((value) => Number.isInteger(value) && value >= 5 && value <= 120)) throw invalid(400, "Page durations must be whole seconds between 5 and 120");
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { throw invalid(400, "Choose a valid time zone"); }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize store activation changes so two requests cannot disable every store.
    await client.query("SELECT id FROM dealerships ORDER BY id FOR UPDATE");
    const existing = storeId ? (await client.query(`${selectStores} WHERE d.id=$1`, [storeId])).rows[0] : null;
    if (storeId && !existing) throw invalid(404, "Dealership not found");
    const actor = (await client.query(
      `SELECT u.global_role FROM app_users u WHERE u.id=$1 AND u.is_active
       AND (u.global_role IN ('corporate','system-admin') OR EXISTS (
         SELECT 1 FROM user_dealership_access a WHERE a.user_id=u.id AND a.dealership_id=$2
           AND a.is_active AND a.access_role='manager'))`, [identity.id,storeId ?? null],
    )).rows[0];
    if (!actor) throw invalid(403, "You cannot administer this dealership");
    const superUser = actor.global_role === "system-admin";
    if (!existing && !superUser) throw invalid(403, "Only Super Users can add dealerships");
    if (existing && !superUser) requireDealershipPermission(identity, storeId, "manageStoreSettings");
    if (existing && existing.code !== code) throw invalid(400, "The existing dealership code cannot be changed");
    if (existing && existing.active !== body.active && !superUser) throw invalid(403, "Only Super Users can enable or disable dealerships");
    if (!(await client.query("SELECT name FROM pg_timezone_names WHERE name=$1", [timezone])).rows.length) throw invalid(400, "Choose a supported time zone");
    if (existing?.active && !body.active) {
      const remaining = await client.query("SELECT count(*)::int AS count FROM dealerships WHERE is_active AND id<>$1", [storeId]);
      if (remaining.rows[0].count < 1) throw invalid(409, "Keep at least one dealership active");
    }
    let id = storeId;
    if (!existing) {
      id = (await client.query("INSERT INTO dealerships (code,name,timezone,is_active,created_by,updated_by) VALUES ($1,$2,$3,$4,$5,$5) RETURNING id", [code,name,timezone,body.active,identity.id])).rows[0].id;
    } else {
      await client.query("UPDATE dealerships SET name=$2,timezone=$3,is_active=$4,updated_by=$5 WHERE id=$1", [id,name,timezone,body.active,identity.id]);
    }
    await client.query(`INSERT INTO dealership_settings (dealership_id,default_layout,board_first_page_seconds,board_other_page_seconds,notice_display_seconds,kpis_enabled,notices_enabled,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) ON CONFLICT (dealership_id) DO UPDATE SET
      default_layout=EXCLUDED.default_layout,board_first_page_seconds=EXCLUDED.board_first_page_seconds,
      board_other_page_seconds=EXCLUDED.board_other_page_seconds,notice_display_seconds=EXCLUDED.notice_display_seconds,
      kpis_enabled=EXCLUDED.kpis_enabled,notices_enabled=EXCLUDED.notices_enabled,updated_by=EXCLUDED.updated_by`,
    [id,body.defaultLayout,body.boardFirstPageSeconds,body.boardOtherPageSeconds,body.noticeDisplaySeconds,body.kpisEnabled,body.noticesEnabled,identity.id]);
    const saved = (await client.query(`${selectStores} WHERE d.id=$1`, [id])).rows[0];
    await client.query("INSERT INTO store_settings_activity (dealership_id,actor_user_id,before_settings,after_settings) VALUES ($1,$2,$3,$4)", [id,identity.id,existing ? JSON.stringify(existing) : null,JSON.stringify(saved)]);
    await client.query("COMMIT");
    return { ok: true, store: saved };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    if (error.code === "23505") throw invalid(409, "That dealership code is already in use");
    throw error;
  } finally { client.release(); }
}
