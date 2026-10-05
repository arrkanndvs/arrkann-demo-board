# Display caching

The API shares a 60-second bootstrap cache per dealership. Simultaneous requests
share one database read. Successful staff writes invalidate it, so active TV
boards refresh every 20 seconds after a status change or deletion.
Scheduled notice/date changes appear within roughly 80 seconds during polling
hours. KPI screens load one snapshot when opened, with no recurring polling or
visibility-triggered refresh. Every KPI button click, reopening, or reloading the screen loads again,
including after hours or on Sunday. The API's shared cache still applies.

Board automatic polling runs from 6 a.m. (inclusive) to 8 p.m.
(exclusive), Monday through Saturday, in America/Edmonton time. Sundays pause
automatic polling all day. This follows Calgary's daylight saving time
independently of the TV computer's timezone. The current screen and notice
rotation stay visible overnight and on Sunday. Opening a visible page loads it
once, including after hours or on Sunday; recurring polling and
visibility-triggered refreshes then pause. Same-origin archive events still
remove the row immediately but skip the extra database refresh outside polling
hours. Staff pages remain available after hours.

Polling resumes on the first timer tick after 6 a.m. Monday through Saturday
(within 20 seconds when the browser is awake). Hidden Board tabs also stop polling
and refresh when visible again during polling hours. Requests from the polling
timer cannot overlap; a request already running at 8 p.m. may finish.

At a fixed 0.25 CU, 14 hours Monday through Saturday in a 31-day month is
about 91–94.5 CU-hours (26–27 polling days), before idle timeout, staff activity,
and restarts. This schedule reduces compute
use but does not guarantee staying within a 100 CU-hour allowance. Changing the
browser from 15 to 20 seconds reduces API requests by 25%; the shared 60-second
database cache still limits database reads separately.

Notice images have a separate 24-hour in-memory cache capped at 64 MB and 128
entries. Bootstrap data is capped at 2 MB and 128 entries. Both use LRU eviction
and share pending reads; invalidated pending reads cannot refill the cache.
Failed reads back off for 30 seconds, limiting database retries during outages.
Caches are per API process and reset on restart; no additional service is needed.

Notice/image staff writes also invalidate the image cache. Image URLs include
the image's updated timestamp, allowing browsers to retain that version for a
year without repeatedly reading the database. Replacements get a new URL.
Legacy/mismatched URLs use a short cache lifetime. ETags permit empty 304 replies.
An already-downloaded public image cannot be recalled from a browser cache.

No database migration or billing changes are required. These changes reduce
future transfer; they cannot restore a Neon allowance already exhausted.
Tests use synthetic data and isolated PostgreSQL, never live demo records.
