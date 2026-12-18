import { requireDealershipPermission } from "./permissions.js";

const invalid = (status, message) => Object.assign(new Error(message), { status, code: "USER_ACCESS_ERROR" });
const roles = new Set(["technician", "admin", "manager"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function storeAccess(identity, dealershipCode) {
  const access = identity.dealerships.find((store) => store.code === dealershipCode);
  if (!access) throw invalid(403, "You cannot manage users for this dealership");
  return requireDealershipPermission(identity, access.id, "manageUsers");
}

export async function listStoreUsers({ pool, identity, dealershipCode }) {
  const access = storeAccess(identity, dealershipCode);
  const result = await pool.query(
    `SELECT u.id, u.display_name, u.email, u.is_active AS account_active,
       u.global_role, (u.auth_user_id IS NOT NULL) AS account_linked,
       a.access_role, a.is_active
     FROM user_dealership_access a JOIN app_users u ON u.id = a.user_id
     WHERE a.dealership_id = $1 ORDER BY lower(u.display_name), u.id`, [access.id],
  );
  return result.rows.map((row) => ({
    id: row.id, displayName: row.display_name, email: row.email,
    role: row.access_role, globalRole: row.global_role, active: row.is_active, accountActive: row.account_active,
    accountLinked: row.account_linked,
    editable: row.global_role === "user" && row.account_active,
  }));
}

export async function saveStoreUser({ pool, identity, dealershipCode, userId, body }) {
  const access = storeAccess(identity, dealershipCode);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid(400, "Enter valid user access details");
  if (!roles.has(body.role) || typeof body.active !== "boolean" || body.globalRole !== undefined) {
    throw invalid(400, "Choose a dealership role and an enabled or disabled access status");
  }
  if (userId && !uuid.test(userId)) throw invalid(400, "Invalid user ID");
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = typeof body.displayName === "string" ? body.displayName.trim() : "";
  if (!userId && (!/^[^\s@]+@arrkannrv\.com$/.test(email) || email.length > 254 || !name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name + email))) {
    throw invalid(400, "Enter a name (up to 80 characters) and an ArrKann RV email address");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Consistent row order serializes manager changes within this dealership.
    // The actor is checked again after the locks, so stale permissions cannot win.
    await client.query("SELECT user_id FROM user_dealership_access WHERE dealership_id = $1 ORDER BY user_id FOR UPDATE", [access.id]);
    const actor = await client.query(
      `SELECT u.global_role FROM app_users u WHERE u.id = $1 AND u.is_active
       AND (u.global_role IN ('corporate','system-admin') OR EXISTS (
         SELECT 1 FROM user_dealership_access a WHERE a.user_id = u.id
           AND a.dealership_id = $2 AND a.is_active AND a.access_role = 'manager'))`, [identity.id, access.id],
    );
    if (!actor.rows.length) throw invalid(403, "Your manager access to this dealership has changed. Reload the page.");

    let target;
    if (userId) {
      const result = await client.query(
        `SELECT u.id, u.display_name, u.email, u.global_role, u.is_active,
           (u.auth_user_id IS NOT NULL) AS account_linked
         FROM app_users u WHERE u.id = $1 AND EXISTS (
           SELECT 1 FROM user_dealership_access a WHERE a.user_id = u.id AND a.dealership_id = $2)
         FOR UPDATE`, [userId, access.id],
      );
      target = result.rows[0];
      if (!target) throw invalid(404, "User not found in this dealership");
      if (body.email !== undefined || body.displayName !== undefined) {
        throw invalid(400, "Existing account names and email addresses are managed separately from dealership access");
      }
    } else {
      // An existing account can receive access to this store without changing its
      // name, credentials, global role, or any other dealership membership.
      await client.query(
        `INSERT INTO app_users (email, display_name) VALUES ($1,$2)
         ON CONFLICT (lower(email)) WHERE email IS NOT NULL DO NOTHING`, [email, name],
      );
      target = (await client.query(
        `SELECT id, display_name, email, global_role, is_active,
           (auth_user_id IS NOT NULL) AS account_linked FROM app_users WHERE lower(email) = $1 FOR UPDATE`, [email],
      )).rows[0];
    }
    if (!target || target.global_role !== "user") throw invalid(403, "Super User and Corporate accounts are administered centrally");
    if (!target.is_active) throw invalid(409, "This account is disabled company-wide. Contact your administrator.");
    const previous = (await client.query(
      "SELECT access_role, is_active FROM user_dealership_access WHERE user_id = $1 AND dealership_id = $2", [target.id, access.id],
    )).rows[0];
    if (!userId && previous) throw invalid(409, "This user is already listed. Edit their existing dealership access.");
    if (target.id === identity.id && (!body.active || body.role !== "manager")) {
      throw invalid(409, "You cannot remove your own manager access from this screen");
    }
    if (previous?.is_active && previous.access_role === "manager" && target.account_linked && (!body.active || body.role !== "manager")) {
      const remaining = await client.query(
        `SELECT count(*)::int AS count FROM user_dealership_access a JOIN app_users u ON u.id = a.user_id
         WHERE a.dealership_id = $1 AND a.user_id <> $2 AND a.is_active AND a.access_role = 'manager'
           AND u.is_active AND u.auth_user_id IS NOT NULL`, [access.id, target.id],
      );
      if (remaining.rows[0].count < 1) throw invalid(409, "Keep at least one active manager who has signed in. Pending accounts do not count.");
    }
    if (previous?.access_role === body.role && previous.is_active === body.active) {
      await client.query("COMMIT"); return { ok: true, id: target.id };
    }
    await client.query(
      `INSERT INTO user_dealership_access (user_id,dealership_id,access_role,is_active,granted_by,updated_by)
       VALUES ($1,$2,$3,$4,$5,$5)
       ON CONFLICT (user_id,dealership_id) DO UPDATE SET access_role = EXCLUDED.access_role,
         is_active = EXCLUDED.is_active, granted_at = now(), granted_by = EXCLUDED.granted_by,
         updated_at = now(), updated_by = EXCLUDED.updated_by`, [target.id, access.id, body.role, body.active, identity.id],
    );
    await client.query(
      `INSERT INTO user_access_activity (dealership_id,user_id,actor_user_id,old_role,new_role,old_active,new_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [access.id, target.id, identity.id, previous?.access_role ?? null, body.role, previous?.is_active ?? null, body.active],
    );
    await client.query("COMMIT");
    return { ok: true, id: target.id };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally { client.release(); }
}
