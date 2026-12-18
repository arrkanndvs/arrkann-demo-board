-- 002_demo_workflow_v2.sql
-- Add explicit PDI status, data-driven Detail/Protection work items,
-- auditable notes/blockers, and immutable Demo activity history.
-- Development-first migration. Legacy stage/service/clean/propak columns remain
-- temporarily for compatibility until the read API is migrated.

BEGIN;

ALTER TABLE demo_records
  ADD COLUMN pdi_status text NOT NULL DEFAULT 'not-started'
    CHECK (pdi_status IN ('not-started', 'in-progress', 'complete'));

ALTER TABLE demo_records DISABLE TRIGGER trg_demo_records_updated_at;

UPDATE demo_records
SET pdi_status = CASE
  WHEN service_status = 'complete' THEN 'complete'
  WHEN service_status = 'in-progress' THEN 'in-progress'
  WHEN stage IN ('ready-detail', 'in-detail', 'complete') THEN 'complete'
  WHEN stage = 'in-pdi' THEN 'in-progress'
  ELSE 'not-started'
END;

ALTER TABLE demo_records ENABLE TRIGGER trg_demo_records_updated_at;

CREATE TABLE demo_work_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id uuid REFERENCES dealerships(id) ON DELETE RESTRICT,
  code text NOT NULL CHECK (code = upper(code)),
  display_name text NOT NULL,
  category text NOT NULL
    CHECK (category IN ('detail', 'protection')),
  default_assigned boolean NOT NULL DEFAULT false,
  is_system boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 100
    CHECK (display_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_demo_work_catalog_global_code
  ON demo_work_catalog (code)
  WHERE dealership_id IS NULL;

CREATE UNIQUE INDEX uq_demo_work_catalog_dealership_code
  ON demo_work_catalog (dealership_id, code)
  WHERE dealership_id IS NOT NULL;

CREATE INDEX ix_demo_work_catalog_active
  ON demo_work_catalog (dealership_id, category, display_order)
  WHERE is_active = true;

CREATE TABLE demo_work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demo_id uuid NOT NULL REFERENCES demo_records(id) ON DELETE CASCADE,
  catalog_item_id uuid NOT NULL REFERENCES demo_work_catalog(id) ON DELETE RESTRICT,
  display_name_snapshot text NOT NULL,
  category_snapshot text NOT NULL
    CHECK (category_snapshot IN ('detail', 'protection')),
  status text NOT NULL DEFAULT 'not-started'
    CHECK (status IN ('not-started', 'complete')),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  assigned_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  completed_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  archived_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  CHECK (
    (status = 'complete' AND completed_at IS NOT NULL)
    OR
    (status = 'not-started' AND completed_at IS NULL)
  )
);

CREATE UNIQUE INDEX uq_demo_work_items_active_catalog
  ON demo_work_items (demo_id, catalog_item_id)
  WHERE archived_at IS NULL;

CREATE INDEX ix_demo_work_items_demo
  ON demo_work_items (demo_id, category_snapshot, status)
  WHERE archived_at IS NULL;

CREATE TABLE demo_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demo_id uuid NOT NULL REFERENCES demo_records(id) ON DELETE CASCADE,
  note_type text NOT NULL
    CHECK (note_type IN ('note', 'blocker')),
  body text NOT NULL
    CHECK (length(trim(body)) > 0),
  is_active boolean NOT NULL DEFAULT true,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  CHECK (
    (is_active = true AND resolved_at IS NULL)
    OR
    (is_active = false)
  )
);

CREATE INDEX ix_demo_notes_demo_active
  ON demo_notes (demo_id, note_type, created_at DESC)
  WHERE is_active = true;

CREATE TABLE demo_activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demo_id uuid NOT NULL REFERENCES demo_records(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  field_name text,
  old_value text,
  new_value text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_demo_activity_log_demo_time
  ON demo_activity_log (demo_id, occurred_at DESC);

CREATE TRIGGER trg_demo_work_catalog_updated_at
BEFORE UPDATE ON demo_work_catalog
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_demo_work_items_updated_at
BEFORE UPDATE ON demo_work_items
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_demo_notes_updated_at
BEFORE UPDATE ON demo_notes
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

INSERT INTO demo_work_catalog
  (dealership_id, code, display_name, category, default_assigned, is_system, display_order)
VALUES
  (NULL, 'INTERIOR_CLEAN', 'Interior Clean', 'detail', true, true, 10),
  (NULL, 'EXTERIOR_CLEAN', 'Exterior Clean', 'detail', true, true, 20),
  (NULL, 'PAINT_PROTECTION', 'Paint Protection', 'protection', false, false, 100),
  (NULL, 'MOUSE_PROTECTION', 'Mouse Protection', 'protection', false, false, 110),
  (NULL, 'FABRIC_PROTECTION', 'Fabric Protection', 'protection', false, false, 120),
  (NULL, 'CERAMIC_PROTECTION', 'Ceramic Protection', 'protection', false, false, 130),
  (NULL, 'ROCK_GUARD', 'Rock Guard', 'protection', false, false, 140),
  (NULL, 'PAINT_PROTECTION_FILM', 'Paint Protection Film', 'protection', false, false, 150);

INSERT INTO demo_work_items (
  demo_id,
  catalog_item_id,
  display_name_snapshot,
  category_snapshot,
  status,
  assigned_at,
  completed_at
)
SELECT
  dr.id,
  c.id,
  c.display_name,
  c.category,
  CASE WHEN dr.clean_status = 'complete' THEN 'complete' ELSE 'not-started' END,
  dr.created_at,
  CASE WHEN dr.clean_status = 'complete' THEN dr.updated_at ELSE NULL END
FROM demo_records dr
JOIN demo_work_catalog c
  ON c.dealership_id IS NULL
 AND c.code IN ('INTERIOR_CLEAN', 'EXTERIOR_CLEAN')
WHERE dr.archived_at IS NULL;

INSERT INTO demo_notes (
  demo_id,
  note_type,
  body,
  is_active,
  created_at,
  updated_at
)
SELECT
  id,
  'blocker',
  blocker,
  true,
  updated_at,
  updated_at
FROM demo_records
WHERE archived_at IS NULL
  AND blocker IS NOT NULL
  AND length(trim(blocker)) > 0;

INSERT INTO demo_activity_log (
  demo_id,
  event_type,
  field_name,
  old_value,
  new_value,
  metadata,
  occurred_at
)
SELECT
  id,
  'migration',
  'pdi_status',
  stage,
  pdi_status,
  jsonb_build_object(
    'source', '002_demo_workflow_v2',
    'legacy_service_status', service_status
  ),
  now()
FROM demo_records
WHERE archived_at IS NULL;

GRANT SELECT
  ON TABLE demo_work_catalog, demo_work_items, demo_notes, demo_activity_log
  TO demo_board_api;

GRANT SELECT
  ON TABLE demo_work_catalog, demo_work_items, demo_notes, demo_activity_log
  TO demo_board_staff;

GRANT INSERT, UPDATE
  ON TABLE demo_work_items, demo_notes
  TO demo_board_staff;

GRANT INSERT
  ON TABLE demo_activity_log
  TO demo_board_staff;

INSERT INTO schema_migrations (version, description)
VALUES ('002', 'PDI status, Detail/Protection work catalog, notes/blockers, and Demo activity history');

COMMIT;
