BEGIN;
CREATE TABLE store_settings_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id uuid NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  before_settings jsonb,
  after_settings jsonb NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT, UPDATE ON dealerships TO demo_board_staff;
GRANT SELECT, INSERT, UPDATE ON dealership_settings TO demo_board_staff;
GRANT INSERT ON store_settings_activity TO demo_board_staff;
INSERT INTO schema_migrations (version, description)
VALUES ('010', 'Store settings administration and change audit');
COMMIT;
