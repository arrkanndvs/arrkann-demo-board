export function invalidateDisplayOnWrite(req, res, bootstrapCache, imageCache) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)
    || !req.url.startsWith("/api/staff/")) return;
  res.once("finish", () => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      bootstrapCache.clear();
      if (req.url.startsWith("/api/staff/notices")) imageCache.clear();
    }
  });
}
