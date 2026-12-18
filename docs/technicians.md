# Technician rosters

Managers open **Technicians** in the staff navigation to add, rename, deactivate,
or reactivate a technician for their dealership. Administrators can assign active
technicians to demos, but roster changes require Manager or corporate permission.
Roster entries do not create sign-in accounts.

Both Demo Tech and PDI Tech use the authenticated dealership roster, including
when no upcoming demo has a technician assigned. Choices use employee IDs rather
than inferring names from demo records. Inactive employees cannot be newly
assigned; an existing assignment or legacy name snapshot survives unrelated edits.
Deactivating an assignment preserves employee records, demo references and names.

Active status is per dealership. Shared employees cannot be renamed through this
local roster editor because a global rename would affect other dealerships.

API:

- `GET /api/staff/technicians?dealership=ACE`: assignment permission required.
- `POST /api/staff/technicians`: Manager permission; `{dealershipCode, displayName, active}`.
- `PATCH /api/staff/technicians/:id`: same permission and body; no deletion.
- Demo saves accept `demoTechEmployeeId` and `pdiTechEmployeeId`; legacy name-based
  requests remain supported. The server validates new assignments against the
  active dealership roster and preserves only the demo's own existing selections.

Apply `db/migrations/006_technician_roster.sql` before deploying the API. It adds
assignment active status, grants the staff role roster read/write permissions,
and records migration 006. It creates no employees and removes no records.

Validation uses synthetic records in isolated PGlite databases. UI tests cover
assignment options, preservation of inactive selections, manager edits and save
failure recovery. No live demo or employee records are used as test fixtures.
