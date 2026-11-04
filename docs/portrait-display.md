# Portrait TV demo cards

Portrait mode shows up to seven demos per board page, with labelled work indicators,
larger customer names and times, separate stock/VIN and technician details, and the
existing stage and row colours. Sparse pages grow the cards up to approximately
360px tall. Landscape mode keeps its current row rendering and pagination.

Pagination measures the available schedule height and accounts for each day heading.
Shorter screens and pages with blockers may show fewer cards to retain readable
minimum card sizes. A day can continue on the next page; no demo is discarded.
Notices remain in the existing display cycle. No API or database changes are needed.

Validation: production TypeScript/Vite build and all 83 automated tests pass,
including new busy-day, day-heading and short-screen pagination regressions.
Browser visual validation is still required at 1080x1920 and 720x1280, with seven
demos, seven separate days, two demos, long names, sublets and blockers. The available
preview browser could not reach the local development server in this session.
