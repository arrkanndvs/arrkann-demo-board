import http from "node:http";
import { invalidateDisplayOnWrite } from "./displayInvalidation.js";
import { createReadCache } from "./readCache.js";
import { noticeImageUrl, prepareNoticeImage, sendNoticeImage } from "./noticeImageResponse.js";
import { validateVinSuffix } from "../shared/vin.js";
import { detailProgress, deriveStage } from "../shared/demoWorkflow.js";
import { syncDetailStatusFromWork } from "./detailWorkflow.js";
import { permissionsForRole, requireDealershipPermission } from "./permissions.js";
import { archiveDemo } from "./demoArchive.js";
import { listStoreUsers, saveStoreUser } from "./userManagement.js";
import { listStoreSettings, saveStoreSettings } from "./storeSettings.js";
import { listTechnicians, saveTechnician, resolveTechnician } from "./technicians.js";
import { loadDemoForWrite, writeActivity } from "./demoRepository.js";
import { validateNoteIdsToRemove, removeDemoNotes } from "./demoNotes.js";
import { URL } from "node:url";
import pg from "pg";
import sanitizeHtml from "sanitize-html";
import { createRemoteJWKSet, jwtVerify } from "jose";

const { Pool } = pg;

const DATABASE_URL = process.env.DATABASE_URL;
const STAFF_DATABASE_URL = process.env.STAFF_DATABASE_URL;
const NEON_AUTH_JWKS_URL = process.env.NEON_AUTH_JWKS_URL;

const PORT = Number(process.env.PORT || 10000);
const DEFAULT_DEALERSHIP_CODE = (process.env.DEFAULT_DEALERSHIP_CODE || "ACE").toUpperCase();
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);

const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
  : null;

const staffPool = STAFF_DATABASE_URL
  ? new Pool({
      connectionString: STAFF_DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
  : null;

const authJwks = NEON_AUTH_JWKS_URL
  ? createRemoteJWKSet(new URL(NEON_AUTH_JWKS_URL))
  : null;

const bootstrapCache = createReadCache({
  ttlMs: 60_000, maxBytes: 2 * 1024 * 1024,
  sizeOf: value => Buffer.byteLength(JSON.stringify(value)),
});
const noticeImageCache = createReadCache({
  ttlMs: 24 * 60 * 60 * 1000, maxBytes: 64 * 1024 * 1024,
  sizeOf: value => value?.bytes.length ?? 1,
});

const allowedNoticeTags = [
  "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote",
];

function setCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;

  const allowed = allowedOrigins.has(origin)
    || (process.env.NODE_ENV !== "production" && /^http:\/\/localhost:\d+$/.test(origin));

  if (!allowed) return false;

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-File-Name");
  return true;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function bearerToken(req) {
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1] || null;
}

async function verifyStaffToken(req) {
  if (!authJwks) {
    const error = new Error("Neon Auth JWKS is not configured");
    error.code = "AUTH_NOT_CONFIGURED";
    throw error;
  }

  const token = bearerToken(req);
  if (!token) {
    const error = new Error("Authentication required");
    error.code = "AUTH_REQUIRED";
    throw error;
  }

  const { payload } = await jwtVerify(token, authJwks);
  if (!payload.sub || typeof payload.sub !== "string") {
    const error = new Error("Authenticated user id is missing");
    error.code = "INVALID_TOKEN";
    throw error;
  }

  return payload;
}

async function loadStaffIdentity(payload) {
  if (!staffPool) {
    const error = new Error("Staff database connection is not configured");
    error.code = "STAFF_DATABASE_NOT_CONFIGURED";
    throw error;
  }

  const authUserId = payload.sub;
  const email = typeof payload.email === "string" ? payload.email : null;

  const client = await staffPool.connect();
  try {
    await client.query("BEGIN");

    const userResult = await client.query(
      `SELECT id, auth_user_id, email, display_name, global_role, is_active
       FROM app_users
       WHERE is_active = true
         AND (
           auth_user_id = $1
           OR (
             auth_user_id IS NULL
             AND $2::text IS NOT NULL
             AND lower(email) = lower($2)
           )
         )
       ORDER BY CASE WHEN auth_user_id = $1 THEN 0 ELSE 1 END
       LIMIT 1
       FOR UPDATE`,
      [authUserId, email],
    );

    if (userResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const user = userResult.rows[0];

    if (!user.auth_user_id) {
      await client.query(
        `UPDATE app_users
         SET auth_user_id = $1,
             last_seen_at = now(),
             updated_at = now()
         WHERE id = $2`,
        [authUserId, user.id],
      );
      user.auth_user_id = authUserId;
    } else {
      await client.query(
        `UPDATE app_users
         SET last_seen_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [user.id],
      );
    }

    let accessResult;
    if (user.global_role === "corporate" || user.global_role === "system-admin") {
      accessResult = await client.query(
        `SELECT d.id AS dealership_id, d.code, d.name, 'manager'::text AS access_role
         FROM dealerships d
         WHERE d.is_active = true
         ORDER BY d.name`,
      );
    } else {
      accessResult = await client.query(
        `SELECT d.id AS dealership_id, d.code, d.name, uda.access_role
         FROM user_dealership_access uda
         JOIN dealerships d ON d.id = uda.dealership_id
         WHERE uda.user_id = $1
           AND uda.is_active = true
           AND d.is_active = true
         ORDER BY d.name`,
        [user.id],
      );
    }

    await client.query("COMMIT");

    const dealerships = accessResult.rows.map((row) => ({
      id: row.dealership_id,
      code: row.code,
      name: row.name,
      role: row.access_role,
      permissions: permissionsForRole(row.access_role, user.global_role),
    }));

    return {
      id: user.id,
      email: user.email || email,
      displayName: user.display_name,
      globalRole: user.global_role,
      dealerships,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original error.
    }
    throw error;
  } finally {
    client.release();
  }
}

function dealershipCodeFromUrl(url) {
  const requested = (url.searchParams.get("dealership") || DEFAULT_DEALERSHIP_CODE).toUpperCase();
  if (!/^[A-Z0-9-]{2,16}$/.test(requested)) {
    return null;
  }
  return requested;
}

function aggregateWorkStatus(workItems, category) {
  const items = workItems.filter((item) => item.category === category);
  if (items.length === 0) return category === "protection" ? "na" : "not-started";
  if (items.every((item) => item.status === "complete")) return "complete";
  if (items.some((item) => item.status === "complete")) return "in-progress";
  return "not-started";
}

async function loadBootstrap(dealershipCode) {
  if (!pool) {
    const error = new Error("DATABASE_URL is not configured");
    error.code = "DATABASE_NOT_CONFIGURED";
    throw error;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SET TRANSACTION READ ONLY");

    const dealershipResult = await client.query(
      `SELECT
         d.id,
         d.code,
         d.name,
         d.timezone,
         s.default_layout,
         s.board_first_page_seconds,
         s.board_other_page_seconds,
         s.notice_display_seconds,
         s.kpis_enabled,
         s.notices_enabled
       FROM dealerships d
       JOIN dealership_settings s ON s.dealership_id = d.id
       WHERE d.code = $1
         AND d.is_active = true`,
      [dealershipCode],
    );

    if (dealershipResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const store = dealershipResult.rows[0];

    const demoResult = await client.query(
      `SELECT
         dr.id,
         dr.scheduled_at,
         dr.customer_name,
         dr.unit_description,
         dr.stock_number,
         dr.vin_last6,
         COALESCE(dt.display_name, dr.demo_tech_name_snapshot, '—') AS demo_tech,
         COALESCE(pt.display_name, dr.pdi_tech_name_snapshot, '—') AS pdi_tech,
         dr.pdi_status,
         dr.detail_status,
         dr.detail_claimed_at,
         dr.demo_tech_employee_id,
         dr.pdi_tech_employee_id,
         (SELECT max(al.occurred_at) FROM demo_activity_log al
          WHERE al.demo_id = dr.id AND al.event_type = 'work-item-status-changed'
            AND al.old_value = 'complete' AND al.new_value = 'not-started') AS last_detail_reset_at,
         COALESCE(work.work_items, '[]'::json) AS work_items,
         COALESCE(notes.notes, '[]'::json) AS notes,
         COALESCE(subsum.incomplete_count, 0)::int AS incomplete_sublet_count,
         sub.id AS sublet_id,
         sub.sublet_type,
         sub.status AS sublet_status,
         sub.scheduled_at AS sublet_scheduled_at
       FROM demo_records dr
       LEFT JOIN employees dt ON dt.id = dr.demo_tech_employee_id
       LEFT JOIN employees pt ON pt.id = dr.pdi_tech_employee_id
       LEFT JOIN LATERAL (
         SELECT json_agg(
           json_build_object(
             'id', dwi.id,
             'catalogId', dwi.catalog_item_id,
             'name', dwi.display_name_snapshot,
             'category', dwi.category_snapshot,
             'status', dwi.status,
             'completedAt', dwi.completed_at
           )
           ORDER BY COALESCE(c.display_order, 9999), dwi.created_at
         ) AS work_items
         FROM demo_work_items dwi
         LEFT JOIN demo_work_catalog c ON c.id = dwi.catalog_item_id
         WHERE dwi.demo_id = dr.id
           AND dwi.archived_at IS NULL
       ) work ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(
           json_build_object(
             'id', dn.id,
             'type', dn.note_type,
             'body', dn.body,
             'createdAt', dn.created_at
           )
           ORDER BY dn.created_at
         ) AS notes
         FROM demo_notes dn
         WHERE dn.demo_id = dr.id
           AND dn.is_active = true
       ) notes ON true
       LEFT JOIN LATERAL (
         SELECT count(*) FILTER (WHERE ds.status <> 'complete') AS incomplete_count
         FROM demo_sublets ds
         WHERE ds.demo_id = dr.id
           AND ds.archived_at IS NULL
       ) subsum ON true
       LEFT JOIN LATERAL (
         SELECT ds.id, ds.sublet_type, ds.status, ds.scheduled_at
         FROM demo_sublets ds
         WHERE ds.demo_id = dr.id
           AND ds.archived_at IS NULL
         ORDER BY
           CASE ds.status WHEN 'required' THEN 1 WHEN 'scheduled' THEN 2 ELSE 3 END,
           ds.created_at
         LIMIT 1
       ) sub ON true
       WHERE dr.dealership_id = $1
         AND dr.archived_at IS NULL
         AND dr.scheduled_at >= (
           date_trunc('day', current_timestamp AT TIME ZONE $2) AT TIME ZONE $2
         )
       ORDER BY dr.scheduled_at, dr.id`,
      [store.id, store.timezone],
    );

    const kpiResult = await client.query(
      `SELECT *
       FROM kpi_periods
       WHERE dealership_id = $1
         AND archived_at IS NULL
         AND status = 'published'
       ORDER BY
         period_end DESC,
         period_start DESC,
         updated_at DESC
       LIMIT 1`,
      [store.id],
    );

    const noticeResult = await client.query(
      `SELECT n.*,
              EXISTS (
                SELECT 1 FROM notice_images ni WHERE ni.notice_id = n.id
              ) AS has_image,
              (SELECT ni.updated_at FROM notice_images ni WHERE ni.notice_id = n.id) AS image_version
       FROM notices n
       WHERE n.is_active = true
         AND n.archived_at IS NULL
         AND (current_timestamp AT TIME ZONE $2)::date BETWEEN n.start_date AND n.end_date
         AND (
           n.audience_scope = 'corporate'
           OR (n.audience_scope = 'dealership' AND n.dealership_id = $1)
           OR (
             n.audience_scope = 'selected'
             AND EXISTS (
               SELECT 1
               FROM notice_dealership_targets ndt
               WHERE ndt.notice_id = n.id
                 AND ndt.dealership_id = $1
             )
           )
         )
       ORDER BY n.priority ASC, n.start_date ASC, n.created_at ASC`,
      [store.id, store.timezone],
    );

    const catalogResult = await client.query(
      `SELECT id, code, display_name, category, default_assigned, is_system, display_order
       FROM demo_work_catalog
       WHERE is_active = true
         AND (dealership_id IS NULL OR dealership_id = $1)
       ORDER BY category, display_order, display_name`,
      [store.id],
    );

    await client.query("COMMIT");

    const demos = demoResult.rows.map((row) => {
      const workItems = Array.isArray(row.work_items) ? row.work_items : [];
      const notes = Array.isArray(row.notes) ? row.notes : [];
      const detailerWork = workItems.filter((item) => item.category === "detail" || item.category === "protection");
      const progress = detailProgress({
        assignedCount: detailerWork.length,
        completedCount: detailerWork.filter((item) => item.status === "complete").length,
        claimedAt: row.detail_claimed_at,
        lastResetAt: row.last_detail_reset_at,
      });
      const detailWorkStatus = aggregateWorkStatus(workItems, "detail");
      const detail = progress.status === "in-progress" && detailWorkStatus === "not-started"
        ? "in-progress"
        : detailWorkStatus;
      const protection = aggregateWorkStatus(workItems, "protection");
      const blocker = [...notes].reverse().find((note) => note.type === "blocker")?.body;
      const stage = deriveStage({
        pdiStatus: row.pdi_status,
        detailStatus: progress.status,
        protectionStatus: protection,
        incompleteSublets: Number(row.incomplete_sublet_count || 0),
        pdiTech: row.pdi_tech,
      });

      return {
        id: row.id,
        scheduledAt: row.scheduled_at,
        customer: row.customer_name,
        unit: row.unit_description,
        stockNumber: row.stock_number,
        vinLast6: row.vin_last6,
        demoTech: row.demo_tech,
        demoTechEmployeeId: row.demo_tech_employee_id,
        pdiTechEmployeeId: row.pdi_tech_employee_id,
        pdiTech: row.pdi_tech,
        pdiStatus: row.pdi_status,
        detailStatus: progress.status,
        detailClaimedAt: progress.claimed ? row.detail_claimed_at : undefined,
        workItems,
        notes,
        stage,
        // Compatibility rollups for the current TV grid. These values now come
        // from the new workflow model rather than legacy database columns.
        service: row.pdi_status,
        detail,
        protection,
        blocker: blocker || undefined,
        sublet: row.sublet_id
          ? {
              id: row.sublet_id,
              type: row.sublet_type,
              status: row.sublet_status,
              scheduledAt: row.sublet_scheduled_at || undefined,
            }
          : undefined,
      };
    });

    const notices = noticeResult.rows.map((row) => ({
      id: row.id,
      startDate: row.start_date,
      endDate: row.end_date,
      label: row.label || undefined,
      title: row.title,
      richTextHtml: sanitizeHtml(row.rich_text_html, {
        allowedTags: allowedNoticeTags,
        allowedAttributes: {},
      }),
      displaySeconds: row.display_seconds || undefined,
      audienceScope: row.audience_scope,
      imageLayout: row.image_layout || "text",
      imageFit: row.image_fit || "contain",
      imageUrl: row.has_image ? noticeImageUrl(row.id, row.image_version) : undefined,
    }));

    const kpiRow = kpiResult.rows[0];
    const kpi = kpiRow
      ? {
          id: kpiRow.id,
          periodStart: kpiRow.period_start,
          periodEnd: kpiRow.period_end,
          workDaysInMonth: kpiRow.total_workdays,
          workDaysRemaining: kpiRow.workdays_remaining,
          scheduledTechs: Number(kpiRow.scheduled_techs ?? 0),
          averageBillingRate: Number(kpiRow.average_billing_rate ?? 0),
          service: {
            actualGp: Number(kpiRow.service_gp_actual),
            budgetGp: Number(kpiRow.service_gp_budget),
          },
          parts: {
            actualGp: Number(kpiRow.parts_gp_actual),
            budgetGp: Number(kpiRow.parts_gp_budget),
          },
          shopEfficiency: {
            percent: Number(kpiRow.shop_efficiency_percent ?? 0),
          },
          status: kpiRow.status,
        }
      : null;

    return {
      dealership: {
        code: store.code,
        name: store.name,
        timezone: store.timezone,
      },
      settings: {
        defaultLayout: store.default_layout,
        boardFirstPageSeconds: store.board_first_page_seconds,
        boardOtherPageSeconds: store.board_other_page_seconds,
        noticeDisplaySeconds: store.notice_display_seconds,
        kpisEnabled: store.kpis_enabled,
        noticesEnabled: store.notices_enabled,
      },
      demos,
      workCatalog: catalogResult.rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.display_name,
        category: row.category,
        defaultAssigned: row.default_assigned,
        isSystem: row.is_system,
        displayOrder: row.display_order,
      })),
      kpi,
      notices,
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback failure; original error is more useful.
    }
    throw error;
  } finally {
    client.release();
  }
}


function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function readJsonBody(req, maxBytes = 131072) {
  let size = 0;
  const chunks = [];

  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw httpError(413, "Request body is too large", "BODY_TOO_LARGE");
    chunks.push(chunk);
  }

  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw httpError(400, "Invalid JSON body", "INVALID_JSON");
  }
}

async function readRawBody(req, maxBytes = 5 * 1024 * 1024) {
  let size = 0;
  const chunks = [];

  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw httpError(413, "Image must be 5 MB or smaller", "IMAGE_TOO_LARGE");
    chunks.push(chunk);
  }

  const body = Buffer.concat(chunks);
  if (body.length === 0) throw httpError(400, "Image file is empty", "IMAGE_REQUIRED");
  return body;
}

async function requireStaffIdentity(req) {
  const payload = await verifyStaffToken(req);
  const identity = await loadStaffIdentity(payload);
  if (!identity) throw httpError(403, "Demo Board access has not been granted", "NOT_AUTHORIZED");
  return identity;
}

async function validateProtectionCatalogIds(client, dealershipId, catalogIds) {
  const uniqueIds = [...new Set((Array.isArray(catalogIds) ? catalogIds : []).filter((value) => typeof value === "string"))];
  if (uniqueIds.length === 0) return [];

  const result = await client.query(
    `SELECT id, display_name, category
     FROM demo_work_catalog
     WHERE id = ANY($1::uuid[])
       AND category = 'protection'
       AND is_active = true
       AND (dealership_id IS NULL OR dealership_id = $2)`,
    [uniqueIds, dealershipId],
  );

  if (result.rowCount !== uniqueIds.length) {
    throw httpError(400, "One or more Protection products are invalid", "INVALID_PROTECTION");
  }
  return result.rows;
}

async function syncProtectionAssignments(client, demoId, dealershipId, actorUserId, catalogIds) {
  const selected = await validateProtectionCatalogIds(client, dealershipId, catalogIds);
  const selectedIds = selected.map((item) => item.id);

  const currentResult = await client.query(
    `SELECT id, catalog_item_id, display_name_snapshot
     FROM demo_work_items
     WHERE demo_id = $1
       AND category_snapshot = 'protection'
       AND archived_at IS NULL
     FOR UPDATE`,
    [demoId],
  );

  for (const current of currentResult.rows) {
    if (!selectedIds.includes(current.catalog_item_id)) {
      await client.query(
        `UPDATE demo_work_items
         SET archived_at = now(),
             archived_by = $2,
             updated_by = $2
         WHERE id = $1`,
        [current.id, actorUserId],
      );
      await writeActivity(client, demoId, actorUserId, "work-item-unassigned", "protection", current.display_name_snapshot, null);
    }
  }

  const activeIds = new Set(
    currentResult.rows
      .filter((current) => selectedIds.includes(current.catalog_item_id))
      .map((current) => current.catalog_item_id),
  );

  for (const item of selected) {
    if (activeIds.has(item.id)) continue;
    await client.query(
      `INSERT INTO demo_work_items
         (demo_id, catalog_item_id, display_name_snapshot, category_snapshot, status,
          assigned_by, created_by, updated_by)
       VALUES ($1, $2, $3, 'protection', 'not-started', $4, $4, $4)`,
      [demoId, item.id, item.display_name, actorUserId],
    );
    await writeActivity(client, demoId, actorUserId, "work-item-assigned", "protection", null, item.display_name);
  }
}

async function ensureDefaultDetailItems(client, demoId, dealershipId, actorUserId) {
  const result = await client.query(
    `SELECT id, display_name, category
     FROM demo_work_catalog
     WHERE category = 'detail'
       AND default_assigned = true
       AND is_active = true
       AND (dealership_id IS NULL OR dealership_id = $1)
     ORDER BY display_order, display_name`,
    [dealershipId],
  );

  for (const item of result.rows) {
    await client.query(
      `INSERT INTO demo_work_items
         (demo_id, catalog_item_id, display_name_snapshot, category_snapshot, status,
          assigned_by, created_by, updated_by)
       SELECT $1, $2, $3, 'detail', 'not-started', $4, $4, $4
       WHERE NOT EXISTS (
         SELECT 1
         FROM demo_work_items
         WHERE demo_id = $1
           AND catalog_item_id = $2
           AND archived_at IS NULL
       )`,
      [demoId, item.id, item.display_name, actorUserId],
    );
  }
}

function validateDemoPayload(body) {
  const scheduledAt = new Date(body.scheduledAt);
  const customer = typeof body.customer === "string" ? body.customer.trim() : "";
  const unit = typeof body.unit === "string" ? body.unit.trim() : "";
  const stockNumber = typeof body.stockNumber === "string" ? body.stockNumber.trim() : "";
  const vinLast6 = typeof body.vinLast6 === "string" ? body.vinLast6.trim().toUpperCase() : "";
  const pdiStatus = body.pdiStatus;

  if (Number.isNaN(scheduledAt.getTime())) throw httpError(400, "A valid Demo date/time is required", "INVALID_SCHEDULE");
  if (!customer) throw httpError(400, "Customer is required", "CUSTOMER_REQUIRED");
  if (!unit) throw httpError(400, "Unit is required", "UNIT_REQUIRED");
  if (!stockNumber) throw httpError(400, "Stock number is required", "STOCK_REQUIRED");
  if (!["not-started", "in-progress", "complete"].includes(pdiStatus)) {
    throw httpError(400, "Invalid PDI status", "INVALID_PDI_STATUS");
  }

  return {
    scheduledAt,
    customer,
    unit,
    stockNumber,
    vinLast6,
    pdiStatus,
    demoTech: typeof body.demoTech === "string" ? body.demoTech.trim() : "—",
    pdiTech: typeof body.pdiTech === "string" ? body.pdiTech.trim() : "—",
    demoTechEmployeeId: body.demoTechEmployeeId,
    pdiTechEmployeeId: body.pdiTechEmployeeId,
    protectionCatalogIds: Array.isArray(body.protectionCatalogIds) ? body.protectionCatalogIds : [],
    sublet: body.sublet && typeof body.sublet === "object" ? body.sublet : null,
    notesToAdd: Array.isArray(body.notesToAdd) ? body.notesToAdd : [],
    notesToRemove: validateNoteIdsToRemove(body.notesToRemove),
  };
}

function normalizeScheduledDate(value) {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw httpError(400, "Scheduled Sublet date must be YYYY-MM-DD", "INVALID_SUBLET_DATE");
  }
  return value;
}

async function saveSubletFromAdmin(client, demoId, actorUserId, sublet) {
  const currentResult = await client.query(
    `SELECT id, sublet_type, status, scheduled_at
     FROM demo_sublets
     WHERE demo_id = $1
       AND archived_at IS NULL
     ORDER BY created_at
     FOR UPDATE`,
    [demoId],
  );

  if (!sublet || !String(sublet.type || "").trim()) {
    for (const current of currentResult.rows) {
      await client.query(
        `UPDATE demo_sublets
         SET archived_at = now(), archived_by = $2, updated_by = $2
         WHERE id = $1`,
        [current.id, actorUserId],
      );
    }
    return;
  }

  const type = String(sublet.type).trim();
  const status = ["required", "scheduled", "complete"].includes(sublet.status) ? sublet.status : "required";
  const scheduledDate = normalizeScheduledDate(sublet.scheduledDate);
  const current = currentResult.rows[0];

  if (current) {
    await client.query(
      `UPDATE demo_sublets
       SET sublet_type = $2,
           status = $3,
           scheduled_at = CASE
             WHEN $3 = 'required' THEN NULL
             WHEN $4::text IS NOT NULL THEN (($4::date + time '12:00') AT TIME ZONE 'UTC')
             ELSE scheduled_at
           END,
           updated_by = $5
       WHERE id = $1`,
      [current.id, type, status, scheduledDate, actorUserId],
    );
    for (const extra of currentResult.rows.slice(1)) {
      await client.query(
        `UPDATE demo_sublets SET archived_at = now(), archived_by = $2, updated_by = $2 WHERE id = $1`,
        [extra.id, actorUserId],
      );
    }
  } else {
    await client.query(
      `INSERT INTO demo_sublets
         (demo_id, sublet_type, status, scheduled_at, created_by, updated_by)
       VALUES (
         $1,
         $2,
         $3,
         CASE
           WHEN $3 = 'required' OR $4::text IS NULL THEN NULL
           ELSE (($4::date + time '12:00') AT TIME ZONE 'UTC')
         END,
         $5,
         $5
       )`,
      [demoId, type, status, scheduledDate, actorUserId],
    );
  }
}

async function insertNotes(client, demoId, actorUserId, notes) {
  for (const note of notes) {
    const type = note?.type === "blocker" ? "blocker" : "note";
    const body = typeof note?.body === "string" ? note.body.trim() : "";
    if (!body) continue;
    await client.query(
      `INSERT INTO demo_notes
         (demo_id, note_type, body, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4)`,
      [demoId, type, body, actorUserId],
    );
    await writeActivity(client, demoId, actorUserId, "note-added", type, null, body);
  }
}


function normalizeNoticeDate(value, fieldName) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw httpError(400, `${fieldName} must be a valid date`, "INVALID_NOTICE_DATE");
  }
  return value;
}

function noticeHtmlFromText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw httpError(400, "Notice message is required", "NOTICE_MESSAGE_REQUIRED");

  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  return escaped
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function noticeTextFromHtml(value) {
  const html = typeof value === "string" ? value : "";
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n");
  return sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function dateOnlyString(value) {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function canManageCorporateNotices(identity) {
  return identity.globalRole === "corporate" || identity.globalRole === "system-admin";
}

function validateNoticePayload(body) {
  const audienceScope = ["dealership", "selected", "corporate"].includes(body.audienceScope)
    ? body.audienceScope
    : "dealership";
  const dealershipCode = typeof body.dealershipCode === "string"
    ? body.dealershipCode.trim().toUpperCase()
    : DEFAULT_DEALERSHIP_CODE;
  const startDate = normalizeNoticeDate(body.startDate, "Start date");
  const endDate = normalizeNoticeDate(body.endDate, "End date");
  if (endDate < startDate) {
    throw httpError(400, "End date cannot be before the start date", "INVALID_NOTICE_DATE_RANGE");
  }

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 160) : "";
  if (!title) throw httpError(400, "Notice headline is required", "NOTICE_TITLE_REQUIRED");

  const imageLayout = ["text", "image-text", "image-only"].includes(body.imageLayout)
    ? body.imageLayout
    : "text";
  const imageFit = ["contain", "cover"].includes(body.imageFit)
    ? body.imageFit
    : "contain";

  const bodyText = typeof body.bodyText === "string" ? body.bodyText.trim() : "";
  if (!bodyText && imageLayout !== "image-only") {
    throw httpError(400, "Notice message is required", "NOTICE_MESSAGE_REQUIRED");
  }
  const richTextHtml = bodyText ? noticeHtmlFromText(bodyText) : "";

  const displaySeconds = Number(body.displaySeconds ?? 12);
  if (!Number.isInteger(displaySeconds) || displaySeconds < 5 || displaySeconds > 120) {
    throw httpError(400, "Display time must be between 5 and 120 seconds", "INVALID_NOTICE_DURATION");
  }

  const targetDealershipCodes = Array.isArray(body.targetDealershipCodes)
    ? [...new Set(body.targetDealershipCodes
        .filter((value) => typeof value === "string")
        .map((value) => value.trim().toUpperCase())
        .filter(Boolean))]
    : [];

  return {
    audienceScope,
    dealershipCode,
    targetDealershipCodes,
    startDate,
    endDate,
    label,
    title,
    bodyText,
    richTextHtml,
    displaySeconds,
    isActive: body.isActive !== false,
    imageLayout,
    imageFit,
  };
}

async function resolveNoticeAudience(client, identity, values) {
  const corporate = canManageCorporateNotices(identity);

  if (values.audienceScope === "corporate") {
    if (!corporate) throw httpError(403, "Only Corporate can create company-wide Notices", "FORBIDDEN");
    return { dealershipId: null, targetDealershipIds: [] };
  }

  if (values.audienceScope === "selected") {
    if (!corporate) throw httpError(403, "Only Corporate can target multiple dealerships", "FORBIDDEN");
    if (values.targetDealershipCodes.length === 0) {
      throw httpError(400, "Select at least one dealership", "NOTICE_TARGET_REQUIRED");
    }

    const targetResult = await client.query(
      `SELECT id, code
       FROM dealerships
       WHERE is_active = true
         AND code = ANY($1::text[])`,
      [values.targetDealershipCodes],
    );
    if (targetResult.rowCount !== values.targetDealershipCodes.length) {
      throw httpError(400, "One or more selected dealerships are invalid", "INVALID_NOTICE_TARGET");
    }
    return {
      dealershipId: null,
      targetDealershipIds: targetResult.rows.map((row) => row.id),
    };
  }

  const access = identity.dealerships.find((item) => item.code === values.dealershipCode);
  if (!access || !access.permissions?.manageNotices) {
    throw httpError(403, "You cannot manage Notices for this dealership", "FORBIDDEN");
  }

  return { dealershipId: access.id, targetDealershipIds: [] };
}

function requireExistingNoticePermission(identity, notice) {
  if (canManageCorporateNotices(identity)) return;

  if (notice.audience_scope !== "dealership" || !notice.dealership_id) {
    throw httpError(403, "This Notice can only be changed by Corporate", "FORBIDDEN");
  }

  requireDealershipPermission(identity, notice.dealership_id, "manageNotices");
}

async function replaceNoticeTargets(client, noticeId, targetDealershipIds, actorUserId) {
  await client.query("DELETE FROM notice_dealership_targets WHERE notice_id = $1", [noticeId]);

  for (const dealershipId of targetDealershipIds) {
    await client.query(
      `INSERT INTO notice_dealership_targets (notice_id, dealership_id, created_by)
       VALUES ($1, $2, $3)`,
      [noticeId, dealershipId, actorUserId],
    );
  }
}

function normalizeKpiNumber(value, fieldName, { integer = false, nullable = false } = {}) {
  if (value == null || value === "") {
    if (nullable) return null;
    throw httpError(400, `${fieldName} is required`, "INVALID_KPI_VALUE");
  }

  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || (integer && !Number.isInteger(number))) {
    throw httpError(
      400,
      `${fieldName} must be a non-negative ${integer ? "whole number" : "number"}`,
      "INVALID_KPI_VALUE",
    );
  }

  return number;
}

function validateKpiPayload(body) {
  const dealershipCode = typeof body.dealershipCode === "string"
    ? body.dealershipCode.trim().toUpperCase()
    : DEFAULT_DEALERSHIP_CODE;
  const periodStart = normalizeNoticeDate(body.periodStart, "Period start");
  const periodEnd = normalizeNoticeDate(body.periodEnd, "Period end");
  if (periodEnd < periodStart) {
    throw httpError(400, "Period end cannot be before period start", "INVALID_KPI_PERIOD");
  }

  const totalWorkdays = normalizeKpiNumber(body.totalWorkdays, "Total workdays", { integer: true, nullable: true });
  const workdaysRemaining = normalizeKpiNumber(body.workdaysRemaining, "Workdays remaining", { integer: true, nullable: true });
  if (totalWorkdays != null && workdaysRemaining != null && workdaysRemaining > totalWorkdays) {
    throw httpError(400, "Workdays remaining cannot exceed total workdays", "INVALID_KPI_WORKDAYS");
  }

  const status = body.status === "published" ? "published" : "draft";

  return {
    dealershipCode,
    periodStart,
    periodEnd,
    serviceGpActual: normalizeKpiNumber(body.serviceGpActual, "Service GP actual"),
    serviceGpBudget: normalizeKpiNumber(body.serviceGpBudget, "Service GP budget"),
    partsGpActual: normalizeKpiNumber(body.partsGpActual, "Parts GP actual"),
    partsGpBudget: normalizeKpiNumber(body.partsGpBudget, "Parts GP budget"),
    totalWorkdays,
    workdaysRemaining,
    scheduledTechs: normalizeKpiNumber(body.scheduledTechs, "Scheduled techs", { nullable: true }),
    averageBillingRate: normalizeKpiNumber(body.averageBillingRate, "Average billing rate", { nullable: true }),
    shopEfficiencyPercent: normalizeKpiNumber(body.shopEfficiencyPercent, "Shop efficiency", { nullable: true }),
    status,
    notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 4000) : "",
  };
}

function kpiRowToJson(row) {
  return {
    id: row.id,
    periodStart: dateOnlyString(row.period_start),
    periodEnd: dateOnlyString(row.period_end),
    serviceGpActual: Number(row.service_gp_actual || 0),
    serviceGpBudget: Number(row.service_gp_budget || 0),
    partsGpActual: Number(row.parts_gp_actual || 0),
    partsGpBudget: Number(row.parts_gp_budget || 0),
    totalWorkdays: row.total_workdays == null ? null : Number(row.total_workdays),
    workdaysRemaining: row.workdays_remaining == null ? null : Number(row.workdays_remaining),
    scheduledTechs: row.scheduled_techs == null ? null : Number(row.scheduled_techs),
    averageBillingRate: row.average_billing_rate == null ? null : Number(row.average_billing_rate),
    shopEfficiencyPercent: row.shop_efficiency_percent == null ? null : Number(row.shop_efficiency_percent),
    status: row.status,
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sendStaffError(res, error) {
  const status = Number(error?.status) || (
    error?.code === "AUTH_REQUIRED" || error?.code === "INVALID_TOKEN" ? 401
      : error?.code === "NOT_AUTHORIZED" || error?.code === "FORBIDDEN" ? 403
        : error?.code === "AUTH_NOT_CONFIGURED" || error?.code === "STAFF_DATABASE_NOT_CONFIGURED" ? 503
          : 500
  );

  if (status >= 500) console.error("Staff write request failed", error);
  sendJson(res, status, {
    error: status >= 500 ? "Unable to save the change" : error.message,
    code: error?.code || "STAFF_WRITE_FAILED",
  });
}

const server = http.createServer(async (req, res) => {
  if (!setCors(req, res)) {
    sendJson(res, 403, { error: "Origin not allowed" });
    return;
  }

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  invalidateDisplayOnWrite(req, res, bootstrapCache, noticeImageCache);

  if (req.method === "GET" && url.pathname === "/health") {
    if (!pool) {
      sendJson(res, 503, { ok: false, databaseConfigured: false });
      return;
    }

    try {
      await pool.query("SELECT 1");
      sendJson(res, 200, { ok: true, databaseConfigured: true });
    } catch (error) {
      console.error("Health check failed", error);
      sendJson(res, 503, { ok: false, databaseConfigured: true });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/staff/me") {
    let payload;

    try {
      payload = await verifyStaffToken(req);
    } catch (error) {
      if (error?.code === "AUTH_REQUIRED") {
        sendJson(res, 401, { error: "Authentication required", code: error.code });
        return;
      }
      if (error?.code === "AUTH_NOT_CONFIGURED") {
        console.error("Staff auth is not configured", error);
        sendJson(res, 503, { error: "Staff authentication is not configured", code: error.code });
        return;
      }

      console.error("Staff token verification failed", error);
      sendJson(res, 401, { error: "Invalid or expired authentication", code: "INVALID_AUTH" });
      return;
    }

    try {
      const identity = await loadStaffIdentity(payload);

      if (!identity) {
        sendJson(res, 403, {
          error: "Your sign-in is valid, but this account has not been granted Demo Board access.",
          code: "NOT_AUTHORIZED",
        });
        return;
      }

      sendJson(res, 200, identity);
    } catch (error) {
      if (error?.code === "STAFF_DATABASE_NOT_CONFIGURED") {
        console.error("Staff database is not configured", error);
        sendJson(res, 503, { error: "Staff database is not configured", code: error.code });
        return;
      }

      console.error("Staff identity database lookup failed", error);
      sendJson(res, 503, {
        error: "Staff access data is temporarily unavailable",
        code: "STAFF_DATABASE_UNAVAILABLE",
      });
    }
    return;
  }


  if (req.method === "GET" && url.pathname === "/api/staff/bootstrap") {
    try {
      const identity = await requireStaffIdentity(req);
      const code = dealershipCodeFromUrl(url);
      const access = identity.dealerships.find((item) => item.code === code);
      if (!access || !access.permissions.shop) throw httpError(403, "You do not have access to this dealership", "FORBIDDEN");
      const data = await bootstrapCache.get(code, () => loadBootstrap(code));
      if (!data) throw httpError(404, "Dealership not found", "DEALERSHIP_NOT_FOUND");
      sendJson(res, 200, data);
    } catch (error) { sendStaffError(res, error); }
    return;
  }

  const storeSettingsMatch = /^\/api\/staff\/stores(?:\/([^/]+))?$/.exec(url.pathname);
  if (storeSettingsMatch && ["GET", "POST", "PATCH"].includes(req.method)) {
    try {
      const identity = await requireStaffIdentity(req);
      if (req.method === "GET" && !storeSettingsMatch[1]) {
        const stores = await listStoreSettings({ pool: staffPool, identity, dealershipCode: dealershipCodeFromUrl(url) });
        sendJson(res, 200, { stores });
      } else if ((req.method === "POST" && !storeSettingsMatch[1]) || (req.method === "PATCH" && storeSettingsMatch[1])) {
        const body = await readJsonBody(req);
        const result = await saveStoreSettings({ pool: staffPool, identity, storeId: storeSettingsMatch[1], body });
        sendJson(res, req.method === "POST" ? 201 : 200, result);
      } else sendJson(res, 405, { error: "Method not allowed" });
    } catch (error) { sendStaffError(res, error); }
    return;
  }

  const userAccessMatch = /^\/api\/staff\/users(?:\/([^/]+))?$/.exec(url.pathname);
  if (userAccessMatch && ["GET", "POST", "PATCH"].includes(req.method)) {
    try {
      const identity = await requireStaffIdentity(req);
      const body = req.method === "GET" ? {} : await readJsonBody(req);
      const requested = req.method === "GET" ? url.searchParams.get("dealership") : body?.dealershipCode;
      const dealershipCode = typeof requested === "string" ? requested.trim().toUpperCase() : "";
      if (!/^[A-Z0-9-]{2,16}$/.test(dealershipCode)) throw httpError(400, "Select a dealership", "INVALID_DEALERSHIP");
      if (req.method === "GET" && !userAccessMatch[1]) {
        const users = await listStoreUsers({ pool: staffPool, identity, dealershipCode });
        sendJson(res, 200, { users });
      } else if ((req.method === "POST" && !userAccessMatch[1]) || (req.method === "PATCH" && userAccessMatch[1])) {
        const result = await saveStoreUser({ pool: staffPool, identity, dealershipCode, userId: userAccessMatch[1], body });
        sendJson(res, req.method === "POST" ? 201 : 200, result);
      } else sendJson(res, 405, { error: "Method not allowed" });
    } catch (error) { sendStaffError(res, error); }
    return;
  }

  const technicianMatch = /^\/api\/staff\/technicians(?:\/([^/]+))?$/.exec(url.pathname);
  if (technicianMatch && ["GET", "POST", "PATCH"].includes(req.method)) {
    try {
      const identity = await requireStaffIdentity(req);
      const body = req.method === "GET" ? {} : await readJsonBody(req);
      const dealershipCode = dealershipCodeFromUrl(new URL(
        `/?dealership=${encodeURIComponent(body.dealershipCode ?? url.searchParams.get("dealership") ?? DEFAULT_DEALERSHIP_CODE)}`,
        "http://localhost",
      ));
      if (!dealershipCode) throw httpError(400, "Invalid dealership", "INVALID_DEALERSHIP");
      if (req.method === "GET" && !technicianMatch[1]) {
        const technicians = await listTechnicians({ pool: staffPool, identity, dealershipCode });
        sendJson(res, 200, { technicians });
      } else if ((req.method === "POST" && !technicianMatch[1]) || (req.method === "PATCH" && technicianMatch[1])) {
        const result = await saveTechnician({ pool: staffPool, identity, dealershipCode, technicianId: technicianMatch[1], body });
        sendJson(res, req.method === "POST" ? 201 : 200, result);
      } else {
        sendJson(res, 405, { error: "Method not allowed" });
      }
    } catch (error) { sendStaffError(res, error); }
    return;
  }

  const pdiMatch = /^\/api\/staff\/demos\/([^/]+)\/pdi$/.exec(url.pathname);
  if (req.method === "PATCH" && pdiMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const status = body.status;
      if (!["not-started", "in-progress", "complete"].includes(status)) {
        throw httpError(400, "Invalid PDI status", "INVALID_PDI_STATUS");
      }

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, pdiMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "updatePdi");

      await client.query(
        `UPDATE demo_records
         SET pdi_status = $2,
             service_status = $2,
             updated_by = $3
         WHERE id = $1`,
        [demo.id, status, identity.id],
      );
      await writeActivity(client, demo.id, identity.id, "pdi-status-changed", "pdi_status", demo.pdi_status, status);
      await client.query("COMMIT");
      sendJson(res, 200, { ok: true, status });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const detailMatch = /^\/api\/staff\/demos\/([^/]+)\/detail$/.exec(url.pathname);
  if (req.method === "PATCH" && detailMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const status = body.status;
      if (!["not-started", "in-progress"].includes(status)) {
        throw httpError(400, "Detail can only be claimed In Detail or reset to Not Started", "INVALID_DETAIL_STATUS");
      }

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, detailMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "updateDetail");

      await client.query(
        `UPDATE demo_records
         SET detail_status = $2,
             detail_claimed_by = CASE WHEN $2 = 'in-progress' THEN $3::uuid ELSE NULL END,
             detail_claimed_at = CASE WHEN $2 = 'in-progress' THEN now() ELSE NULL END,
             updated_by = $3
         WHERE id = $1`,
        [demo.id, status, identity.id],
      );

      await writeActivity(
        client,
        demo.id,
        identity.id,
        status === "in-progress" ? "detail-claimed" : "detail-unclaimed",
        "detail_status",
        demo.detail_status,
        status,
      );

      await client.query("COMMIT");
      sendJson(res, 200, { ok: true, status });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const workItemMatch = /^\/api\/staff\/demos\/([^/]+)\/work-items\/([^/]+)$/.exec(url.pathname);
  if (req.method === "PATCH" && workItemMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const status = body.status;
      if (!["not-started", "complete"].includes(status)) {
        throw httpError(400, "Invalid work item status", "INVALID_WORK_STATUS");
      }

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, workItemMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "updateWorkItems");

      const itemResult = await client.query(
        `SELECT id, status, display_name_snapshot
         FROM demo_work_items
         WHERE demo_id = $1
           AND catalog_item_id = $2
           AND archived_at IS NULL
         FOR UPDATE`,
        [demo.id, workItemMatch[2]],
      );
      if (itemResult.rowCount === 0) throw httpError(404, "Work item not found", "WORK_ITEM_NOT_FOUND");
      const item = itemResult.rows[0];

      await client.query(
        `UPDATE demo_work_items
         SET status = $2,
             completed_at = CASE WHEN $2 = 'complete' THEN now() ELSE NULL END,
             completed_by = CASE WHEN $2 = 'complete' THEN $3::uuid ELSE NULL END,
             updated_by = $3
         WHERE id = $1`,
        [item.id, status, identity.id],
      );
      await writeActivity(client, demo.id, identity.id, "work-item-status-changed", item.display_name_snapshot, item.status, status);
      const detailStatus = await syncDetailStatusFromWork(client, demo.id, identity.id, {
        resetClaimIfNoCompletedWork: item.status === "complete" && status === "not-started",
      });
      await client.query("COMMIT");
      sendJson(res, 200, { ok: true, status, detailStatus });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const noteMatch = /^\/api\/staff\/demos\/([^/]+)\/notes$/.exec(url.pathname);
  if (req.method === "POST" && noteMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const noteType = body.type === "blocker" ? "blocker" : "note";
      const noteBody = typeof body.body === "string" ? body.body.trim() : "";
      if (!noteBody) throw httpError(400, "Note text is required", "NOTE_REQUIRED");

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, noteMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "addNotesAndBlockers");

      const insert = await client.query(
        `INSERT INTO demo_notes
           (demo_id, note_type, body, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $4)
         RETURNING id, note_type, body, created_at`,
        [demo.id, noteType, noteBody, identity.id],
      );
      await writeActivity(client, demo.id, identity.id, "note-added", noteType, null, noteBody);
      await client.query("COMMIT");
      sendJson(res, 201, {
        ok: true,
        note: {
          id: insert.rows[0].id,
          type: insert.rows[0].note_type,
          body: insert.rows[0].body,
          createdAt: insert.rows[0].created_at,
        },
      });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const resolveNoteMatch = /^\/api\/staff\/demos\/([^/]+)\/notes\/([^/]+)\/resolve$/.exec(url.pathname);
  if (req.method === "PATCH" && resolveNoteMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, resolveNoteMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "addNotesAndBlockers");

      const noteResult = await client.query(
        `UPDATE demo_notes
         SET is_active = false,
             resolved_at = now(),
             resolved_by = $3,
             updated_by = $3
         WHERE id = $2
           AND demo_id = $1
           AND is_active = true
         RETURNING note_type, body`,
        [demo.id, resolveNoteMatch[2], identity.id],
      );
      if (noteResult.rowCount === 0) throw httpError(404, "Active note or blocker not found", "NOTE_NOT_FOUND");
      await writeActivity(client, demo.id, identity.id, "note-resolved", noteResult.rows[0].note_type, noteResult.rows[0].body, null);
      await client.query("COMMIT");
      sendJson(res, 200, { ok: true });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const subletStatusMatch = /^\/api\/staff\/demos\/([^/]+)\/sublets\/([^/]+)$/.exec(url.pathname);
  if (req.method === "PATCH" && subletStatusMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const status = body.status;
      if (!["required", "scheduled", "complete"].includes(status)) {
        throw httpError(400, "Invalid Sublet status", "INVALID_SUBLET_STATUS");
      }
      const scheduledDate = normalizeScheduledDate(body.scheduledDate);

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, subletStatusMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "updateSublets");

      const result = await client.query(
        `UPDATE demo_sublets
         SET status = $3,
             scheduled_at = CASE
               WHEN $3 = 'required' THEN NULL
               WHEN $4::text IS NOT NULL THEN (($4::date + time '12:00') AT TIME ZONE 'UTC')
               ELSE scheduled_at
             END,
             updated_by = $5
         WHERE id = $2
           AND demo_id = $1
           AND archived_at IS NULL
         RETURNING sublet_type, status, scheduled_at`,
        [demo.id, subletStatusMatch[2], status, scheduledDate, identity.id],
      );
      if (result.rowCount === 0) throw httpError(404, "Sublet not found", "SUBLET_NOT_FOUND");
      await writeActivity(client, demo.id, identity.id, "sublet-status-changed", result.rows[0].sublet_type, null, status);
      await client.query("COMMIT");
      sendJson(res, 200, { ok: true, status });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/staff/demos") {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const values = validateDemoPayload(body);
      const dealershipCode = typeof body.dealershipCode === "string" ? body.dealershipCode.toUpperCase() : DEFAULT_DEALERSHIP_CODE;
      if (values.notesToRemove.length) throw httpError(400, "New Demos have no saved notes to remove", "INVALID_NOTE_IDS");
      const access = identity.dealerships.find((item) => item.code === dealershipCode);
      if (!access || !access.permissions.manageDemos) throw httpError(403, "You cannot create Demos for this dealership", "FORBIDDEN");
      values.vinLast6 = validateVinSuffix(values.vinLast6);

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demoTech = await resolveTechnician(client, access.id, values.demoTech, values.demoTechEmployeeId);
      const pdiTech = await resolveTechnician(client, access.id, values.pdiTech, values.pdiTechEmployeeId);
      await validateProtectionCatalogIds(client, access.id, values.protectionCatalogIds);

      const created = await client.query(
        `INSERT INTO demo_records
           (dealership_id, scheduled_at, customer_name, unit_description, stock_number, vin_last6,
            demo_tech_employee_id, pdi_tech_employee_id, demo_tech_name_snapshot, pdi_tech_name_snapshot,
            pdi_status, service_status, clean_status, propak_status, stage, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,'not-started',
                 CASE WHEN cardinality($12::uuid[]) = 0 THEN 'na' ELSE 'not-started' END,
                 'unscheduled',$13,$13)
         RETURNING id`,
        [
          access.id,
          values.scheduledAt,
          values.customer,
          values.unit,
          values.stockNumber,
          values.vinLast6,
          demoTech?.id || null,
          pdiTech?.id || null,
          demoTech?.display_name || null,
          pdiTech?.display_name || null,
          values.pdiStatus,
          values.protectionCatalogIds,
          identity.id,
        ],
      );
      const demoId = created.rows[0].id;

      await ensureDefaultDetailItems(client, demoId, access.id, identity.id);
      await syncProtectionAssignments(client, demoId, access.id, identity.id, values.protectionCatalogIds);
      await syncDetailStatusFromWork(client, demoId, identity.id);
      await saveSubletFromAdmin(client, demoId, identity.id, values.sublet);
      await insertNotes(client, demoId, identity.id, values.notesToAdd);
      await writeActivity(client, demoId, identity.id, "demo-created", null, null, values.customer, { dealershipCode });
      await client.query("COMMIT");
      sendJson(res, 201, { ok: true, id: demoId });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const demoDeleteMatch = /^\/api\/staff\/demos\/([^/]+)\/archive$/.exec(url.pathname);
  if (req.method === "POST" && demoDeleteMatch) {
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const result = await archiveDemo({
        pool: staffPool, identity, demoId: demoDeleteMatch[1], body,
      });
      sendJson(res, 200, result);
    } catch (error) {
      sendStaffError(res, error);
    }
    return;
  }

  const demoUpdateMatch = /^\/api\/staff\/demos\/([^/]+)$/.exec(url.pathname);
  if (req.method === "PATCH" && demoUpdateMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const values = validateDemoPayload(body);

      client = await staffPool.connect();
      await client.query("BEGIN");
      const demo = await loadDemoForWrite(client, demoUpdateMatch[1]);
      requireDealershipPermission(identity, demo.dealership_id, "manageDemos");
      values.vinLast6 = validateVinSuffix(values.vinLast6, demo.vin_last6);
      const demoTech = await resolveTechnician(client, demo.dealership_id, values.demoTech, values.demoTechEmployeeId, { id: demo.demo_tech_employee_id, name: demo.demo_tech_name_snapshot });
      const pdiTech = await resolveTechnician(client, demo.dealership_id, values.pdiTech, values.pdiTechEmployeeId, { id: demo.pdi_tech_employee_id, name: demo.pdi_tech_name_snapshot });
      await validateProtectionCatalogIds(client, demo.dealership_id, values.protectionCatalogIds);

      await client.query(
        `UPDATE demo_records
         SET scheduled_at = $2,
             customer_name = $3,
             unit_description = $4,
             stock_number = $5,
             vin_last6 = $6,
             demo_tech_employee_id = $7,
             pdi_tech_employee_id = $8,
             demo_tech_name_snapshot = $9,
             pdi_tech_name_snapshot = $10,
             pdi_status = $11,
             service_status = $11,
             propak_status = CASE WHEN cardinality($12::uuid[]) = 0 THEN 'na' ELSE propak_status END,
             updated_by = $13
         WHERE id = $1`,
        [
          demo.id,
          values.scheduledAt,
          values.customer,
          values.unit,
          values.stockNumber,
          values.vinLast6,
          demoTech?.id || null,
          pdiTech?.id || null,
          demoTech?.display_name || null,
          pdiTech?.display_name || null,
          values.pdiStatus,
          values.protectionCatalogIds,
          identity.id,
        ],
      );

      await ensureDefaultDetailItems(client, demo.id, demo.dealership_id, identity.id);
      await syncProtectionAssignments(client, demo.id, demo.dealership_id, identity.id, values.protectionCatalogIds);
      await syncDetailStatusFromWork(client, demo.id, identity.id);
      await saveSubletFromAdmin(client, demo.id, identity.id, values.sublet);
      await insertNotes(client, demo.id, identity.id, values.notesToAdd);
      await removeDemoNotes(client, demo.id, identity.id, values.notesToRemove);
      await writeActivity(client, demo.id, identity.id, "demo-updated", null, null, values.customer);
      await client.query("COMMIT");
      sendJson(res, 200, { ok: true, id: demo.id });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }


  if (req.method === "GET" && url.pathname === "/api/staff/notices") {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const dealershipCode = (url.searchParams.get("dealership") || DEFAULT_DEALERSHIP_CODE).toUpperCase();
      const access = identity.dealerships.find((item) => item.code === dealershipCode);
      if (!access || !access.permissions?.manageNotices) {
        throw httpError(403, "You cannot manage Notices for this dealership", "FORBIDDEN");
      }

      client = await staffPool.connect();
      const result = await client.query(
        `SELECT
           n.id,
           n.audience_scope,
           n.dealership_id,
           d.code AS dealership_code,
           n.start_date,
           n.end_date,
           n.label,
           n.title,
           n.rich_text_html,
           n.priority,
           n.display_seconds,
           n.is_active,
           n.image_layout,
           n.image_fit,
           EXISTS (
             SELECT 1 FROM notice_images ni WHERE ni.notice_id = n.id
           ) AS has_image,
           (SELECT ni.updated_at FROM notice_images ni WHERE ni.notice_id = n.id) AS image_version,
           n.created_at,
           n.updated_at,
           COALESCE(
             array_agg(td.code ORDER BY td.name)
               FILTER (WHERE td.code IS NOT NULL),
             ARRAY[]::text[]
           ) AS target_dealership_codes
         FROM notices n
         LEFT JOIN dealerships d ON d.id = n.dealership_id
         LEFT JOIN notice_dealership_targets ndt ON ndt.notice_id = n.id
         LEFT JOIN dealerships td ON td.id = ndt.dealership_id
         WHERE n.archived_at IS NULL
           AND (
             n.audience_scope = 'corporate'
             OR n.dealership_id = $1
             OR EXISTS (
               SELECT 1
               FROM notice_dealership_targets visible_target
               WHERE visible_target.notice_id = n.id
                 AND visible_target.dealership_id = $1
             )
           )
         GROUP BY n.id, d.code
         ORDER BY n.is_active DESC, n.start_date DESC, n.created_at DESC`,
        [access.id],
      );

      sendJson(res, 200, {
        notices: result.rows.map((row) => ({
          id: row.id,
          audienceScope: row.audience_scope,
          dealershipCode: row.dealership_code || undefined,
          targetDealershipCodes: row.target_dealership_codes || [],
          startDate: dateOnlyString(row.start_date),
          endDate: dateOnlyString(row.end_date),
          label: row.label || "",
          title: row.title,
          bodyText: noticeTextFromHtml(row.rich_text_html),
          richTextHtml: sanitizeHtml(row.rich_text_html, {
            allowedTags: allowedNoticeTags,
            allowedAttributes: {},
          }),
          displaySeconds: Number(row.display_seconds || 12),
          priority: Number(row.priority || 100),
          isActive: Boolean(row.is_active),
          imageLayout: row.image_layout || "text",
          imageFit: row.image_fit || "contain",
          hasImage: Boolean(row.has_image),
          imageUrl: row.has_image ? noticeImageUrl(row.id, row.image_version) : undefined,
          canEdit: canManageCorporateNotices(identity)
            || (row.audience_scope === "dealership" && row.dealership_id === access.id),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
        dealerships: identity.dealerships.map((item) => ({
          code: item.code,
          name: item.name,
        })),
        canManageCorporateNotices: canManageCorporateNotices(identity),
      });
    } catch (error) {
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/staff/notices") {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const values = validateNoticePayload(body);

      client = await staffPool.connect();
      await client.query("BEGIN");
      const audience = await resolveNoticeAudience(client, identity, values);

      const inserted = await client.query(
        `INSERT INTO notices (
           audience_scope,
           dealership_id,
           start_date,
           end_date,
           label,
           title,
           rich_text_html,
           priority,
           display_seconds,
           is_active,
           image_layout,
           image_fit,
           created_by,
           updated_by
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,100,$8,$9,$10,$11,$12,$12)
         RETURNING id`,
        [
          values.audienceScope,
          audience.dealershipId,
          values.startDate,
          values.endDate,
          values.label || null,
          values.title,
          values.richTextHtml,
          values.displaySeconds,
          values.isActive,
          values.imageLayout,
          values.imageFit,
          identity.id,
        ],
      );

      const noticeId = inserted.rows[0].id;
      if (values.audienceScope === "selected") {
        await replaceNoticeTargets(client, noticeId, audience.targetDealershipIds, identity.id);
      }

      await client.query("COMMIT");
      sendJson(res, 201, { ok: true, id: noticeId });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const noticeImageMatch = /^\/api\/staff\/notices\/([^/]+)\/image$/.exec(url.pathname);
  if (req.method === "PUT" && noticeImageMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
        throw httpError(400, "Use a JPG, PNG, or WebP image", "INVALID_IMAGE_TYPE");
      }
      const imageBytes = await readRawBody(req);
      let fileName = "";
      try {
        fileName = decodeURIComponent(String(req.headers["x-file-name"] || "")).slice(0, 255);
      } catch {
        fileName = "";
      }

      client = await staffPool.connect();
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT id, audience_scope, dealership_id
         FROM notices
         WHERE id = $1
           AND archived_at IS NULL
         FOR UPDATE`,
        [noticeImageMatch[1]],
      );
      if (current.rowCount === 0) throw httpError(404, "Notice not found", "NOTICE_NOT_FOUND");
      requireExistingNoticePermission(identity, current.rows[0]);

      const savedImage = await client.query(
        `INSERT INTO notice_images
           (notice_id, mime_type, file_name, image_bytes, size_bytes, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$6)
         ON CONFLICT (notice_id) DO UPDATE
         SET mime_type = EXCLUDED.mime_type,
             file_name = EXCLUDED.file_name,
             image_bytes = EXCLUDED.image_bytes,
             size_bytes = EXCLUDED.size_bytes,
             updated_at = now(),
             updated_by = EXCLUDED.updated_by
         RETURNING updated_at`,
        [current.rows[0].id, contentType, fileName || null, imageBytes, imageBytes.length, identity.id],
      );

      await client.query(
        `UPDATE notices
         SET image_layout = CASE WHEN image_layout = 'text' THEN 'image-text' ELSE image_layout END,
             updated_at = now(),
             updated_by = $2
         WHERE id = $1`,
        [current.rows[0].id, identity.id],
      );

      await client.query("COMMIT");
      sendJson(res, 200, {
        ok: true,
        imageUrl: noticeImageUrl(current.rows[0].id, savedImage.rows[0].updated_at),
      });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  if (req.method === "DELETE" && noticeImageMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      client = await staffPool.connect();
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT id, audience_scope, dealership_id
         FROM notices
         WHERE id = $1
           AND archived_at IS NULL
         FOR UPDATE`,
        [noticeImageMatch[1]],
      );
      if (current.rowCount === 0) throw httpError(404, "Notice not found", "NOTICE_NOT_FOUND");
      requireExistingNoticePermission(identity, current.rows[0]);

      await client.query("DELETE FROM notice_images WHERE notice_id = $1", [current.rows[0].id]);
      await client.query(
        `UPDATE notices
         SET image_layout = 'text',
             updated_at = now(),
             updated_by = $2
         WHERE id = $1`,
        [current.rows[0].id, identity.id],
      );

      await client.query("COMMIT");
      sendJson(res, 200, { ok: true });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const noticeArchiveMatch = /^\/api\/staff\/notices\/([^/]+)\/archive$/.exec(url.pathname);
  if (req.method === "PATCH" && noticeArchiveMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      client = await staffPool.connect();
      await client.query("BEGIN");

      const current = await client.query(
        `SELECT id, audience_scope, dealership_id
         FROM notices
         WHERE id = $1
           AND archived_at IS NULL
         FOR UPDATE`,
        [noticeArchiveMatch[1]],
      );
      if (current.rowCount === 0) throw httpError(404, "Notice not found", "NOTICE_NOT_FOUND");
      requireExistingNoticePermission(identity, current.rows[0]);

      await client.query(
        `UPDATE notices
         SET archived_at = now(),
             archived_by = $2,
             updated_by = $2
         WHERE id = $1`,
        [current.rows[0].id, identity.id],
      );

      await client.query("COMMIT");
      sendJson(res, 200, { ok: true });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const noticeUpdateMatch = /^\/api\/staff\/notices\/([^/]+)$/.exec(url.pathname);
  if (req.method === "PATCH" && noticeUpdateMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const values = validateNoticePayload(body);

      client = await staffPool.connect();
      await client.query("BEGIN");

      const current = await client.query(
        `SELECT id, audience_scope, dealership_id
         FROM notices
         WHERE id = $1
           AND archived_at IS NULL
         FOR UPDATE`,
        [noticeUpdateMatch[1]],
      );
      if (current.rowCount === 0) throw httpError(404, "Notice not found", "NOTICE_NOT_FOUND");
      requireExistingNoticePermission(identity, current.rows[0]);

      const audience = await resolveNoticeAudience(client, identity, values);

      await client.query(
        `UPDATE notices
         SET audience_scope = $2,
             dealership_id = $3,
             start_date = $4,
             end_date = $5,
             label = $6,
             title = $7,
             rich_text_html = $8,
             display_seconds = $9,
             is_active = $10,
             image_layout = $11,
             image_fit = $12,
             updated_by = $13
         WHERE id = $1`,
        [
          current.rows[0].id,
          values.audienceScope,
          audience.dealershipId,
          values.startDate,
          values.endDate,
          values.label || null,
          values.title,
          values.richTextHtml,
          values.displaySeconds,
          values.isActive,
          values.imageLayout,
          values.imageFit,
          identity.id,
        ],
      );

      await replaceNoticeTargets(
        client,
        current.rows[0].id,
        values.audienceScope === "selected" ? audience.targetDealershipIds : [],
        identity.id,
      );

      await client.query("COMMIT");
      sendJson(res, 200, { ok: true, id: current.rows[0].id });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const displayNoticeImageMatch = /^\/api\/display\/notices\/([^/]+)\/image$/.exec(url.pathname);
  if (req.method === "GET" && displayNoticeImageMatch) {
    try {
      const image = await noticeImageCache.get(displayNoticeImageMatch[1], async () => {
        const result = await pool.query(
          `SELECT ni.mime_type, ni.image_bytes, ni.updated_at
           FROM notice_images ni
           JOIN notices n ON n.id = ni.notice_id
           WHERE ni.notice_id = $1
             AND n.archived_at IS NULL`,
          [displayNoticeImageMatch[1]],
        );
        return prepareNoticeImage(result.rows[0]);
      });
      if (!image) {
        sendJson(res, 404, { error: "Notice image not found" });
        return;
      }
      sendNoticeImage(req, res, image, url.searchParams.get("v"));
    } catch (error) {
      console.error("Notice image request failed", error);
      sendJson(res, 500, { error: "Unable to load Notice image" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/staff/kpis") {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const dealershipCode = (url.searchParams.get("dealership") || DEFAULT_DEALERSHIP_CODE).toUpperCase();
      const access = identity.dealerships.find((item) => item.code === dealershipCode);
      if (!access || !access.permissions?.manageKpis) {
        throw httpError(403, "You cannot manage KPIs for this dealership", "FORBIDDEN");
      }

      client = await staffPool.connect();
      const [periodResult, settingsResult] = await Promise.all([
        client.query(
          `SELECT *
           FROM kpi_periods
           WHERE dealership_id = $1
             AND archived_at IS NULL
             AND status IN ('draft', 'published')
           ORDER BY period_start DESC, period_end DESC, updated_at DESC
           LIMIT 24`,
          [access.id],
        ),
        client.query(
          `SELECT kpis_enabled
           FROM dealership_settings
           WHERE dealership_id = $1`,
          [access.id],
        ),
      ]);

      sendJson(res, 200, {
        periods: periodResult.rows.map(kpiRowToJson),
        kpisEnabled: settingsResult.rows[0]?.kpis_enabled !== false,
      });
    } catch (error) {
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/staff/kpis") {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const values = validateKpiPayload(body);
      const access = identity.dealerships.find((item) => item.code === values.dealershipCode);
      if (!access || !access.permissions?.manageKpis) {
        throw httpError(403, "You cannot manage KPIs for this dealership", "FORBIDDEN");
      }

      client = await staffPool.connect();
      await client.query("BEGIN");

      const duplicate = await client.query(
        `SELECT id
         FROM kpi_periods
         WHERE dealership_id = $1
           AND period_start = $2
           AND period_end = $3
           AND archived_at IS NULL
         LIMIT 1`,
        [access.id, values.periodStart, values.periodEnd],
      );
      if (duplicate.rowCount > 0) {
        throw httpError(409, "A KPI period already exists for those dates", "KPI_PERIOD_EXISTS");
      }

      const created = await client.query(
        `INSERT INTO kpi_periods (
           dealership_id,
           period_start,
           period_end,
           service_gp_actual,
           service_gp_budget,
           parts_gp_actual,
           parts_gp_budget,
           total_workdays,
           workdays_remaining,
           scheduled_techs,
           average_billing_rate,
           shop_efficiency_percent,
           status,
           notes,
           created_by,
           updated_by
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15)
         RETURNING id, status`,
        [
          access.id,
          values.periodStart,
          values.periodEnd,
          values.serviceGpActual,
          values.serviceGpBudget,
          values.partsGpActual,
          values.partsGpBudget,
          values.totalWorkdays,
          values.workdaysRemaining,
          values.scheduledTechs,
          values.averageBillingRate,
          values.shopEfficiencyPercent,
          values.status,
          values.notes || null,
          identity.id,
        ],
      );

      await client.query("COMMIT");
      sendJson(res, 201, {
        ok: true,
        id: created.rows[0].id,
        status: created.rows[0].status,
      });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  const kpiUpdateMatch = /^\/api\/staff\/kpis\/([^/]+)$/.exec(url.pathname);
  if (req.method === "PATCH" && kpiUpdateMatch) {
    let client;
    try {
      const identity = await requireStaffIdentity(req);
      const body = await readJsonBody(req);
      const values = validateKpiPayload(body);

      client = await staffPool.connect();
      await client.query("BEGIN");

      const current = await client.query(
        `SELECT id, dealership_id
         FROM kpi_periods
         WHERE id = $1
           AND archived_at IS NULL
         FOR UPDATE`,
        [kpiUpdateMatch[1]],
      );
      if (current.rowCount === 0) throw httpError(404, "KPI period not found", "KPI_NOT_FOUND");

      const access = requireDealershipPermission(identity, current.rows[0].dealership_id, "manageKpis");
      if (access.code !== values.dealershipCode) {
        throw httpError(403, "You cannot move KPI data between dealerships", "FORBIDDEN");
      }

      const duplicate = await client.query(
        `SELECT id
         FROM kpi_periods
         WHERE dealership_id = $1
           AND period_start = $2
           AND period_end = $3
           AND archived_at IS NULL
           AND id <> $4
         LIMIT 1`,
        [current.rows[0].dealership_id, values.periodStart, values.periodEnd, current.rows[0].id],
      );
      if (duplicate.rowCount > 0) {
        throw httpError(409, "A KPI period already exists for those dates", "KPI_PERIOD_EXISTS");
      }

      const updated = await client.query(
        `UPDATE kpi_periods
         SET period_start = $2,
             period_end = $3,
             service_gp_actual = $4,
             service_gp_budget = $5,
             parts_gp_actual = $6,
             parts_gp_budget = $7,
             total_workdays = $8,
             workdays_remaining = $9,
             scheduled_techs = $10,
             average_billing_rate = $11,
             shop_efficiency_percent = $12,
             status = $13,
             notes = $14,
             updated_at = now(),
             updated_by = $15
         WHERE id = $1
         RETURNING id, status`,
        [
          current.rows[0].id,
          values.periodStart,
          values.periodEnd,
          values.serviceGpActual,
          values.serviceGpBudget,
          values.partsGpActual,
          values.partsGpBudget,
          values.totalWorkdays,
          values.workdaysRemaining,
          values.scheduledTechs,
          values.averageBillingRate,
          values.shopEfficiencyPercent,
          values.status,
          values.notes || null,
          identity.id,
        ],
      );

      await client.query("COMMIT");
      sendJson(res, 200, {
        ok: true,
        id: updated.rows[0].id,
        status: updated.rows[0].status,
      });
    } catch (error) {
      if (client) {
        try { await client.query("ROLLBACK"); } catch {}
      }
      sendStaffError(res, error);
    } finally {
      if (client) client.release();
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/display/bootstrap") {
    const dealershipCode = dealershipCodeFromUrl(url);

    if (!dealershipCode) {
      sendJson(res, 400, { error: "Invalid dealership code" });
      return;
    }

    try {
      const bootstrap = await bootstrapCache.get(dealershipCode, () => loadBootstrap(dealershipCode));
      if (!bootstrap) {
        sendJson(res, 404, { error: "Dealership not found" });
        return;
      }
      sendJson(res, 200, bootstrap);
    } catch (error) {
      console.error("Bootstrap request failed", error);
      sendJson(res, 500, { error: "Unable to load display data" });
    }
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`ArrKann display API listening on port ${PORT}`);
});

async function shutdown() {
  server.close(async () => {
    if (pool) await pool.end();
    if (staffPool) await staffPool.end();
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
