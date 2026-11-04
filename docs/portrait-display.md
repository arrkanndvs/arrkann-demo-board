# Portrait TV demo cards

Portrait mode shows up to seven demos per board page, with labelled work indicators,
larger customer names and times, separate stock/VIN and technician details, and the
existing stage and row colours. Sparse pages grow the cards up to approximately
360px tall. Landscape mode keeps its current row rendering and pagination.

Assigned protection work items appear in a ProPak options list beneath the work
status row. Each option shows its name and completion indicator. Detail tasks and
unassigned catalog options are excluded; demos without assigned options add no
empty list. Pagination and card heights reserve space for the option rows.

Pagination measures the available schedule height and accounts for each day heading.
Shorter screens and pages with blockers may show fewer cards to retain readable
minimum card sizes. A day can continue on the next page; no demo is discarded.
Notices remain in the existing display cycle. No API or database changes are needed.

Validation: the automated suite covers busy-day, day-heading, short-screen and
variable-height pagination, assigned-option filtering, individual completion
indicators, and legacy records without work items. Verify readability on the
physical portrait TV after refreshing, particularly with long option names.
