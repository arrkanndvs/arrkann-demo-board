# Database Design — Multi-Dealership Foundation

## Goal
Build the Calgary East pilot on the same foundation that can later support most or all ArrKann dealerships without a tenancy redesign.

## Core principle
Dealership is a first-class entity. Demo records and KPI periods are owned by a dealership. Notices have an audience, which may be one dealership, a selected group of dealerships, or ArrKann corporate.

The browser must not download all stores' operational data and hide unauthorized rows. The secure API will resolve the current dealership/user context and apply dealership filters server-side.

## Tables

### app_users
Application identity mapped to an authentication provider by `auth_user_id`. A user has a global role of `user`, `corporate`, or `admin`.

### dealerships
Stable dealership identity:
- UUID primary key
- stable uppercase code, e.g. `ACE`
- display name
- IANA timezone
- active flag

Calgary East is seeded as `ACE`. Store names may change without changing historical foreign keys.

### dealership_settings
One settings row per dealership. Initial settings cover display orientation, board rotation timing, Notice display timing, and feature enablement.

### user_dealership_access
Many-to-many user/store access with `viewer`, `editor`, or `manager` access roles. This supports employees who only access one store, multi-store managers, and corporate users.

### employees + employee_dealership_assignments
Employees are not hard-coded text labels. An employee can move between dealerships over time.

Demo records reference employee IDs where possible and also preserve technician name snapshots so historical demos remain readable after a rename or transfer.

### display_devices
A display device belongs to one dealership. This allows a future TV/display to be registered to a store instead of trusting a manually typed store parameter. Device credentials, when introduced, should be stored only as hashes.

### demo_records
Every Demo record has a required `dealership_id`.

Times are stored as `timestamptz`; the dealership timezone is used for display. VIN storage remains limited to the last six characters.

Workflow data covers:
- PDI status
- service status
- clean/detail status
- ProPak status
- job notes
- blockers

The TV/API Stage badge is derived from these operational statuses rather than treated as an independently edited business state. A persisted stage column may remain temporarily for migration compatibility, but write APIs should not rely on users keeping it synchronized.

Records use archive metadata rather than hard deletion.

### demo_sublets
Sublets are normalized as child rows so a demo can eventually have more than one sublet without redesigning the Demo table.

### kpi_periods
Every KPI period belongs to exactly one dealership and stores:
- period start/end
- Service GP actual/budget
- Parts GP actual/budget
- workdays
- scheduled techs
- average billing rate
- average shop efficiency
- draft/published/archived status

Active KPI periods are unique by dealership + period range, while historical periods remain available.

### notices
A Notice has one of three audience scopes:
- `dealership`: exactly one dealership
- `selected`: a selected list of dealerships
- `corporate`: every active ArrKann dealership

Common Notice fields:
- start/end dates
- label
- headline
- sanitized rich-text HTML
- priority
- optional per-Notice display duration
- active/archive/audit fields

Corporate Notices are stored once; they are not copied into every store.

### notice_dealership_targets
Join table used only when a Notice is targeted to a selected group of dealerships. This gives us future flexibility such as Alberta-only or Calgary East + Edmonton without another schema change.

## Notice display rule
For a dealership, the API should return active Notices whose date range contains the dealership's current local date and where one of these is true:

1. `audience_scope = 'corporate'`
2. `audience_scope = 'dealership'` and `dealership_id = current dealership`
3. `audience_scope = 'selected'` and the current dealership exists in `notice_dealership_targets`

## Audit/history
Operational tables include `created_at`, `updated_at`, creator/updater where applicable, plus archive metadata for records that should no longer appear operationally.

`updated_at` is maintained by database triggers rather than relying on every client to update it correctly.

## Security model
Future API rules:
- Demo/KPI reads and writes are filtered by dealership access.
- Store users cannot create or edit records for another dealership.
- Corporate Notice creation requires a corporate/admin permission.
- Display devices only receive data for their assigned dealership, plus corporate/selected Notices that target them.
- Rich-text Notices are sanitized server-side even though the TV client also sanitizes before rendering.
- Neon credentials remain server-side; the React browser never connects directly to Neon.

## Performance
Initial indexes are included for:
- dealership + scheduled Demo time
- dealership + Demo stage
- dealership + KPI period
- active Notice date/scope/priority
- Notice target dealership
- employee dealership assignments
- user dealership access
- display devices by dealership

## Migration strategy
The canonical schema is versioned in `db/migrations`. Development is migrated first. Production will only receive a migration after the development schema and API behavior have been validated.


### demo_notes
Operational notes should be stored as their own auditable records rather than a single overwritten text field.

Suggested fields:
- id
- demo_id
- note_type — `note` or `blocker`
- body
- is_active
- created_at / created_by
- updated_at / updated_by
- resolved_at / resolved_by where appropriate

Technicians, Admins, and Managers may create or update dealership Demo notes/blockers. Active Blockers drive the At Risk display treatment.

### PDI status migration
Before staff write endpoints are enabled, `demo_records` should gain an explicit `pdi_status` field using:
- `not-started`
- `in-progress`
- `complete`
- `na` only if a future workflow legitimately requires it

Stage should then be calculated in the API/UI from PDI + Service + Clean + ProPak + Sublet state. This prevents contradictory states such as `READY FOR DETAIL` while PDI is still In Progress.


### demo_work_catalog
Data-driven catalog for Detail and Protection work that can be administered later.

Suggested fields:
- id
- code
- display_name
- category — `detail` or `protection`
- default_assigned
- display_order
- is_active
- created_at / updated_at

Initial Detail rows:
- Interior Clean — default assigned
- Exterior Clean — default assigned

Initial Protection rows:
- Paint Protection
- Mouse Protection
- Fabric Protection
- Ceramic Protection
- Rock Guard
- Paint Protection Film

### demo_work_items
Assignment/completion rows for work required on a specific Demo.

Suggested fields:
- id
- demo_id
- catalog_item_id
- display_name_snapshot
- category_snapshot
- status — initially `not-started` / `complete`
- completed_at
- completed_by
- created_at / updated_at

Admins/Managers assign Protection catalog items to a Demo. Interior and Exterior Clean are automatically assigned to every Demo. Technicians can mark assigned work complete but cannot alter the Demo's customer/unit/schedule/assignment fields.

The existing aggregate Service/Clean/ProPak columns should be treated as legacy migration fields once the checklist model is connected. PDI replaces Service as the operational Service status.


## Development migration status

Migration `002_demo_workflow_v2.sql` is applied to the Neon **development** branch only.

Implemented:
- `demo_records.pdi_status` with Not Started / In Progress / Complete
- `demo_work_catalog` for data-driven Detail and Protection products
- `demo_work_items` for per-Demo assignments and completion metadata
- `demo_notes` for auditable Job Notes and Blockers
- `demo_activity_log` for immutable Demo change history

The initial global catalog contains:
- Interior Clean
- Exterior Clean
- Paint Protection
- Mouse Protection
- Fabric Protection
- Ceramic Protection
- Rock Guard
- Paint Protection Film

Interior Clean and Exterior Clean are marked as system/default-assigned items. Existing active development Demos were backfilled with those two work items. Legacy Clean = Complete was carried forward as both checklist items Complete; other legacy Clean states were conservatively backfilled as Not Started because the aggregate field did not identify which individual task had been completed.

Existing legacy blocker text was copied into `demo_notes` as an active Blocker. Legacy `stage`, `service_status`, `clean_status`, `propak_status`, and `blocker` columns remain temporarily for compatibility and will not be removed until the new read/write API has been validated.

Existing aggregate ProPak values were **not** converted into specific Protection products because the old field does not identify which products were sold. This avoids inventing Protection assignments during migration.

Production Neon remains unchanged.
