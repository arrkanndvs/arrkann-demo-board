-- 001_calgary_east.sql
-- Development seed: register Calgary East without creating operational demo/KPI/notice data.

BEGIN;

INSERT INTO dealerships (code, name, timezone)
VALUES ('ACE', 'Calgary East', 'America/Edmonton')
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    timezone = EXCLUDED.timezone,
    is_active = true;

INSERT INTO dealership_settings (dealership_id)
SELECT id
FROM dealerships
WHERE code = 'ACE'
ON CONFLICT (dealership_id) DO NOTHING;

COMMIT;
