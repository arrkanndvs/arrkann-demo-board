import "./dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOARD_POLL_INTERVAL_MS, isDisplayPollingTime } from "../src/api/displayPolling";
import { startVisiblePolling } from "../src/api/visiblePolling";

test("Calgary polling starts at 6am and stops at 8pm in winter and summer", () => {
  for (const offset of ["-07:00", "-06:00"]) {
    const day = offset === "-07:00" ? "2026-01-05" : "2026-10-05";
    for (const [time, allowed] of [
      ["00:00:00", false], ["05:59:59", false], ["06:00:00", true],
      ["19:59:59", true], ["20:00:00", false], ["23:59:59", false],
    ] as const) {
      assert.equal(isDisplayPollingTime(new Date(`${day}T${time}${offset}`)), allowed);
    }
  }
  assert.equal(BOARD_POLL_INTERVAL_MS, 20_000);
});

// Use the historical fall transition so this fixture does not assume future timezone rules.
test("DST transition Sundays stay paused and Monday resumes at the correct Calgary 6am", () => {
  for (const iso of [
    "2026-03-08T08:59:59Z", // 1:59 MST, before spring jump
    "2026-03-08T09:00:00Z", // 3:00 MDT, after spring jump
    "2025-11-02T07:59:59Z", // 1:59 MDT, before fall repeat
    "2025-11-02T08:00:00Z", // 1:00 MST, after fall repeat
  ]) assert.equal(isDisplayPollingTime(new Date(iso)), false);
  assert.equal(isDisplayPollingTime(new Date("2026-03-08T11:59:59Z")), false);
  assert.equal(isDisplayPollingTime(new Date("2026-03-08T12:00:00Z")), false);
  assert.equal(isDisplayPollingTime(new Date("2025-11-02T12:59:59Z")), false);
  assert.equal(isDisplayPollingTime(new Date("2025-11-02T13:00:00Z")), false);
  assert.equal(isDisplayPollingTime(new Date("2026-03-09T11:59:59Z")), false);
  assert.equal(isDisplayPollingTime(new Date("2026-03-09T12:00:00Z")), true);
  assert.equal(isDisplayPollingTime(new Date("2025-11-03T12:59:59Z")), false);
  assert.equal(isDisplayPollingTime(new Date("2025-11-03T13:00:00Z")), true);
});

test("Sunday is determined in Calgary time, including when UTC is Saturday or Monday", () => {
  for (const day of ["2026-01-04", "2026-10-04"]) {
    const offset = day.includes("01-04") ? "-07:00" : "-06:00";
    for (const hour of [0, 6, 12, 19, 20, 23]) {
      assert.equal(isDisplayPollingTime(new Date(`${day}T${String(hour).padStart(2, "0")}:00:00${offset}`)), false);
    }
  }
  assert.equal(isDisplayPollingTime(new Date("2026-10-04T00:00:00Z")), true); // Saturday 6pm Calgary
  assert.equal(isDisplayPollingTime(new Date("2026-10-05T00:00:00Z")), false); // Sunday 6pm Calgary
});

function pollingHarness() {
  let tick: () => void = () => {};
  const originalSet = window.setInterval, originalClear = window.clearInterval;
  window.setInterval = ((callback: () => void, interval: number) => {
    assert.equal(interval, BOARD_POLL_INTERVAL_MS);
    tick = callback;
    return 1;
  }) as typeof window.setInterval;
  let cleared = false;
  window.clearInterval = () => { cleared = true; };
  const visible = (value: "visible" | "hidden") => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
    document.dispatchEvent(new window.Event("visibilitychange"));
  };
  visible("visible");
  return {
    tick: () => tick(), visible,
    get cleared() { return cleared; },
    restore() { window.setInterval = originalSet; window.clearInterval = originalClear; },
  };
}

test("an open TV pauses overnight, ignores visibility refreshes, resumes without a reload, and cleans up", async () => {
  const h = pollingHarness();
  let now = new Date("2026-10-05T19:59:59-06:00"), calls = 0;
  let finish: (() => void) | undefined;
  const stop = startVisiblePolling(async () => {
    calls++;
    await new Promise<void>(resolve => { finish = resolve; });
  }, BOARD_POLL_INTERVAL_MS, () => isDisplayPollingTime(now));
  try {
    assert.equal(calls, 1);
    h.tick();
    assert.equal(calls, 1); // no overlap with the initial read
    now = new Date("2026-10-05T20:00:00-06:00");
    finish!();
    await Promise.resolve(); await Promise.resolve();
    h.tick(); h.visible("hidden"); h.visible("visible");
    assert.equal(calls, 1);
    now = new Date("2026-10-06T05:59:59-06:00");
    h.tick();
    assert.equal(calls, 1);
    now = new Date("2026-10-06T06:00:00-06:00");
    h.visible("hidden"); h.tick();
    assert.equal(calls, 1);
    h.visible("visible");
    assert.equal(calls, 2);
    finish!();
    await Promise.resolve(); await Promise.resolve();
    h.tick();
    assert.equal(calls, 3);
    stop(); finish!();
    h.tick(); h.visible("visible");
    assert.equal(calls, 3);
    assert.equal(h.cleared, true);
  } finally { stop(); h.restore(); }
});

test("opening after hours loads once without recurring reads or retries, then resumes at 6am", async () => {
  const h = pollingHarness();
  let now = new Date("2026-10-05T21:00:00-06:00"), calls = 0;
  const stop = startVisiblePolling(async () => { calls++; }, BOARD_POLL_INTERVAL_MS, () => isDisplayPollingTime(now));
  try {
    assert.equal(calls, 1);
    await Promise.resolve(); await Promise.resolve();
    h.tick(); h.visible("hidden"); h.visible("visible");
    assert.equal(calls, 1);
    now = new Date("2026-10-06T06:00:00-06:00");
    h.tick();
    assert.equal(calls, 2);
  } finally { stop(); h.restore(); }
});

test("an open TV stays paused through Sunday and resumes Monday morning without a reload", async () => {
  const h = pollingHarness();
  let now = new Date("2026-10-03T19:59:59-06:00"), calls = 0;
  const stop = startVisiblePolling(async () => { calls++; }, BOARD_POLL_INTERVAL_MS, () => isDisplayPollingTime(now));
  try {
    assert.equal(calls, 1);
    await Promise.resolve(); await Promise.resolve();
    for (const iso of [
      "2026-10-03T20:00:00-06:00", "2026-10-04T06:00:00-06:00",
      "2026-10-04T12:00:00-06:00", "2026-10-04T19:59:59-06:00",
      "2026-10-05T05:59:59-06:00",
    ]) {
      now = new Date(iso);
      h.tick(); h.visible("hidden"); h.visible("visible");
      assert.equal(calls, 1);
    }
    now = new Date("2026-10-05T06:00:00-06:00");
    h.tick();
    assert.equal(calls, 2);
  } finally { stop(); h.restore(); }
});
