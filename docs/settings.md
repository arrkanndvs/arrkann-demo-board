# Settings and the working dealership

The staff menu contains Shop Status, Demo Management, Notices, KPIs and Settings,
as allowed by the current store role. Settings groups Stores, Users and Technicians
under one menu item. Old `section=users` and `section=technicians` links still open
their corresponding Settings pages. Settings loads on access and does not poll
or fetch the demo bootstrap.

Managers edit their own store's name, time zone, default board orientation, page
durations, and notice/KPI display switches. They manage users and technicians for
that same store. Admins and technicians cannot administer store settings.

Super Users use the persistent Working dealership selector to choose any active
store. The selector is visible even with one store. Switching preserves the
current page and Settings tab; all data requests use the new store context.
Super Users can also add, enable and disable dealerships from Settings → Stores.
Creating a store creates its display-settings row in the same transaction; it
does not create employees, users, demos or other operational fixtures. Store
codes are immutable. Disabling preserves records, removes the store from staff
selection and stops its public display data. The last active store is protected.

Saving store settings reloads staff identity so the selector includes newly added
stores and updated names. If the saved store is inactive, navigation selects an
accessible active store. Each change includes an atomic before/after audit entry
with its requesting user. Write permission is rechecked against current database
roles and memberships, not just the previously loaded screen.

Apply migration 010 before the corresponding API deployment. Migration 009 records
centrally approved global access changes; Super User is the existing `system-admin`
global role, assigned outside local store administration. See [users.md](users.md).

Tests use synthetic stores/accounts to check settings scope, stale roles, creation
and rollback, activation protection, restricted database grants, navigation and
selector behavior. Live dealership data is not used as test fixtures.
