import http from "node:http";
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
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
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

function permissionsForRole(role, globalRole) {
  const corporate = globalRole === "corporate" || globalRole === "system-admin";
  const manager = role === "manager" || corporate;
  const admin = role === "admin" || manager;
  const technician = role === "technician" || admin;

  return {
    shop: technician,
    updatePdi: technician,
    updateWorkItems: technician,
    addNotesAndBlockers: technician,
    manageDemos: admin,
    manageAssignments: admin,
    manageSublets: admin,
    manageNotices: admin,
    manageKpis: manager,
    manageUsers: manager,
    manageCorporateNotices: corporate,
    multiDealership: corporate,
  };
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

function deriveStage({ pdiStatus, detailStatus, protectionStatus, incompleteSublets, pdiTech }) {
  const detailComplete = detailStatus === "complete";
  const protectionComplete = protectionStatus === "complete" || protectionStatus === "na";
  const allWorkComplete = detailComplete && protectionComplete;

  if (pdiStatus === "complete" && allWorkComplete && incompleteSublets === 0) return "complete";
  if (pdiStatus === "in-progress") return "in-pdi";
  if (pdiStatus === "complete" && allWorkComplete && incompleteSublets > 0) return "work-remains";
  if (pdiStatus === "complete" && (detailStatus === "in-progress" || protectionStatus === "in-progress")) return "in-detail";
  if (pdiStatus === "complete") return "ready-detail";
  if (pdiTech && pdiTech !== "—") return "queued";
  return "unscheduled";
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
         AND dr.scheduled_at < (
           (date_trunc('day', current_timestamp AT TIME ZONE $2) + interval '21 days') AT TIME ZONE $2
         )
       ORDER BY dr.scheduled_at, dr.id`,
      [store.id, store.timezone],
    );

    const kpiResult = await client.query(
      `SELECT *
       FROM kpi_periods
       WHERE dealership_id = $1
         AND archived_at IS NULL
         AND status IN ('published', 'draft')
       ORDER BY
         CASE status WHEN 'published' THEN 0 ELSE 1 END,
         period_end DESC,
         period_start DESC,
         updated_at DESC
       LIMIT 1`,
      [store.id],
    );

    const noticeResult = await client.query(
      `SELECT n.*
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
      const detail = aggregateWorkStatus(workItems, "detail");
      const protection = aggregateWorkStatus(workItems, "protection");
      const blocker = [...notes].reverse().find((note) => note.type === "blocker")?.body;
      const stage = deriveStage({
        pdiStatus: row.pdi_status,
        detailStatus: detail,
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
        pdiTech: row.pdi_tech,
        pdiStatus: row.pdi_status,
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

  if (req.method === "GET" && url.pathname === "/api/display/bootstrap") {
    const dealershipCode = dealershipCodeFromUrl(url);

    if (!dealershipCode) {
      sendJson(res, 400, { error: "Invalid dealership code" });
      return;
    }

    try {
      const bootstrap = await loadBootstrap(dealershipCode);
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
