// Offline check: every *.test.mjs, then `herdr-app check` on the mod.
//   node tools/check.mjs
//
// Unlike a clock, a test file needs a real `node` rather than the mod's QuickJS, so each one
// runs on the runtime running this script (`process.execPath`). One line per file, then the
// totals; `herdr-app check` is skipped, not failed, when the app is not on PATH.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const MOD = "mods/herdr-docker-overlay";

// Generated icons hold no tests, and .git and node_modules are not ours to walk.
const SKIP_DIRS = new Set([".git", "node_modules", "icons"]);
function findTests(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) findTests(join(dir, entry.name), out); }
    else if (entry.name.endsWith(".test.mjs")) out.push(join(dir, entry.name));
  }
  return out;
}

const tests = findTests(root).sort();
const failed = [];
for (const file of tests) {
  const started = Date.now();
  const r = spawnSync(process.execPath, ["--test", file], { cwd: root, encoding: "utf8", timeout: 120000 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const ok = r.status === 0;
  const passed = /^ℹ pass (\d+)/m.exec(out)?.[1] ?? "?";
  const failedCount = /^ℹ fail (\d+)/m.exec(out)?.[1] ?? "?";
  if (!ok) failed.push(relative(root, file));
  console.log(`${ok ? "PASS" : "FAIL"} ${relative(root, file)} (${String(Date.now() - started)} ms) ${passed} passed, ${failedCount} failed`);
  if (!ok) console.log(out.trim().split("\n").slice(-30).join("\n"));
}
console.log(`tests: ${String(tests.length)} files, ${String(tests.length - failed.length)} passed${failed.length ? `, failed: ${failed.join(", ")}` : ""}`);

let checked = true;
const started = Date.now();
const r = spawnSync("herdr-app", ["check", MOD], { cwd: root, encoding: "utf8", timeout: 300000 });
if (r.error?.code === "ENOENT") {
  console.log(`herdr-app check ${MOD}: skipped (herdr-app is not on PATH)`);
} else {
  checked = r.status === 0;
  console.log(`herdr-app check ${MOD}: ${checked ? "passed" : "FAILED"} (${String(Date.now() - started)} ms)`);
  if (!checked) console.log(`${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-15).join("\n"));
}

// `herdr-app check` draws a mod's empty state; this draws every screen with containers in
// them, which is where a bad colour or a bad call actually throws.
const renderStarted = Date.now();
const rendered = spawnSync(process.execPath, [join(root, "tools", "render-check.mjs")], { cwd: root, encoding: "utf8", timeout: 300000 });
const renderOk = rendered.status === 0;
if (rendered.error?.code === "ENOENT") {
  console.log("render check: skipped (node is not on PATH)");
} else {
  console.log(`render check: ${renderOk ? "passed" : "FAILED"} (${String(Date.now() - renderStarted)} ms)`);
  if (!renderOk) console.log(`${rendered.stdout ?? ""}${rendered.stderr ?? ""}`.trim());
}
process.exitCode = failed.length === 0 && checked && renderOk ? 0 : 1;
