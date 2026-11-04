-- Run with privileged administrative credentials after an explicit approval.
-- Parameters: target user UUID, expected email, requesting actor UUID, reason.
-- A single statement makes the promotion and its audit entry atomic.
WITH target AS MATERIALIZED (
  SELECT id, global_role FROM app_users
  WHERE id = $1 AND lower(email) = lower($2) AND is_active
    AND auth_user_id IS NOT NULL
  FOR UPDATE
), promoted AS (
  UPDATE app_users u SET global_role = 'system-admin'
  FROM target t WHERE u.id = t.id AND t.global_role <> 'system-admin'
  RETURNING u.id, t.global_role AS old_role
)
INSERT INTO global_user_access_activity (user_id, actor_user_id, old_role, new_role, reason)
SELECT id, $3::uuid, old_role, 'system-admin', $4 FROM promoted
RETURNING user_id, old_role, new_role;
