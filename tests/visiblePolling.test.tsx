import "./dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { startVisiblePolling } from "../src/api/visiblePolling";

test("hidden tabs pause, becoming visible refreshes, slow requests don't overlap, cleanup stops polling", async () => {
  let tick: () => void = () => {}, calls = 0, finish: (() => void) | undefined;
  const originalSet = window.setInterval, originalClear = window.clearInterval;
  window.setInterval = ((callback: () => void) => { tick = callback; return 1; }) as typeof window.setInterval;
  let cleared = false;
  window.clearInterval = () => { cleared = true; };
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  const stop = startVisiblePolling(async () => { calls++; await new Promise<void>(resolve => { finish = resolve; }); }, 15_000);
  try {
    tick();
    assert.equal(calls, 0);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new window.Event("visibilitychange"));
    assert.equal(calls, 1);
    tick();
    assert.equal(calls, 1);
    finish!();
    await Promise.resolve(); await Promise.resolve();
    tick();
    assert.equal(calls, 2);
    stop();
    finish!();
    document.dispatchEvent(new window.Event("visibilitychange"));
    tick();
    assert.equal(calls, 2);
    assert.ok(cleared);
  } finally {
    stop();
    window.setInterval = originalSet;
    window.clearInterval = originalClear;
  }
});
