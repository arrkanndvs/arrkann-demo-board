-- 001_multi_dealership_foundation.sql
-- Initial multi-dealership schema for ArrKann Demo Board.
-- Applied first to the Neon development branch.

BEGIN;

CREATE TABLE schema_migrations (
  version text PRIMARY KEY,
  description text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id text UNIQUE,
  email text,
  display_name text NOT NULL,
  global_role text NOT NULL DEFAULT 'user'
    CHECK (global_role IN ('user', 'corporate', 'admin')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_app_users_email_lower
  ON app_users (lower(email))
  WHERE email IS NOT NULL;

CREATE TABLE dealerships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE
    CHECK (code = upper(code)),
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'America/Edmonton',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE TABLE dealership_settings (
  dealership_id uuid PRIMARY KEY REFERENCES dealerships(id) ON DELETE CASCADE,
  default_layout text NOT NULL DEFAULT 'landscape'
    CHECK (default_layout IN ('landscape', 'portrait')),
  board_first_page_seconds smallint NOT NULL DEFAULT 15
    CHECK (board_first_page_seconds BETWEEN 5 AND 120),
  board_other_page_seconds smallint NOT NULL DEFAULT 10
    CHECK (board_other_page_seconds BETWEEN 5 AND 120),
  notice_display_seconds smallint NOT NULL DEFAULT 12
    CHECK (notice_display_seconds BETWEEN 5 AND 120),
  kpis_enabled boolean NOT NULL DEFAULT true,
  notices_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE TABLE user_dealership_access (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  access_role text NOT NULL DEFAULT 'viewer'
    CHECK (access_role IN ('viewer', 'editor', 'manager')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, dealership_id)
);

CREATE INDEX ix_user_dealership_access_dealership
  ON user_dealership_access (dealership_id, access_role);

CREATE TABLE employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_number text UNIQUE,
  display_name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE TABLE employee_dealership_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  is_primary boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX ix_employee_assignments_dealership
  ON employee_dealership_assignments (dealership_id, end_date);

CREATE INDEX ix_employee_assignments_employee
  ON employee_dealership_assignments (employee_id, end_date);

CREATE TABLE display_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  device_code text NOT NULL UNIQUE,
  display_name text NOT NULL,
  default_view text NOT NULL DEFAULT 'board'
    CHECK (default_view IN ('board', 'kpis')),
  default_layout text NOT NULL DEFAULT 'landscape'
    CHECK (default_layout IN ('landscape', 'portrait')),
  device_key_hash text UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE INDEX ix_display_devices_dealership
  ON display_devices (dealership_id, is_active);

CREATE TABLE demo_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  scheduled_at timestamptz NOT NULL,
  customer_name text NOT NULL,
  unit_description text NOT NULL,
  stock_number text NOT NULL,
  vin_last6 text NOT NULL
    CHECK (char_length(vin_last6) = 6),
  demo_tech_employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  pdi_tech_employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  demo_tech_name_snapshot text,
  pdi_tech_name_snapshot text,
  stage text NOT NULL DEFAULT 'unscheduled'
    CHECK (stage IN ('unscheduled', 'queued', 'in-pdi', 'ready-detail', 'in-detail', 'complete')),
  service_status text NOT NULL DEFAULT 'not-started'
    CHECK (service_status IN ('not-started', 'in-progress', 'complete', 'na')),
  clean_status text NOT NULL DEFAULT 'not-started'
    CHECK (clean_status IN ('not-started', 'in-progress', 'complete', 'na')),
  propak_status text NOT NULL DEFAULT 'not-started'
    CHECK (propak_status IN ('not-started', 'in-progress', 'complete', 'na')),
  blocker text,
  archived_at timestamptz,
  archived_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE INDEX ix_demo_records_dealership_scheduled
  ON demo_records (dealership_id, scheduled_at)
  WHERE archived_at IS NULL;

CREATE INDEX ix_demo_records_dealership_stage
  ON demo_records (dealership_id, stage)
  WHERE archived_at IS NULL;

CREATE TABLE demo_sublets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demo_id uuid NOT NULL REFERENCES demo_records(id) ON DELETE CASCADE,
  sublet_type text NOT NULL,
  status text NOT NULL DEFAULT 'required'
    CHECK (status IN ('required', 'scheduled', 'complete')),
  scheduled_at timestamptz,
  archived_at timestamptz,
  archived_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE INDEX ix_demo_sublets_demo
  ON demo_sublets (demo_id, status)
  WHERE archived_at IS NULL;

CREATE TABLE kpi_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  period_start date NOT NULL,
  period_end date NOT NULL,
  service_gp_actual numeric(14,2) NOT NULL DEFAULT 0 CHECK (service_gp_actual >= 0),
  service_gp_budget numeric(14,2) NOT NULL DEFAULT 0 CHECK (service_gp_budget >= 0),
  parts_gp_actual numeric(14,2) NOT NULL DEFAULT 0 CHECK (parts_gp_actual >= 0),
  parts_gp_budget numeric(14,2) NOT NULL DEFAULT 0 CHECK (parts_gp_budget >= 0),
  total_workdays smallint CHECK (total_workdays IS NULL OR total_workdays >= 0),
  workdays_remaining smallint CHECK (workdays_remaining IS NULL OR workdays_remaining >= 0),
  scheduled_techs numeric(7,2) CHECK (scheduled_techs IS NULL OR scheduled_techs >= 0),
  average_billing_rate numeric(10,2) CHECK (average_billing_rate IS NULL OR average_billing_rate >= 0),
  shop_efficiency_percent numeric(7,2) CHECK (shop_efficiency_percent IS NULL OR shop_efficiency_percent >= 0),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  notes text,
  archived_at timestamptz,
  archived_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  CHECK (period_end >= period_start),
  CHECK (
    total_workdays IS NULL OR workdays_remaining IS NULL OR
    workdays_remaining <= total_workdays
  )
);

CREATE UNIQUE INDEX uq_kpi_periods_dealership_period_active
  ON kpi_periods (dealership_id, period_start, period_end)
  WHERE archived_at IS NULL;

CREATE INDEX ix_kpi_periods_dealership_period
  ON kpi_periods (dealership_id, period_end DESC, period_start DESC)
  WHERE archived_at IS NULL;

CREATE TABLE notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience_scope text NOT NULL DEFAULT 'dealership'
    CHECK (audience_scope IN ('dealership', 'selected', 'corporate')),
  dealership_id uuid REFERENCES dealerships(id) ON DELETE RESTRICT,
  start_date date NOT NULL,
  end_date date NOT NULL,
  label text,
  title text NOT NULL,
  rich_text_html text NOT NULL,
  priority smallint NOT NULL DEFAULT 100,
  display_seconds smallint
    CHECK (display_seconds IS NULL OR display_seconds BETWEEN 5 AND 120),
  is_active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  archived_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  CHECK (end_date >= start_date),
  CHECK (
    (audience_scope = 'dealership' AND dealership_id IS NOT NULL)
    OR
    (audience_scope IN ('selected', 'corporate') AND dealership_id IS NULL)
  )
);

CREATE TABLE notice_dealership_targets (
  notice_id uuid NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  PRIMARY KEY (notice_id, dealership_id)
);

CREATE INDEX ix_notice_targets_dealership
  ON notice_dealership_targets (dealership_id, notice_id);

CREATE INDEX ix_notices_active_dates_scope
  ON notices (is_active, start_date, end_date, audience_scope, priority)
  WHERE archived_at IS NULL;

CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_app_users_updated_at
BEFORE UPDATE ON app_users
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_dealerships_updated_at
BEFORE UPDATE ON dealerships
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_dealership_settings_updated_at
BEFORE UPDATE ON dealership_settings
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_employees_updated_at
BEFORE UPDATE ON employees
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_employee_assignments_updated_at
BEFORE UPDATE ON employee_dealership_assignments
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_display_devices_updated_at
BEFORE UPDATE ON display_devices
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_demo_records_updated_at
BEFORE UPDATE ON demo_records
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_demo_sublets_updated_at
BEFORE UPDATE ON demo_sublets
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_kpi_periods_updated_at
BEFORE UPDATE ON kpi_periods
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

CREATE TRIGGER trg_notices_updated_at
BEFORE UPDATE ON notices
FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

INSERT INTO schema_migrations (version, description)
VALUES ('001', 'Multi-dealership foundation');

COMMIT;
