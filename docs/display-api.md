# Display API

The TV frontend no longer needs direct database credentials. It calls a small server-side API which reads Neon and returns only display-safe data for one dealership.

## Current development services

Frontend:
- https://arrkann-demo-board.onrender.com

API:
- https://arrkann-demo-board-api.onrender.com

Development dealership:
- ACE — Calgary East

## Endpoint

`GET /api/display/bootstrap?dealership=ACE`

Returns:
- dealership identity/settings
- all non-archived Demo records for that dealership from the start of today in the dealership's timezone, with no future-date cutoff
- latest KPI period for that dealership
- active dealership/selected/corporate Notices visible to that dealership

The Board refreshes every 20 seconds during its scheduled polling hours.
The authenticated staff bootstrap uses the same upcoming-demo query, so Demo maintenance can view and edit demos scheduled beyond three weeks. Shop Status can still apply its Today/This Week/All Upcoming filters, and the TV board paginates upcoming demos.
The KPI display loads when accessed and reloads whenever its KPI button is clicked, including while already open. It does not poll while left open.
See display-caching.md for cache behavior and the overnight/Sunday pause.

## Database role

The API should connect as `demo_board_api`, a dedicated read-only Postgres role. It has SELECT access only to the display tables required by the endpoint.

Do not use the Neon owner connection string in Render unless temporarily troubleshooting.

## Render configuration

The API service requires:
- `DATABASE_URL` — Neon development connection string using role `demo_board_api`
- `DEFAULT_DEALERSHIP_CODE=ACE`
- `ALLOWED_ORIGINS=https://arrkann-demo-board.onrender.com`
- `NODE_ENV=production`

The frontend build uses:
- `VITE_API_BASE_URL=https://arrkann-demo-board-api.onrender.com`
- `VITE_DEALERSHIP_CODE=ACE`

## Security boundary

The React browser never receives Neon credentials.

The display endpoint applies the dealership filter in SQL before returning data. Staff write APIs will require authentication and dealership authorization before they are added.

The current display endpoint is intentionally read-only. User editing remains on mock/local UI until authenticated write endpoints are implemented.

## VIN suffix

VIN entry accepts the full 17-character VIN or its last 8 alphanumeric characters.
Full VINs are reduced to their last **8 characters** before saving and display. The historical
`vinLast6` API property and `vin_last6` database column retain their names for
compatibility, but now carry eight characters for new or corrected records.
Apply migration 007 before deploying. Existing six-character values remain
unchanged until staff supply the missing characters; unrelated edits may retain
that same legacy value. New records and changed VINs require eight characters.
