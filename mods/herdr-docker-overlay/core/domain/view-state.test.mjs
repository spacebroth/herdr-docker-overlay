import assert from "node:assert/strict";
import { snapshotView, scrollItemFor } from "./view-state.js";

const view = {
  ready: true, containers: [{ id: "a" }], error: null, updatedAt: 1,
  selectedId: "a", sidebarHidden: true, detailsHidden: true, query: "db", stats: {}, statsAt: 1,
  logsId: "a", logs: [{ text: "line" }], logsSeq: 1, follow: false,
  logsReady: true, logsError: null, logsAt: 1, clearedAt: { a: "stamp" },
  busy: { a: "transient" },
};
const saved = snapshotView(view, { y: 100, height: 400 });
view.containers[0].id = "changed";
view.logs.push({ text: "new" });
view.clearedAt.a = "changed";
assert.equal(saved.containers[0].id, "a");
assert.equal(saved.logs.length, 1);
assert.equal(saved.clearedAt.a, "stamp");
assert.equal(saved.sidebarHidden, true);
assert.equal(saved.detailsHidden, true);
assert.equal(saved.follow, false);
assert.equal(saved.busy, undefined);
assert.equal(scrollItemFor(saved.scrollPosition, 100), 25);
assert.equal(scrollItemFor({ y: 500, height: 400 }, 100), 99);
assert.equal(scrollItemFor(null, 100), 0);
