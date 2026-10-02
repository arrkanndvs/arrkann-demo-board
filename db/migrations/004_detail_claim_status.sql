-- 004_detail_claim_status.sql
-- Add an explicit Detail department status so a detailer can claim a unit
-- before any individual Detail/Protection checklist item is completed.

BEGIN;

ALTER TABLE demo_records
  ADD COLUMN detail_status text NOT NULL DEFAULT 'not-started'
    CHECK (detail_status IN ('not-started', 'in-progress', 'complete')),
  ADD COLUMN detail_claimed_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  ADD COLUMN detail_claimed_at timestamptz;

ALTER TABLE demo_records DISABLE TRIGGER trg_demo_records_updated_at;

WITH work_rollup AS (
  SELECT
    dr.id,
    COUNT(dwi.id) FILTER (
      WHERE dwi.archived_at IS NULL
        AND dwi.category_snapshot IN ('detail', 'protection')
    ) AS assigned_count,
    COUNT(dwi.id) FILTER (
      WHERE dwi.archived_at IS NULL
        AND dwi.category_snapshot IN ('detail', 'protection')
        AND dwi.status = 'complete'
    ) AS completed_count
  FROM demo_records dr
  LEFT JOIN demo_work_items dwi ON dwi.demo_id = dr.id
  GROUP BY dr.id
)
UPDATE demo_records dr
SET detail_status = CASE
  WHEN wr.assigned_count > 0 AND wr.assigned_count = wr.completed_count THEN 'complete'
  WHEN dr.stage = 'in-detail'
    OR dr.clean_status = 'in-progress'
    OR dr.propak_status = 'in-progress'
    OR wr.completed_count > 0
    THEN 'in-progress'
  ELSE 'not-started'
END
FROM work_rollup wr
WHERE wr.id = dr.id;

ALTER TABLE demo_records ENABLE TRIGGER trg_demo_records_updated_at;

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
  'detail_status',
  stage,
  detail_status,
  jsonb_build_object('source', '004_detail_claim_status'),
  now()
FROM demo_records
WHERE archived_at IS NULL;

GRANT UPDATE (detail_status, detail_claimed_by, detail_claimed_at)
  ON demo_records
  TO demo_board_staff;

INSERT INTO schema_migrations (version, description)
VALUES ('004', 'Explicit Detail claim/status for Ready for Detail and In Detail workflow');

COMMIT;
