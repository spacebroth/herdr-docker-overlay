// Renders the Docker Manager's real screens in a throwaway copy of the mod and asks Herdr to
// load it, so a drawing that throws is caught here rather than by a person opening the window.
//
//   node tools/render-check.mjs
//
// `herdr-app check` renders a mod once, which is a weak test: `init` sees `checking()` and
// returns before any docker call, so the screen draws its empty state and every row, action
// button, details panel and log line goes unexecuted. This script copies the mod, swaps its
// `main.js` for one that draws those parts with made-up containers, and checks that copy.
//
// The probe's own `main.js` lives below as a string because it must run in the copy, next to
// the mod's real adapters.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const MOD = "herdr-docker-overlay";
const source = join(root, "mods", MOD);

// Three containers, one line each, in the tab-separated shape `PS_TEMPLATE` asks for:
// id, name, image, state, status, ports, project, service, number, oneoff, workdir, health,
// running for.
const RUNNING = "abc123def456\t/aiacc-worker-postgres\tpostgres:16-alpine\trunning\tUp 2 hours\t0.0.0.0:6432->5432/tcp, :::6432->5432/tcp\taiacc-worker\tpostgres\t1\tfalse\t/Users/me/proj\t\tabout an hour ago";
const EXITED = "def456abc789\t/app\tsha256:0123456789ab\texited\tExited (1) 3 minutes ago\t\taiacc-worker\tapp\t2\tfalse\t/Users/me/proj\t\tabout an hour ago";
const HEALTHY = "fed789cba654\twiremock\twiremock/wiremock\trunning\tUp 5 minutes (healthy)\t8080/tcp\t\t\t\tfalse\t\t\tabout a minute ago";

// What the probe draws: the header, the list in every row state, the details panel with and
// without stats, and the log view in each of its four shapes.
const PROBE = `
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, settings } from "herdr";
import { header } from "./adapters/in/header.js";
import { containerList } from "./adapters/in/container-list.js";
import { details, emptyDetails } from "./adapters/in/details.js";
import { logsView, newLogScroll } from "./adapters/in/logs-view.js";
import { parsePs, groupContainers, listRows } from "./core/domain/containers.js";
import { parseStats, rates } from "./core/domain/stats.js";

const ROWS = [
  ${JSON.stringify(RUNNING)},
  ${JSON.stringify(EXITED)},
  ${JSON.stringify(HEALTHY)},
];

// The stats line docker prints, tab-separated like STATS_TEMPLATE asks.
const STATS = "aiacc-worker-postgres\\t0.42%\\t128MiB / 512MiB\\t25.00%\\t1.2kB / 3.4kB\\t0B / 0B\\t12";

const RECORDS = [
  { at: "12:00:01.123", text: "starting up", level: "info", seq: 0 },
  { at: "12:00:02.456", text: "connection refused", level: "error", seq: 1 },
  { at: "12:00:03.789", text: "retrying", level: "warn", seq: 2 },
];

const noop = () => {};

export default class Probe extends View {
  // A scroll handle is host state: Herdr refuses one made during render, so the probe makes
  // its own in init, as the real view does.
  init(_props, _cx) {
    this.scroll = newLogScroll();
  }

  render() {
    const t = theme();
    const mono = settings()?.font_family ?? "JetBrains Mono";
    const containers = parsePs(ROWS.join("\\n"));
    const groups = groupContainers(containers);
    const [postgres, app, wiremock] = containers;
    const warmingUp = { ...wiremock, health: "starting", status: "Up 2 seconds (health: starting)" };
    const warmingGroups = groupContainers([warmingUp]);
    const stats = rates(parseStats(STATS)[postgres.name], null, 0);
    const list = (state) => containerList(t, {
      groups,
      rows: listRows(groups),
      collapsed: new Set(),
      selectedId: null,
      hoverId: null,
      busy: {},
      ready: true,
      error: null,
      onSelect: noop,
      onToggleGroup: noop,
      onAction: noop,
      onHoverRow: noop,
      ...state,
    });
    return v_flex().size_full().bg(t.background).text_color(t.foreground)
      .child(header(t, {
        counts: "3 running · 3 total",
        query: "post",
        field: null,
        focused: false,
        actionError: null,
        updatedAt: "2 s ago",
        onRefresh: noop,
        onClose: noop,
        daemon: { name: "Docker Desktop", context: "desktop-linux", state: "unavailable" },
      }))
      .child(header(t, {
        counts: "3 running · 3 total", query: "", field: null, focused: false,
        actionError: null, updatedAt: "", sidebarHidden: true, onToggleSidebar: noop,
        onRefresh: noop, onClose: noop,
        colima: { status: { state: "running", cpu: 2, memory: 2 }, docker: "Available",
          busy: null, error: null, open: true, onSave: noop, onStart: noop, onStop: noop },
      }))
      // Every row shape: selected, hovered (which is where the action buttons appear), busy,
      // grouped, standalone, and the two states that show no rows at all.
      .child(list({ selectedId: postgres.id, hoverId: app.id }))
      .child(list({ hoverId: wiremock.id, busy: { [wiremock.id]: "Restarting…" } }))
      .child(list({ groups: warmingGroups, rows: listRows(warmingGroups) }))
      .child(list({ collapsed: new Set(groups.map((g) => g.name)) }))
      .child(list({ confirmDown: "aiacc-worker", onProjectAction: noop }))
      .child(list({ projectBusy: { "aiacc-worker": "Building…" }, onProjectAction: noop }))
      .child(list({ groups: groupContainers([], [{ name: "empty", workdir: "/tmp", files: ["/tmp/compose.yml"] }]), rows: listRows(groupContainers([], [{ name: "empty", workdir: "/tmp", files: ["/tmp/compose.yml"] }])), onProjectAction: noop }))
      .child(list({ ready: false }))
      .child(list({ error: "Cannot connect to the Docker daemon." }))
      // The details panel: with stats, without them, with a health warning, and for a stopped
      // container. Each draws a different mix of buttons and sections.
      .child(details(t, { c: postgres, stats, busy: false, confirmingRemove: false, home: "/Users/me", onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: postgres, stats, busy: false, confirmingRemove: false, detailsHidden: true, onToggleDetails: noop, home: "/Users/me", onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: app, stats: null, busy: true, busyLabel: "Restarting…", confirmingRemove: true, home: "/Users/me", onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: app, stats: null, busy: false, canRebuild: true, confirmingRemove: false, home: "/Users/me", onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: app, stats: null, busy: false, canRebuild: true, confirmingRebuild: true, confirmingRemove: false, home: "/Users/me", onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: app, stats: null, busy: true, busyLabel: "Building…", canRebuild: true, rebuilding: true, confirmingRemove: false, home: "/Users/me", onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: wiremock, stats: null, busy: false, confirmingRemove: false, home: null, onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(details(t, { c: warmingUp, stats: null, busy: false, confirmingRemove: false, home: null, onAction: noop, onCopy: noop, onConfirmRemove: noop, onCancelRemove: noop }))
      .child(emptyDetails(t, { ready: true, error: null }))
      .child(emptyDetails(t, { ready: false, error: null }))
      .child(emptyDetails(t, { ready: true, error: "Cannot connect to the Docker daemon." }))
      // The log view in its four shapes: lines, no output, still reading, and an error. Each
      // gets a name of its own, because a bar finds its area by that name alone.
      .child(logsView(t, { id: "probe-logs-a", scroll: this.scroll, records: RECORDS, follow: true, ready: true, error: null, mono, size: 11, onToggleFollow: noop, onClear: noop, onLogsTerminal: noop, onCopyAll: noop }))
      .child(logsView(t, { id: "probe-logs-nowrap", scroll: this.scroll, records: [{ ...RECORDS[0], text: "long log message ".repeat(100) }], follow: true, ready: true, error: null, mono, size: 11, timestamps: false, wrap: false, onToggleTimestamps: noop, onToggleWrap: noop, onToggleFollow: noop, onClear: noop, onLogsTerminal: noop, onCopyAll: noop }))
      .child(logsView(t, { id: "probe-logs-b", scroll: this.scroll, records: [], follow: false, ready: true, error: null, mono, size: 11, onToggleFollow: noop, onClear: noop, onLogsTerminal: noop, onCopyAll: noop }))
      .child(logsView(t, { id: "probe-logs-c", scroll: null, records: [], follow: true, ready: false, error: null, mono, size: 11, onToggleFollow: noop, onClear: noop, onLogsTerminal: noop, onCopyAll: noop }))
      .child(logsView(t, { id: "probe-logs-d", scroll: null, records: [], follow: true, ready: true, error: "container is restarting", mono, size: 11, onToggleFollow: noop, onClear: noop, onLogsTerminal: noop, onCopyAll: noop }));
  }
}
`;

const dir = mkdtempSync(join(tmpdir(), "herdr-docker-overlay-render-"));
try {
  cpSync(source, dir, { recursive: true });
  writeFileSync(
    join(dir, "mod.json"),
    `${JSON.stringify({ place: "none", title: "herdr-docker-overlay probe", overlay: { kind: "window", width: 900, height: 700 } }, null, 2)}\n`,
  );
  writeFileSync(join(dir, "main.js"), PROBE);

  const r = spawnSync("herdr-app", ["check", dir], { cwd: root, encoding: "utf8", timeout: 300000 });
  if (r.error?.code === "ENOENT") {
    console.log("render check: skipped (herdr-app is not on PATH)");
    process.exitCode = 0;
  } else if (r.status === 0) {
    console.log("render check: every screen drew");
  } else {
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
    // The copy's path is noise in a report; the mod's own files are what matter.
    console.log(out.split(dir).join(`mods/${MOD}`).split("\n").slice(0, 14).join("\n"));
    console.log("render check: FAILED");
    process.exitCode = 1;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
