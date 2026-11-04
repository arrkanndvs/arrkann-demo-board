# Portrait TV demo cards

Portrait mode shows up to seven demos per board page in the reading order of the
shop's existing magnets: customer and work at left, stock/VIN next, then unit and
technician assignments, with date/time and stage at right. Work text uses teal,
technician assignments use blue, and the date/time uses red. Completed work has a
check and a strike-through label. Existing stage and row colours remain. Sparse pages grow the cards up to approximately
360px tall. Landscape mode keeps its current row rendering and pagination.

Assigned protection work items appear beneath the customer and INT/EXT clean work.
Each option shows its name and completion indicator. Detail tasks and
unassigned catalog options are excluded; demos without assigned options add no
empty list. Pagination and card heights reserve space for the option rows.

Pagination measures the available schedule height and accounts for each day heading.
Shorter screens and pages with blockers may show fewer cards to retain readable
minimum card sizes. A day can continue on the next page; no demo is discarded.
Blockers appear in a dark red, full-width AT RISK banner at the top of the card.
The larger white note text wraps without truncation, and pagination reserves space
for its lines. The workflow stage remains separately visible on the right.
Ordinary job notes appear in a full-width Job Notes panel below the card fields.
Notes retain their text, line breaks and saved order, with wrapping and extra card
height for longer notes. Blocker notes stay in the AT RISK banner; empty job notes
and empty note panels are omitted.
Portrait pagination measures the rendered cards at the live schedule width,
including actual text wrapping and fonts. Notes too long for one card continue
on labelled continuation cards with customer/unit/date/status retained. Original
records are not changed. The display remeasures after data, font or size changes.
Notices remain in the existing display cycle. No API or database changes are needed.

Validation: the automated suite covers busy-day, day-heading, short-screen and
variable-height pagination, assigned-option filtering, individual completion
indicators, separate INT/EXT completion, both technician assignments, and legacy records without work items. Verify readability on the
physical portrait TV after refreshing, particularly with long option names.
