# Dealership user administration

Managers open Settings → Users for the selected dealership. They can approve an ArrKann RV
email address, choose Technician, Admin or Manager, and enable or disable access
to that dealership. Search matches names and email addresses. The page loads on
entry and after changes; it does not poll.

| Role | Access |
| --- | --- |
| Technician | Shop progress, PDI, detail, work items, sublets, notes and blockers |
| Admin | Technician access plus demo, assignment and notice management |
| Manager | Admin access plus KPI, technician roster and user administration |
| Super User | Full administration of every active dealership, including stores added later; use the dealership selector to choose a store |

Super User is the staff-facing name for the existing global `system-admin` role.
The header and any local roster membership show this global access level rather
than just Manager. Corporate access remains supported. Global access is assigned
centrally and is not an option in local managers' role dropdowns. A Super User's
access to a store does not depend on a local membership, so a local membership's
disabled flag cannot revoke it. Company-wide account disabling still applies.

For an explicitly approved global promotion, apply migration 009 and run
`db/admin/grant_super_user.sql` with privileged administrative credentials and
parameters for the verified target UUID/email, requesting actor UUID and reason.
It only promotes an active, linked account whose ID and email both match. The
promotion and the global audit entry are atomic; rerunning an already completed
grant does not create duplicate events. The script contains no account credentials
and is not exposed by the staff API. Keep deployment-specific account assignments
out of schema migrations and retain existing local memberships.

Adding a user creates an application approval, not a Neon Auth account. Share the
store-specific link shown under Account setup. The user creates their own account
with the approved email through the existing sign-in screen, or resets their
password if an account already exists. This screen sends no email and does not
handle passwords. Pending approvals show "awaiting first sign-in".

Existing accounts retain their identity, credentials and other dealership access.
Names and emails are read-only when editing an existing membership. Disabling a
membership takes effect on subsequent authenticated requests, including requests
using an already-issued token; it does not erase historical work or the account.
Technician assignment names remain a separate roster on the Technicians page.

Only managers of the selected dealership can list or change its memberships.
Managers cannot remove their own manager access, or remove the last active manager
who has signed in. Pending accounts do not count as a replacement. Membership
changes serialize and recheck the actor's current permissions before writing.
Corporate/system administrator privileges and company-wide disabled accounts are
administered centrally and cannot be changed from this screen.

Apply `008_store_user_management.sql` before deploying the matching API. It adds
membership activation and change metadata, an append-only application audit of
old/new role and status with actor and timestamp, and staff-role grants. Existing
memberships remain active. No existing user identity or role is changed by the
migration. The API writes each change and its audit event in one transaction.

Synthetic database and component tests cover store isolation, existing account
reuse, role and status updates, stale actor permissions, lockout protection,
rollback on audit failure, and the manager form. They do not provision real Auth
accounts or change dealership users.

Deployment follow-up: the existing live `demo_board_api` and `demo_board_staff`
roles inherit `neon_superuser`, beyond the explicit grants tested here. The API
enforces user roles and dealership scope, but these database credentials are not
a least-privilege boundary. Audit their required grants and remove that inherited
role in a separate coordinated hardening change; changing it without checking all
application queries could disrupt the board. The user screen does not expose
database credentials or allow arbitrary SQL.
