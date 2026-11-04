import { requireDealershipPermission } from "./permissions.js";

const failure = (status, message) => Object.assign(new Error(message), { status, code: "TECHNICIAN_ERROR" });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function accessFor(identity, code, permission) {
  const access = identity.dealerships.find((item) => item.code === code);
  if (!access) throw failure(403, "You do not have access to this dealership");
  return requireDealershipPermission(identity, access.id, permission);
}

export async function listTechnicians({ pool, identity, dealershipCode }) {
  const access = accessFor(identity, dealershipCode, "manageAssignments");
  const result = await pool.query(
    `SELECT DISTINCT e.id, e.display_name, (e.is_active AND a.is_active) AS is_active,
       EXISTS (SELECT 1 FROM employee_dealership_assignments other
               WHERE other.employee_id = e.id AND other.dealership_id <> $1) AS shared
     FROM employees e JOIN employee_dealership_assignments a ON a.employee_id = e.id
     WHERE a.dealership_id = $1 AND a.start_date <= current_date
       AND (a.end_date IS NULL OR a.end_date >= current_date)
     ORDER BY e.display_name, e.id`, [access.id],
  );
  return result.rows.map((row) => ({ id: row.id, displayName: row.display_name, active: row.is_active, shared: row.shared }));
}

export async function saveTechnician({ pool, identity, dealershipCode, technicianId, body }) {
  const access = accessFor(identity, dealershipCode, "manageTechnicians");
  const name = typeof body.displayName === "string" ? body.displayName.trim() : "";
  if (!name || name.length > 80 || name === "—" || /[\u0000-\u001f\u007f]/.test(name)) {
    throw failure(400, "Enter a technician name between 1 and 80 characters");
  }
  if (typeof body.active !== "boolean") throw failure(400, "Active status must be true or false");
  if (technicianId && !uuid.test(technicianId)) throw failure(400, "Invalid technician ID");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let current;
    if (technicianId) {
      const result = await client.query(
        `SELECT e.id, e.display_name, e.is_active,
           EXISTS (SELECT 1 FROM employee_dealership_assignments other
             WHERE other.employee_id = e.id AND other.dealership_id <> $2) AS shared
         FROM employees e WHERE e.id = $1 AND EXISTS (
           SELECT 1 FROM employee_dealership_assignments a WHERE a.employee_id = e.id
             AND a.dealership_id = $2 AND a.start_date <= current_date
             AND (a.end_date IS NULL OR a.end_date >= current_date))
         FOR UPDATE`, [technicianId, access.id],
      );
      current = result.rows[0];
      if (!current) throw failure(404, "Technician not found in this dealership");
      if (current.shared && name !== current.display_name) {
        throw failure(409, "This employee is shared with another dealership. Their name must be managed centrally.");
      }
      if (current.shared && !current.is_active && body.active) {
        throw failure(409, "This shared employee is inactive company-wide. Contact your administrator.");
      }
    }
    const duplicate = await client.query(
      `SELECT e.id FROM employees e WHERE lower(e.display_name) = lower($2)
       AND ($3::uuid IS NULL OR e.id <> $3) AND EXISTS (
         SELECT 1 FROM employee_dealership_assignments a WHERE a.employee_id = e.id
           AND a.dealership_id = $1 AND a.start_date <= current_date
           AND (a.end_date IS NULL OR a.end_date >= current_date)) LIMIT 1`,
      [access.id, name, technicianId || null],
    );
    if (duplicate.rows.length) throw failure(409, "That name is already on this roster. Edit or reactivate the existing technician.");
    if (!technicianId) {
      const created = await client.query(
        `INSERT INTO employees (display_name, created_by, updated_by) VALUES ($1,$2,$2) RETURNING id`, [name, identity.id],
      );
      technicianId = created.rows[0].id;
      await client.query(
        `INSERT INTO employee_dealership_assignments (employee_id, dealership_id, is_active, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$4)`, [technicianId, access.id, body.active, identity.id],
      );
    } else {
      if (!current.shared) {
        await client.query(`UPDATE employees SET display_name = $2, is_active = true, updated_by = $3 WHERE id = $1`,
          [technicianId, name, identity.id]);
      }
      await client.query(
        `UPDATE employee_dealership_assignments SET is_active = $3, updated_by = $4
         WHERE employee_id = $1 AND dealership_id = $2 AND start_date <= current_date
           AND (end_date IS NULL OR end_date >= current_date)`, [technicianId, access.id, body.active, identity.id],
      );
    }
    await client.query("COMMIT");
    return { ok: true, id: technicianId };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally { client.release(); }
}

// IDs make assignments stable across renames. Existing inactive assignments and
// legacy name snapshots survive unrelated demo edits, but cannot be newly assigned.
export async function resolveTechnician(client, dealershipId, name, employeeId, previous = {}) {
  const value = typeof name === "string" ? name.trim() : "";
  if (employeeId != null && employeeId !== "" && (typeof employeeId !== "string" || !uuid.test(employeeId))) {
    throw failure(400, "Invalid technician ID");
  }
  if (!employeeId && (!value || value === "—")) return null;
  if (employeeId && employeeId === previous.id) {
    const existing = await client.query("SELECT id, display_name FROM employees WHERE id = $1", [employeeId]);
    if (existing.rows[0]) return existing.rows[0];
  }
  if (!employeeId && value === previous.name) return { id: previous.id || null, display_name: value };
  const result = await client.query(
    `SELECT e.id, e.display_name FROM employees e
     WHERE e.is_active AND EXISTS (SELECT 1 FROM employee_dealership_assignments a
       WHERE a.employee_id = e.id AND a.dealership_id = $1 AND a.is_active
         AND a.start_date <= current_date AND (a.end_date IS NULL OR a.end_date >= current_date))
       AND (($2::uuid IS NOT NULL AND e.id = $2) OR ($2::uuid IS NULL AND lower(e.display_name) = lower($3)))`,
    [dealershipId, employeeId || null, value],
  );
  if (result.rows.length !== 1) throw failure(400, "Select an active technician from this dealership's roster");
  return result.rows[0];
}
