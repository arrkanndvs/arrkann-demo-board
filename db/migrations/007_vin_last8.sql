-- Retain the legacy column/API name to keep existing deployments compatible.
-- Existing six-character values cannot be expanded without the missing data.
BEGIN;
ALTER TABLE demo_records DROP CONSTRAINT demo_records_vin_last6_check;
ALTER TABLE demo_records ADD CONSTRAINT demo_records_vin_suffix_check
  CHECK (char_length(vin_last6) = 6 OR vin_last6 ~ '^[A-Z0-9]{8}$');
INSERT INTO schema_migrations (version, description)
VALUES ('007', 'Last eight VIN characters with preservation of legacy six-character records');
COMMIT;
