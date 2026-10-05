import { createHash } from "node:crypto";

export function noticeImageUrl(id, updatedAt) {
  return `/api/display/notices/${id}/image?v=${encodeURIComponent(new Date(updatedAt).toISOString())}`;
}

export function prepareNoticeImage(row) {
  if (!row) return null;
  return {
    bytes: row.image_bytes,
    mimeType: row.mime_type,
    version: new Date(row.updated_at).toISOString(),
    etag: `"${createHash("sha256").update(row.image_bytes).digest("hex")}"`,
  };
}

export function sendNoticeImage(req, res, image, requestedVersion) {
  res.setHeader("Content-Type", image.mimeType);
  res.setHeader("ETag", image.etag);
  res.setHeader("Cache-Control", requestedVersion === image.version
    ? "public, max-age=31536000, immutable"
    : "public, max-age=60, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const matches = String(req.headers["if-none-match"] || "").split(",").map(value => value.trim());
  if (matches.includes("*") || matches.some(value => value.replace(/^W\//, "") === image.etag)) {
    res.statusCode = 304;
    res.end();
    return;
  }
  res.statusCode = 200;
  res.setHeader("Content-Length", image.bytes.length);
  res.end(image.bytes);
}
