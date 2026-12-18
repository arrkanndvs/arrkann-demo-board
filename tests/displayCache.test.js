import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createReadCache } from "../server/readCache.js";
import { invalidateDisplayOnWrite } from "../server/displayInvalidation.js";
import { noticeImageUrl, prepareNoticeImage, sendNoticeImage } from "../server/noticeImageResponse.js";

test("many screens share one read, stores stay separate, and TTL refreshes", async () => {
  let time = 0, reads = 0;
  const cache = createReadCache({ ttlMs: 60, maxBytes: 100, now: () => time });
  const load = async () => ++reads;
  assert.deepEqual(await Promise.all(Array.from({ length: 20 }, () => cache.get("ACE", load))), Array(20).fill(1));
  assert.equal(await cache.get("ACE", load), 1);
  assert.equal(await cache.get("OTHER", load), 2);
  time = 60;
  assert.equal(await cache.get("ACE", load), 3);
});

test("a successful write invalidates cached data and fences off an old pending read", async () => {
  const cache = createReadCache({ ttlMs: 60, maxBytes: 100 });
  let complete;
  const old = cache.get("ACE", () => new Promise(resolve => { complete = resolve; }));
  await Promise.resolve();
  cache.clear();
  assert.equal(await cache.get("ACE", async () => "new"), "new");
  complete("old");
  await old;
  assert.equal(await cache.get("ACE", async () => "wrong"), "new");
});

test("byte and entry limits evict least recently used reads, oversized images aren't retained", async () => {
  const cache = createReadCache({ ttlMs: 60, maxBytes: 4, maxEntries: 2, sizeOf: value => value.length });
  await cache.get("a", async () => "aa");
  await cache.get("b", async () => "bb");
  await cache.get("a", async () => "wrong");
  await cache.get("c", async () => "cc");
  assert.equal(await cache.get("b", async () => "fresh"), "fresh");
  assert.equal(await cache.get("b", async () => "again"), "again");
});

test("quota errors back off instead of issuing a query for every screen", async () => {
  let time = 0, reads = 0;
  const cache = createReadCache({ ttlMs: 60, maxBytes: 100, retryMs: 30, now: () => time });
  const load = async () => { reads++; throw new Error("quota"); };
  for (let i = 0; i < 20; i++) await assert.rejects(cache.get("ACE", load), /quota/);
  assert.equal(reads, 1);
  time = 30;
  assert.equal(await cache.get("ACE", async () => "recovered"), "recovered");
});

test("only successful staff writes clear board data; notice writes clear images too", () => {
  let boards = 0, images = 0;
  const boardCache = { clear() { boards++; } }, imageCache = { clear() { images++; } };
  function finish(method, url, statusCode) {
    const res = Object.assign(new EventEmitter(), { statusCode });
    invalidateDisplayOnWrite({ method, url }, res, boardCache, imageCache);
    res.emit("finish");
  }
  finish("GET", "/api/staff/demos", 200);
  finish("PATCH", "/api/staff/demos/id", 403);
  finish("PATCH", "/api/staff/demos/id", 500);
  assert.equal(boards, 0);
  finish("PATCH", "/api/staff/demos/id", 200);
  assert.deepEqual([boards, images], [1, 0]);
  finish("PUT", "/api/staff/notices/id/image", 200);
  assert.deepEqual([boards, images], [2, 1]);
});

test("images have versioned URLs, immutable caching, and ETags with body-free 304 replies", () => {
  const image = prepareNoticeImage({ image_bytes: Buffer.from("image"), mime_type: "image/png", updated_at: "2026-10-05T12:00:00Z" });
  assert.notEqual(noticeImageUrl("id", image.version), noticeImageUrl("id", "2026-10-05T12:01:00Z"));
  function respond(headers, version) {
    const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(body) { this.body = body; } };
    sendNoticeImage({ headers }, res, image, version);
    return res;
  }
  const full = respond({}, image.version);
  assert.equal(full.statusCode, 200);
  assert.match(full.headers["Cache-Control"], /immutable/);
  assert.equal(full.body, image.bytes);
  const unchanged = respond({ "if-none-match": `W/${image.etag}` }, image.version);
  assert.equal(unchanged.statusCode, 304);
  assert.equal(unchanged.body, undefined);
  assert.equal(unchanged.headers["Content-Length"], undefined);
  assert.doesNotMatch(respond({}, "old-version").headers["Cache-Control"], /immutable/);
  assert.equal(prepareNoticeImage(undefined), null);
});
