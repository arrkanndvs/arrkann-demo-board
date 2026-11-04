-- Per-dealership roster status preserves historical employee/demo references.
BEGIN;
ALTER TABLE employee_dealership_assignments
  ADD COLUMN is_active boolean NOT NULL DEFAULT true;
GRANT SELECT, INSERT, UPDATE ON employees, employee_dealership_assignments TO demo_board_staff;
INSERT INTO schema_migrations (version, description)
VALUES ('006', 'Manager administration of dealership technician rosters');
COMMIT;
