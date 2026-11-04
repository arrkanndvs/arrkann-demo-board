BEGIN;
CREATE TABLE global_user_access_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  old_role text NOT NULL CHECK (old_role IN ('user', 'corporate', 'system-admin')),
  new_role text NOT NULL CHECK (new_role IN ('user', 'corporate', 'system-admin')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_global_user_access_activity_user_time
  ON global_user_access_activity (user_id, occurred_at DESC);
INSERT INTO schema_migrations (version, description)
VALUES ('009', 'Audit centrally approved global user access changes');
COMMIT;
