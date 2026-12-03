import { readdirSync, readFileSync, statSync, existsSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const MOD = "herdr-docker-overlay";
const here = dirname(fileURLToPath(import.meta.url));

function files(root, out = [], base = root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) { if (entry.name !== "node_modules" && entry.name !== ".git") files(path, out, base); }
    else if (entry.isFile()) out.push(relative(base, path));
  }
  return out.sort();
}

const isTest = (name) => name.endsWith(".test.mjs");

// Copies what differs, writes whole files through a temporary name, and removes the scripts
// the repository no longer has, so a deleted module does not keep running.
export function copyChanged(from, to) {
  const source = files(from).filter((rel) => !isTest(rel));
  const written = [], pending = [];
  let same = 0;
  for (const rel of source) {
    const data = readFileSync(join(from, rel));
    const target = join(to, rel);
    let old = null;
    try { old = readFileSync(target); } catch { /* not there yet */ }
    if (old && old.equals(data)) { same++; continue; }
    const dir = dirname(target);
    mkdirSync(dir, { recursive: true });
    const temp = join(dir, `.${rel.split("/").at(-1)}.${String(process.pid)}.tmp`);
    pending.push({ temp, target, rel });
    writeFileSync(temp, data);
  }
  for (const { temp, target, rel } of pending) { renameSync(temp, target); written.push(rel); }
  const keep = new Set(source);
  const removed = [];
  if (existsSync(to)) {
    // Only this mod's own scripts: an .js under the mod folder that is no longer shipped.
    for (const rel of files(to)) {
      if (rel.endsWith(".js") && !keep.has(rel)) {
        try { unlinkSync(join(to, rel)); removed.push(rel); } catch { /* gone already */ }
      }
    }
  }
  return { written, same, removed };
}

const copyReport = ({ written, same, removed }) =>
  `${String(written.length)} copied, ${String(same)} unchanged${removed.length ? `, ${String(removed.length)} removed` : ""}`;

// The text a binding object compares by: a plain action or the full command object.
const text = (action) => (typeof action === "string" ? action : JSON.stringify(action));

// mergeKeys(keys, wanted) → { keys, changed, lines }: adds `wanted` ({section: {key: action}})
// to `keys` and reports what it did. A key bound to the same action is skipped; a key taken
// in its section or in a section that shadows it stays the person's. Pure.
export function mergeKeys(keys, wanted) {
  const out = structuredClone(keys), lines = [];
  let changed = false;
  for (const [section, binds] of Object.entries(wanted)) {
    for (const [key, action] of Object.entries(binds)) {
      if (text(out[section]?.[key]) === text(action)) continue;
      if (section === "global" && key === "cmd-l" && action === "mod.open:herdr-docker-overlay" && out[section]?.[key] === "mod.open:docker-manager") {
        out[section][key] = action;
        changed = true;
        lines.push(`${key} → ${text(action)} (${section}): migrated from docker-manager`);
        continue;
      }
      const taken = [section, "global", "terminal"].find((s) => out[s]?.[key] !== undefined);
      if (taken) {
        lines.push(`${key} is already ${text(out[taken][key])} (${taken}): left as it is. Bind ${text(action)} to another key in keys.json.`);
        continue;
      }
      (out[section] ??= {})[key] = action;
      changed = true;
      lines.push(`${key} → ${text(action)} (${section})`);
    }
  }
  return { keys: out, changed, lines };
}

// Writes whole or not at all: a failed write leaves the old file as it was.
export function writeWhole(path, textValue) {
  const temp = `${path}.${String(process.pid)}.tmp`;
  try {
    writeFileSync(temp, textValue);
    renameSync(temp, path);
  } catch (error) {
    try { unlinkSync(temp); } catch { /* nothing to clean */ }
    throw error;
  }
}

// install({ home, log, warn }) → exit code. The mod is copied and checked; the key is added
// only when keys.json is there to add it to.
export function install({ home, log = console.log, warn = console.error }) {
  const target = join(home, "mods", MOD);
  try {
    mkdirSync(target, { recursive: true });
    log(copyReport(copyChanged(join(here, "mods", MOD), target)));
  } catch (error) {
    warn(`Cannot copy to ${target}: ${error.message}. Files already there are whole.`);
    return 1;
  }

  const checked = spawnSync("herdr-app", ["check", target], { stdio: "inherit" });
  if (checked.error?.code === "ENOENT") log("herdr-app is not on PATH: the mod is copied but was not checked.");
  else if (checked.status !== 0) return checked.status ?? 1;

  const keysFile = join(home, "keys.json");
  if (!existsSync(keysFile) || !statSync(keysFile).isFile()) {
    log(`No ${keysFile} yet: open Herdr once, then run this again to add ${MOD}'s key.`);
    return 0;
  }
  try {
    const merged = mergeKeys(JSON.parse(readFileSync(keysFile, "utf8")), JSON.parse(readFileSync(join(here, "keys.json"), "utf8")));
    for (const line of merged.lines) log(line);
    if (merged.changed) writeWhole(keysFile, `${JSON.stringify(merged.keys, null, 2)}\n`);
  } catch (error) {
    warn(`Cannot add the key to ${keysFile}: ${error.message}. It is unchanged.`);
    return 1;
  }
  log(`Docker Manager is installed. Press cmd-l (or open the palette and type "docker") to open it.`);
  return 0;
}

// Run as a script, not imported by a test.
const invoked = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (invoked) {
  const home = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
  process.exitCode = install({ home });
}
