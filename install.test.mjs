// install.mjs: what it copies and what it does to keys.json. Runs against a temporary home,
// so it never touches the real one.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeKeys, copyChanged, writeWhole } from "./install.mjs";

// The mod's folder is what is copied, tests left behind.
{
  const scratch = mkdtempSync(join(tmpdir(), "docker-install-"));
  try {
    const from = join(scratch, "from"), to = join(scratch, "to");
    mkdirSync(join(from, "core"), { recursive: true });
    writeFileSync(join(from, "main.js"), "// one");
    writeFileSync(join(from, "core", "a.js"), "// a");
    writeFileSync(join(from, "core", "a.test.mjs"), "// test");
    writeFileSync(join(from, "mod.json"), "{}");

    const first = copyChanged(from, to);
    assert.deepEqual(first.written.sort(), ["core/a.js", "main.js", "mod.json"]);
    assert.equal(first.same, 0);
    assert.equal(existsSync(join(to, "core", "a.test.mjs")), false, "a test is not installed");

    // Nothing changed: nothing is written.
    const again = copyChanged(from, to);
    assert.deepEqual(again.written, []);
    assert.equal(again.same, 3);

    // A file the repository dropped goes from the install; a test that was already there is
    // not touched by this (it was never copied).
    writeFileSync(join(from, "main.js"), "// two");
    rmSync(join(from, "core", "a.js"));
    const third = copyChanged(from, to);
    assert.deepEqual(third.written, ["main.js"]);
    assert.deepEqual(third.removed, ["core/a.js"]);
    assert.equal(readFileSync(join(to, "main.js"), "utf8"), "// two");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

// A key already bound to the same action is left, one taken by something else is reported
// and not replaced, and a free one is added to its section.
{
  const keys = {
    global: { "cmd-p": "mod.open:picker" },
    "layout:git-tools": { "cmd-l": "layout.toggle:git-log" },
  };
  const wanted = { global: { "cmd-l": "mod.open:docker-manager", "cmd-p": "mod.open:picker" } };
  const merged = mergeKeys(keys, wanted);
  assert.equal(merged.changed, true);
  assert.equal(merged.keys.global["cmd-l"], "mod.open:docker-manager");
  assert.equal(merged.keys.global["cmd-p"], "mod.open:picker");
  // The same binding is not a change; only the new one is reported.
  assert.deepEqual(merged.lines, ["cmd-l → mod.open:docker-manager (global)"]);
  // The layout section's own cmd-l is the person's: only global was asked about.
  assert.equal(merged.keys["layout:git-tools"]["cmd-l"], "layout.toggle:git-log");
}

// A key another section uses is not taken: global is what wins for a person's own window,
// and the layout section only applies while that layout is shown.
{
  const keys = { global: { "cmd-l": "terminal.search" } };
  const merged = mergeKeys(keys, { global: { "cmd-l": "mod.open:docker-manager" } });
  assert.equal(merged.changed, false);
  assert.equal(merged.keys.global["cmd-l"], "terminal.search");
  assert.match(merged.lines[0], /already terminal\.search/);
}

// A key the layout section binds is not touched when global is added: a more specific
// section wins while that layout shows, so a person's layout key keeps its meaning.
{
  const keys = { global: {}, "layout:git-tools": { "cmd-l": "layout.toggle:git-log" } };
  const merged = mergeKeys(keys, { global: { "cmd-l": "mod.open:docker-manager" } });
  assert.equal(merged.changed, true);
  assert.equal(merged.keys.global["cmd-l"], "mod.open:docker-manager");
  assert.equal(merged.keys["layout:git-tools"]["cmd-l"], "layout.toggle:git-log");
}

// An empty keys file gets its section made.
{
  const merged = mergeKeys({}, { global: { "cmd-l": "mod.open:docker-manager" } });
  assert.deepEqual(merged.keys, { global: { "cmd-l": "mod.open:docker-manager" } });
  assert.equal(merged.changed, true);
}

// Only the old Docker Manager binding is migrated; unrelated bindings remain untouched.
{
  const wanted = { global: { "cmd-l": "mod.open:herdr-docker-overlay" } };
  const merged = mergeKeys({ global: { "cmd-l": "mod.open:docker-manager" } }, wanted);
  assert.equal(merged.changed, true);
  assert.equal(merged.keys.global["cmd-l"], "mod.open:herdr-docker-overlay");
  const other = mergeKeys({ global: { "cmd-l": "terminal.search" } }, wanted);
  assert.equal(other.changed, false);
  assert.equal(other.keys.global["cmd-l"], "terminal.search");
}

// A whole write replaces the file, and the temp file it used is gone.
{
  const scratch = mkdtempSync(join(tmpdir(), "docker-keys-"));
  try {
    const file = join(scratch, "keys.json");
    writeFileSync(file, '{"old":true}');
    writeWhole(file, '{"new":true}\n');
    assert.equal(readFileSync(file, "utf8"), '{"new":true}\n');
    assert.equal(existsSync(`${file}.${String(process.pid)}.tmp`), false);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
