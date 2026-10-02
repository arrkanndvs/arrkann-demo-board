import "./dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { announceDemoArchived, subscribeDemoArchived, excludeArchivedDemos } from "../src/api/demoChanges";

test("deletion updates this page immediately and filters stale reads", () => {
  const messages: string[] = [];
  const unsubscribe = subscribeDemoArchived((id) => messages.push(id));
  announceDemoArchived("deleted-here");
  assert.deepEqual(messages, ["deleted-here"]);
  assert.deepEqual(excludeArchivedDemos([{ id: "deleted-here" }, { id: "keep" }]), [{ id: "keep" }]);
  unsubscribe();
  announceDemoArchived("after-unsubscribe");
  assert.equal(messages.length, 1);
});
test("other open tabs process storage notifications; malformed events are ignored", () => {
  const messages: string[] = [];
  const unsubscribe = subscribeDemoArchived((id) => messages.push(id));
  for (const newValue of ["invalid", JSON.stringify({ id: 4 }), JSON.stringify({ id: "deleted-in-other-tab" })]) {
    window.dispatchEvent(new StorageEvent("storage", { key: "arrkann-demo-archived", newValue }));
  }
  assert.deepEqual(messages, ["deleted-in-other-tab"]);
  assert.deepEqual(excludeArchivedDemos([{ id: "deleted-in-other-tab" }, { id: "keep" }]), [{ id: "keep" }]);
  unsubscribe();
});
