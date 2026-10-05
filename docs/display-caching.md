# Display caching

The API shares a 60-second bootstrap cache per dealership. Simultaneous requests
share one database read. Successful staff writes invalidate it, so active TV
boards retain their normal 15-second refresh after a status change or deletion.
Scheduled notice/date changes appear within roughly 75 seconds. KPI screens
retain their 60-second refresh. Hidden board/KPI tabs stop polling and refresh
when visible again. Requests from the polling timer cannot overlap.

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
