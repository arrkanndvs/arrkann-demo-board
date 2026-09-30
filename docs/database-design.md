# Database Design — Multi-Dealership Foundation

## Goal
Build the initial Calgary East implementation so the same application and database can later serve most or all ArrKann dealerships without requiring a tenancy redesign.

## Core rule
Dealership is a first-class entity. Operational records are never identified only by a store-name string.

### dealerships
Suggested fields:
- id — UUID primary key
- code — short stable unique code, e.g. ACE
- name — display name, e.g. Calgary East
- timezone — IANA timezone, e.g. America/Edmonton
- is_active — boolean
- created_at
- updated_at

The app/display will have a current dealership context. Calgary East should initially resolve to its dealership row rather than being hard-coded throughout the application.

## Demo records
Every demo belongs to exactly one dealership.

### demo_records
- id
- dealership_id — NOT NULL foreign key to dealerships.id
- scheduled_at
- customer
- unit
- stock_number
- vin_last6
- demo_tech
- pdi_tech
- workflow/status fields
- blocker
- created_at
- updated_at

Primary display rule:
`WHERE dealership_id = :current_dealership_id`

## KPI records
Every KPI dataset belongs to exactly one dealership and a reporting period.

### kpi_records
- id
- dealership_id — NOT NULL foreign key
- period_start
- period_end
- service_gp_actual
- service_gp_budget
- parts_gp_actual
- parts_gp_budget
- workdays_remaining
- scheduled_techs
- average_billing_rate
- shop_efficiency_percent
- created_at
- updated_at

The schema can be normalized further if KPI requirements grow, but dealership ownership should remain on the parent KPI record.

Primary display rule:
`WHERE dealership_id = :current_dealership_id`

## Notices
Notices support both local and corporate communication without duplicating corporate content across dealerships.

### notices
- id
- audience_scope — 'dealership' or 'corporate'
- dealership_id — nullable foreign key
- start_date
- end_date
- label
- title
- rich_text_html
- is_active
- created_at
- updated_at

Integrity rule:
- audience_scope = 'dealership' => dealership_id IS NOT NULL
- audience_scope = 'corporate' => dealership_id IS NULL

Active notice query for a dealership:
```sql
WHERE is_active = true
  AND :today BETWEEN start_date AND end_date
  AND (
    audience_scope = 'corporate'
    OR dealership_id = :current_dealership_id
  )
```

This means an ArrKann corporate notice is stored once and automatically appears at every dealership.

## Users and access
Even if the first version uses a simple local/store setup, authentication should not assume one permanent store per user.

Recommended future structure:
- users
- user_dealership_access(user_id, dealership_id, role)

This supports:
- dealership staff who only see their own store
- managers responsible for multiple stores
- corporate users who can manage corporate Notices or view multiple dealerships

## API/data isolation
The browser should never decide tenancy only by hiding rows after downloading everything.

The secure API should resolve the current dealership and filter database queries server-side. Demo and KPI writes must also validate that the user has access to the target dealership.

Corporate Notice creation should require an appropriate corporate-level permission once authentication/roles are introduced.

## Display behavior
For Calgary East:
- Board = Calgary East demos only
- KPIs = Calgary East KPI record(s) only
- Notices = Calgary East Notices + active corporate ArrKann Notices

For Edmonton, Red Deer, Medicine Hat, Grande Prairie, etc., the same application should work by changing dealership context, not by deploying dealership-specific code.
