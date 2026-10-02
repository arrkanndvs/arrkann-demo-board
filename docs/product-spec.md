# V1 Product Spec

## Goal
Replace the physical demo whiteboard with a live, readable TV dashboard and a simple staff web interface.

## TV board
Designed for a 40-inch, 16:9, 1080p display viewed from across the shop.

Visible fields:
- Demo time
- Customer name, emphasized for distance readability
- Year / make / model grouped with Stock # and VIN
- Stock #
- VIN last 6
- Demo Tech
- PDI Tech
- Service status
- Detail status
- Protection status
- Sublet type, status, and scheduled date/time when required
- Workflow stage

Display pages:
- Demo Board: full-width demo schedule plus a compact, prominent Next Demo banner
- KPIs: dedicated full-screen Service and Parts KPI display
- Board/KPIs buttons are available in the header
- Keyboard/remote shortcuts: 1 or Left Arrow = Demo Board; 2 or Right Arrow = KPIs
- no work-status legend or separate Today's Demos card; schedule day headers and top-right risk count carry that information

### KPIs calculation
Monthly setup values:
- Service GP budget
- Parts GP budget
- total workdays in month
- scheduled technician count (may be fractional, e.g. 5.5)
- average billing rate / collectable-hour conversion

Daily update:
- reduce workdays remaining by one as the month progresses
- enter actual Service GP
- enter actual Parts GP

Calculated values:
- Service GP remaining = Service GP budget - actual Service GP
- collectable hours required = Service GP remaining / average billing rate
- remaining technician-days = workdays remaining × scheduled technician count
- hours required per tech per day = collectable hours required / remaining technician-days
- Parts remaining/ahead and percent to budget are calculated from actual GP vs budget

## Staff workflow
V1 staff functions:
- add demo
- reschedule demo
- assign PDI Tech
- assign Demo Tech
- update service readiness
- update detail completion
- update protection completion
- add short blocker note
- manage notices

## Workflow stage and row-color logic
Primary workflow stages:
- Unscheduled
- Next: [PDI Tech]
- PDI: [PDI Tech]
- Ready for Detail
- In Detail
- Complete

Readiness/risk is calculated separately from the workflow stage and is used for row color and sidebar KPIs.

Row color communicates the most important operational state using this precedence:
1. At Risk: light red
2. Everything required complete / ready for demo: light green
3. Sublet required but not scheduled: light magenta
4. Sublet scheduled but not complete: light orange
5. In Detail: light lavender / purple
6. PDI/service complete and ready for detail: light blue
7. Otherwise: neutral white

Red overrides every other incomplete state. Sublet is hidden when not required. Staff enter a free-text sublet type (for example Rock Guard, Floor Repair, or Paint Protection Film (3M)). A required sublet must be complete before the unit can be Ready.

The final time-based At Risk thresholds will be configurable. Current concept:
- Ready: all required work, cleaning, protection, and required sublets complete
- At Risk: explicit blocker today; future time-based rules to follow
- In Progress: required work remains underway
- Scheduled: future work not started

## Privacy
The TV should display only operationally necessary data. Use VIN last 6 rather than full VIN.


## Display orientation
The TV board supports explicit display layouts:
- Landscape: /board?layout=landscape
- Portrait: /board?layout=portrait

Portrait mode places a prominent full-width Next Demo banner above the demo schedule. The schedule remains a full 10-column operational board — including Stock/VIN, Demo Tech, PDI Tech, Svc, Clean, ProPak, Sublet, and Stage — rather than collapsing to the mobile card layout. KPIs and Notices now live on their own display page so they do not consume Demo Board space. The portrait layout can also be previewed on a landscape monitor.

A compact Landscape / Portrait toggle is available in the TV board header. Changing it updates the URL so the selected layout can be bookmarked or used directly on the display device.


## Next Demo banner
The Demo Board keeps a compact Next Demo banner above the schedule. It displays the day/date as well as the time so staff can distinguish a 9:00 AM demo tomorrow from a 9:00 AM demo later in the week.


## Portrait paging
Portrait mode uses the extra vertical screen space for the schedule rather than leaving a large blank area. It targets up to 24 demos per page while keeping slightly larger rows and text. Landscape mode remains at 9 demos per page for across-the-shop readability.


## Customer/unit grouping
The Demo Board gives the customer name its own column and larger type. Year/make/model is grouped with Stock # and VIN in the adjacent unit column. Year/make/model is at least as large as the stock number so the unit can be identified quickly from across the shop.


## VIN readability
VIN last 6 is displayed without a prefix, in bold high-contrast type. The Unit / Stock / VIN group has a visual divider and extra spacing before Demo Tech so technician assignments do not visually run into the stock number.


## Unit identification layout
Year/make/model is the first line of the Unit / Stock / VIN column. Stock number and VIN are placed directly beneath it on the second line. A divider and extra spacing separate this block from Demo Tech so the technician assignment reads as a distinct column.


## Simultaneous demos
If two or more demos share the same next scheduled date and time, the Next Demo banner displays every demo in that time slot rather than selecting only the first record. The shared date/time is shown once and each customer/unit keeps its own workflow stage badge.


## Stock and VIN labels
The unit identification line uses explicit labels for faster identification: `Stk 18627` and `VIN# A10284`.


## Next Demo readability
The Next Demo banner uses three clearly separated zones: label/count, date and time, and demo/customer details. Date and time are equal-size high-priority text with dedicated spacing so they cannot overlap. Customer and unit information occupy their own area, with the stage badge right-justified.


## Next Demo multi-demo layout
When multiple demos share the next time slot, each demo appears on its own stacked row in the Next Demo card. The same stacked presentation is used in both landscape and portrait modes. The day label and calendar date are shown on separate lines when needed so the date is never truncated with an ellipsis.


## Landscape column spacing
Landscape column spacing is responsive. Extra horizontal space is weighted toward Customer and especially Unit / Stock / VIN so longer year/make/model descriptions remain readable. Demo Tech, PDI Tech, work-status, Sublet, and Stage retain practical minimum widths and expand more modestly.


## Portrait column spacing
Portrait column spacing is responsive across common display widths. The full operational grid remains visible, with extra width weighted toward Unit / Stock / VIN and Customer. Wider portrait displays increase spacing and type slightly; narrower portrait displays tighten non-critical columns first while preserving the complete status and stage structure.


## KPI landscape responsiveness
In landscape mode, the Parts KPI card uses a compact three-column metric row so Gross Profit, GP Budget, and Ahead/Remaining are always visible. The right-side vertical split gives Parts slightly more room than Notices, and both cards tighten responsively on narrower landscape displays.


## Notices cycle
Notices is an optional dated display slide in the Demo Board rotation. Each notice item has:
- start date
- end date
- optional label
- headline
- rich-text body

The date range is inclusive. If no notice item is active for the current date, no notice slide is inserted and the Demo Board cycles normally. If one or more notice items are active, they appear after all Demo Board schedule pages and before the cycle returns to page 1.

Multiple active notice items are shown as separate slides. Rich text supports paragraphs, bold, italics, underline, lists, and block quotes; unsupported markup and attributes are stripped before display.

Example uses include birthdays, work anniversaries, customer-review callouts, and employee recognition. The current implementation uses mock notice data until the staff editor and Neon persistence are connected.


## Notices as announcements
Notices are also the home for general announcements, replacing the Team Notes area that previously lived on the KPI page. A notice can be a birthday, anniversary, employee/customer recognition item, review callout, safety reminder, general shop announcement, or other dated message. Only notices whose inclusive start/end date range contains the current date enter the display cycle.


## Shop efficiency KPI
The KPI page includes an Average Shop Efficiency metric with an explicit reporting period. Initial mock display: **Average Shop Efficiency — For Period Sep 1–Sep 29: 63%**. The percentage and period will become editable/persistent when KPI data is connected to the staff app and Neon.


## Multi-dealership data ownership
The application is initially being piloted at Calgary East, but the data model must support rollout to multiple ArrKann dealerships without redesigning the core schema.

Every operational record that belongs to a location must carry a dealership identifier:
- Demo records: required dealership assignment
- KPI records: required dealership assignment
- Staff/user access: dealership-aware, with support for future users who can access more than one dealership
- Notices: may be dealership-specific or ArrKann corporate

A dealership display must only load Demo and KPI records for its own dealership.

Notices use an explicit audience scope:
- Dealership: visible only to the assigned dealership
- Corporate: visible to every active ArrKann dealership

For a dealership display, active Notices are the union of:
1. corporate Notices whose date range includes today; and
2. that dealership's own Notices whose date range includes today.

Corporate Notices must not require duplicate rows for every dealership.

The dealership identifier should be a stable database key rather than a dealership name string so locations can be renamed without changing historical records.


## Staff roles and derived workflow stage

Before authenticated write APIs are implemented, the staff experience is split into a fast Shop/Technician workflow and an Admin/Management workspace.

### Technician / Shop
Technicians can:
- view active Demo jobs for their dealership
- update PDI status
- update Service status
- update Clean/Detail status
- update ProPak status
- update Sublet progress where appropriate
- add or update a Job Note
- add or update a Blocker / At Risk message

Technicians do not create Demo records, reschedule demos, or change technician assignments.

### Admin / Coordinator
Admins can perform all Technician actions and can also:
- create Demo records
- change Demo dates/times
- assign Demo Tech and PDI Tech
- manage Sublets
- create/edit dealership Notices
- archive/cancel Demo records

### Manager
Managers can perform all Admin actions and can also:
- manage KPI periods
- manage dealership-level settings/permissions as those features are introduced

Corporate Notice creation remains reserved for a corporate/admin-level permission.

### Job Notes and Blockers
All three dealership roles — Technician, Admin, and Manager — can add operational notes.

Two note types are supported:
- Job Note: informational; does not make the row At Risk
- Blocker: operational risk; makes the Demo display At Risk/red

Example Blocker:
`Waiting parts — thermostat ETA 1:00 PM`

Changes should capture who made the update and when.

### PDI status
PDI becomes an explicit work status with the same basic lifecycle as other operational work:
- Not Started
- In Progress
- Complete

### Derived Stage
The Stage badge is calculated from the underlying work statuses rather than manually maintained by staff.

Derived display rules:
- **UNSCHEDULED**: no PDI technician/work assignment is ready to proceed
- **NEXT: [PDI Tech]**: assigned and PDI has not started
- **PDI: [PDI Tech]**: PDI is In Progress
- **READY FOR DETAIL**: PDI is Complete and Clean/Detail has not started
- **IN DETAIL**: Clean/Detail is In Progress
- **COMPLETE**: every required work stream is Complete or N/A

A Demo becomes **COMPLETE** only when:
- PDI is Complete
- Service is Complete or N/A
- Clean/Detail is Complete or N/A
- ProPak is Complete or N/A
- every required Sublet is Complete

If no Sublet exists, the Sublet requirement is automatically satisfied.

The UI should update the displayed Stage immediately when one of these statuses changes. Staff normally edit the work statuses, not the Stage badge itself.


## Staff workflow preview routes

The staff-side UX is being validated before authenticated write APIs are enabled.

Current preview routes:
- `/app?section=shop` — Technician / Shop Status view
- `/app?section=demos` — Admin / Manager Demo Management view

Both pages load the current Calgary East display dataset from the secure API when available. Preview interactions update browser state only and are explicitly labeled as not persisted to Neon.

### Shop Status preview
The Shop view is optimized for fast status updates and shows:
- Demo date/time
- customer and unit identification
- PDI technician
- derived Stage
- PDI / Service / Clean / ProPak / Sublet controls
- Job Notes
- Blocker / At Risk notes

Status buttons are interactive in preview mode so workflow transitions can be tested before backend writes are implemented.

### Demo Management preview
The Admin/Manager view supports browser-only preview actions for:
- Add Demo
- change date/time
- customer/unit/stock/VIN
- Demo Tech and PDI Tech assignment
- PDI / Service / Clean / ProPak status
- Sublet type/status

The editor intentionally does not persist yet. Authentication, role enforcement, auditable writes, PDI-status migration, and note/blocker persistence will be implemented after the UX is approved.


## Detail and Protection work checklist

Service is not tracked as a separate Demo status. **PDI is the Service status** for the job.

Technician-facing work is split into:
- PDI / Service status: Not Started, In Progress, Complete
- Detail checklist
- Protection checklist
- Sublet status when applicable
- Job Notes / Blockers

Detail always includes:
- Interior Clean
- Exterior Clean

Protection products are assigned per Demo by an Admin/Manager and may include:
- Paint Protection
- Mouse Protection
- Fabric Protection
- Ceramic Protection
- Rock Guard
- Paint Protection Film

The Protection list must be data-driven and administrable later so new products can be added without changing application code.

Technicians may complete assigned work items and add Job Notes or Blockers, but they may not edit:
- customer information
- unit information
- Demo date/time
- Demo Tech / PDI Tech assignment
- assigned Protection package

Those fields are Admin/Manager controlled.

Stage remains derived. A Demo becomes COMPLETE only when:
- PDI is Complete
- Interior Clean is Complete
- Exterior Clean is Complete
- every assigned Protection item is Complete
- every required Sublet is Complete


## Phase 2 read integration status

The display/read path now consumes workflow v2 data from Neon development.

Implemented:
- Display API reads `demo_records.pdi_status`.
- Display API reads per-Demo `demo_work_items` and rolls them up for the TV grid.
- Display API reads active `demo_notes`; the newest active Blocker drives the At Risk treatment.
- Display API returns the active Detail/Protection catalog.
- Stage is derived from PDI + Detail + Protection + Sublet completion rather than the legacy persisted stage value.
- The TV Service column is now labeled **PDI** and reflects PDI / Service status.
- The staff Shop preview reads real PDI status, real assigned work items, and real Notes/Blockers.
- Demo Management reads the database work catalog rather than relying on the hard-coded preview list.
- `WORK REMAINS` is used when PDI and assigned Detail/Protection are complete but a required Sublet is still outstanding.

Legacy fields remain in the database only for compatibility while write APIs are not yet enabled.
