# Dealership scope

Calgary East is the first launch location. Each operational surface uses one
explicit dealership context; the same application and database support other
dealerships without copying the app or mixing their records.

| Area | Scope |
| --- | --- |
| Demos, Shop and assignments | One dealership ID per demo; reads filter in SQL, writes check membership against the record's dealership. |
| Technician roster | Current employee/dealership assignments; managers edit their local roster. A shared technician requires an explicit assignment to both stores. |
| KPIs | Periods and settings belong to one dealership. Management and display links preserve that context. |
| Notices | Local by default. Corporate or selected-store notices require corporate permission and explicit audience scope. |
| Users and roles | Global sign-in identity with per-dealership membership and role in `user_dealership_access`. Corporate/system administrators intentionally have multi-store access. |
| Staff administration | Authenticated staff bootstrap checks access before reading the dealership's cached data. Other administration endpoints enforce their own permissions. |
| Cache | Bootstrap entries are keyed by dealership code. |

An explicit staff URL for a dealership outside the user's access is refused; it
does not fall back to another store. Without a selection, Calgary is preferred
when accessible, otherwise the first assigned dealership is used. Multi-store
users have a selector listing only their accessible dealerships. Navigation and
the KPI display link retain the selection. Display responses are checked against
the requested dealership before use.

TV display URLs remain read-only public URLs scoped by dealership; they are not
an authentication boundary. Staff pages use `/api/staff/bootstrap` with the user's
token. A failed display load shows an unavailable state rather than Calgary sample
data. Later failures retain the last successful snapshot with a stale warning.

Managers administer their dealership's users on Settings → Users. Roles and access
status belong to the membership, so disabling one store does not disable another.
Ordinary staff identities load only active memberships on every authenticated
request. Corporate privileges remain centrally administered. See [users.md](users.md)
for account setup and safeguards.

Settings groups Stores, Users and Technicians. Super Users (`system-admin`) have
an always-visible Working dealership selector and administer all active stores,
including newly added ones. Store managers remain scoped to their memberships.
See [settings.md](settings.md) for store lifecycle and display settings.

Tests use separate synthetic Calgary and Edmonton records to execute the actual
demo/KPI/notice/user-access SQL, check roster filtering, reject foreign employee
assignments and administration, and verify the intentional corporate-notice
exception. Context tests cover inaccessible URLs, page switching and mismatched
responses. No real dealership data is used as test fixtures.
