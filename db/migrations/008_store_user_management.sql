BEGIN;
ALTER TABLE user_dealership_access
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL;

CREATE TABLE user_access_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  old_role text,
  new_role text NOT NULL,
  old_active boolean,
  new_active boolean NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_user_access_activity_store_time ON user_access_activity (dealership_id, occurred_at DESC);
GRANT INSERT (email, display_name) ON app_users TO demo_board_staff;
GRANT INSERT, UPDATE ON user_dealership_access TO demo_board_staff;
GRANT SELECT, INSERT ON user_access_activity TO demo_board_staff;
INSERT INTO schema_migrations (version, description)
VALUES ('008', 'Store-specific user administration, access status and audit history');
COMMIT;
