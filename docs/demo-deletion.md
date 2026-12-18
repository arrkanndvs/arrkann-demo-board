# Delete a Demo

In Demo Management, open a Demo with **Edit**, then choose **Delete Demo**.
The popup identifies the stock number, unit and customer. Select **Customer
cancelled**, **Created in error**, or **Other**. Other requires an explanation;
additional details are optional for the two preset reasons (500 characters max).
Choose **Cancel** or press Escape to close without changing the record. Only
the popup's final **Delete Demo** confirmation sends the archive request.

The existing `manageDemos` permission applies: dealership Admins and Managers,
plus existing Corporate/System Admin access. The server checks the authenticated
user and the Demo's dealership before writing. Technicians and managers of other
dealerships cannot delete it. The archive and audit write commit together.

This is a soft deletion using `demo_records.archived_at`, `archived_by` and
`updated_by`. A `demo-archived` event in `demo_activity_log` retains the reason,
optional explanation, actor and time. PDI, Detail/Protection work, sublets,
scheduled dates, notes and prior activity remain attached to the original record.
Notices and KPIs are dealership data and have no Demo relationship, so they are
unaffected. No schema migration or new permission is needed.

The active bootstrap query already excludes archived Demo parents. Shop,
Admin and TV views all use it. The current page and same-origin browser tabs
remove the row immediately after success, including when a stale request is
in flight. Other devices refresh through the TV's 20-second daytime polling.
Automatic polling pauses from 8 p.m. to 6 a.m. Calgary time and all day Sunday;
see display-caching.md.
There is no user-facing undo action; the preserved record supports manual
recovery/audit through an authorized database administrator.

API: `POST /api/staff/demos/:id/archive` with a staff bearer token and JSON
`{ "confirmed": true, "reason": "customer-cancelled" | "created-in-error" | "other",
"reasonDetail": "..." }`. A repeated archive or subsequent workflow write returns
404 because the shared write loader requires an active parent.

Validation: `npm test` runs the real schema migrations in an isolated, disposable
PGlite PostgreSQL database, tests role/store authorization, archive/audit rollback,
and preservation of child records, plus popup and cross-tab UI behavior in JSDOM.
`npm run build` checks TypeScript and the production bundle. No live data is
created, deleted or used by these tests.
