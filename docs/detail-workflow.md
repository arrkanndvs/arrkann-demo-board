# Detail reset and reclaim

Unchecking the last completed Detail/Protection item resets Detail to Not Started
and clears the previous claim. It does not infer that the unit is still In Detail
from a previous Complete or In Detail status.

| Current progress | Stage |
| --- | --- |
| PDI complete; no Detail/Protection work completed; no fresh claim | Ready for Detail |
| PDI not started; no Detail/Protection work completed; tech assigned | Next: assigned tech |
| PDI in progress; no Detail/Protection work completed; no fresh claim | PDI: assigned tech |
| Some Detail/Protection work completed | In Detail |
| New explicit Detail claim | In Detail, including before PDI |
| PDI and all assigned work complete; sublets complete | Complete |

After a reset, **Mark In Detail** is available again. A detailer can reclaim the
unit when ready. Explicit claims with no checklist progress survive reloads and
admin saves; checkbox completion is not required to claim a unit.

The browser and server use the same Detail progress calculation. Active board
reads also compare the latest actual checklist reversal against the claim time.
This corrects records left stuck by the old behavior without changing their
history or running a data migration. A claim made after the reversal is respected.

Regression tests cover reset/ready/queued states, partial work, explicit reclaim,
pre-PDI claims, stale read correction, and preserved sublet/PDI behavior using
the actual schema and board SQL in isolated PostgreSQL.
