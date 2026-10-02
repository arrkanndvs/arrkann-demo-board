-- 003_staff_auth_roles.sql
-- Phase 3: align application authorization with Technician/Admin/Manager/Corporate roles.
-- Development-first migration; production remains untouched.

BEGIN;

ALTER TABLE user_dealership_access
  DROP CONSTRAINT user_dealership_access_access_role_check;

UPDATE user_dealership_access
SET access_role = CASE access_role
  WHEN 'viewer' THEN 'technician'
  WHEN 'editor' THEN 'admin'
  ELSE access_role
END;

ALTER TABLE user_dealership_access
  ALTER COLUMN access_role SET DEFAULT 'technician';

ALTER TABLE user_dealership_access
  ADD CONSTRAINT user_dealership_access_access_role_check
  CHECK (access_role IN ('technician', 'admin', 'manager'));

ALTER TABLE app_users
  DROP CONSTRAINT app_users_global_role_check;

UPDATE app_users
SET global_role = 'system-admin'
WHERE global_role = 'admin';

ALTER TABLE app_users
  ADD CONSTRAINT app_users_global_role_check
  CHECK (global_role IN ('user', 'corporate', 'system-admin'));

ALTER TABLE app_users
  ADD COLUMN last_seen_at timestamptz;

CREATE INDEX ix_app_users_active_auth
  ON app_users (auth_user_id)
  WHERE is_active = true AND auth_user_id IS NOT NULL;

CREATE INDEX ix_app_users_active_email
  ON app_users (lower(email))
  WHERE is_active = true AND email IS NOT NULL;

GRANT SELECT
  ON TABLE app_users, user_dealership_access, dealerships
  TO demo_board_staff;

GRANT UPDATE (auth_user_id, last_seen_at, updated_at)
  ON TABLE app_users
  TO demo_board_staff;

INSERT INTO schema_migrations (version, description)
VALUES ('003', 'Staff authentication roles and authorization foundation');

COMMIT;
