// containers.js: docker's list, grouped by Compose project, and the rows the panel draws.
// node --test: no app, no docker; the text is what `docker ps` printed on a real machine.
import assert from "node:assert/strict";
import {
  PS_TEMPLATE, parsePs, parseLine, parsePorts, portSummary, shortImage, dotOf, groupContainers,
  listRows, nextContainer, navigationDelta, summary, summaryText, STANDALONE, isUp, canStart, canStop, startupLabel,
} from "./containers.js";

// One real line: a compose service, healthy, published on IPv4 and IPv6.
const HEALTHY = [
  "91aceb2eb0e3", "aiacc-worker-postgres", "postgres:16-alpine", "running", "Up 4 hours (healthy)",
  "0.0.0.0:6432->5432/tcp, [::]:6432->5432/tcp", "aiacc-worker", "postgres", "1", "False",
  "/Users/alfa/PycharmProjects/aiacc-worker", "healthy", "2 days ago",
].join("\t");

// A plain container outside compose, with no published port.
const PLAIN = [
  "aa11bb22cc33", "sample-mcp-server", "aiacc-worker-app", "running", "Up 8 hours", "",
  "", "", "", "", "", "none", "8 hours ago",
].join("\t");

// An exposed port and no mapping: "8080/tcp".
const EXPOSED = [
  "dd44ee55ff66", "wiremock", "holomekc/wiremock-gui:3.13.217", "running", "Up 4 hours (healthy)",
  "8080/tcp, 8443/tcp, 0.0.0.0:8777->8777/tcp, [::]:8777->8777/tcp", "wiremock", "wiremock", "1",
  "False", "/Users/alfa/PycharmProjects/wiremock", "healthy", "2 days ago",
].join("\t");

const STOPPED = [
  "77aa88bb99cc", "old-worker", "acme/worker:1.4", "exited", "Exited (137) 3 days ago", "",
  "aiacc-worker", "worker", "1", "False", "/Users/alfa/PycharmProjects/aiacc-worker", "none",
  "3 days ago",
].join("\t");

const CLEAN_EXIT = [
  "11aa22bb33cc", "migrate", "acme/migrate:1.4", "exited", "Exited (0) 3 days ago", "",
  "aiacc-worker", "migrate", "2", "True", "/Users/alfa/PycharmProjects/aiacc-worker", "none",
  "3 days ago",
].join("\t");

// The template also reads Compose's configuration labels.
{
  assert.equal(PS_TEMPLATE.split("\t").length, 15);
  const c = parseLine(HEALTHY.split("\t"));
  assert.equal(c.name, "aiacc-worker-postgres");
  assert.equal(c.image, "postgres:16-alpine");
  assert.equal(c.state, "running");
  assert.equal(c.project, "aiacc-worker");
  assert.equal(c.service, "postgres");
  assert.equal(c.oneoff, false);
  assert.equal(c.workdir, "/Users/alfa/PycharmProjects/aiacc-worker");
  assert.equal(c.health, "healthy");
  assert.equal(c.dot, "running");
}

// Hidden sidebar includes folded projects, preserves the search and stops at either end.
{
  assert.equal(navigationDelta("up"), -1);
  assert.equal(navigationDelta("down"), 1);
  assert.equal(navigationDelta("left"), 0);
  const groups = groupContainers(parsePs([HEALTHY, PLAIN, EXPOSED, STOPPED].join("\n")));
  const collapsed = new Set(["aiacc-worker"]);
  const first = groups[0].containers[0];
  const second = groups[0].containers[1];
  assert.equal(nextContainer(groups, { collapsed, includeFolded: true, selectedId: first.id }).id, second.id);
  assert.equal(nextContainer(groups, { collapsed, selectedId: first.id }).name, "wiremock");
  assert.equal(nextContainer(groups, { includeFolded: true, query: "postgres", selectedId: first.id }).id, first.id);
  assert.equal(nextContainer(groups, { includeFolded: true, query: "missing" }), null);
  assert.equal(nextContainer(groups, { includeFolded: true, selectedId: first.id, delta: -1 }).id, first.id);
  assert.equal(nextContainer(groups, { includeFolded: true, selectedId: "missing" }).id, first.id);
}

{
  const c = parseLine(`${HEALTHY}\t/tmp/a.yml,/tmp/b.yml\t/tmp/dev.env`.split("\t"));
  assert.equal(c.configFiles, "/tmp/a.yml,/tmp/b.yml");
  assert.equal(c.environmentFile, "/tmp/dev.env");
  const groups = groupContainers([], [{ name: "empty", workdir: "/tmp", files: ["/tmp/a.yml"] }]);
  assert.equal(groups[0].total, 0);
  assert.equal(listRows(groups)[0].group.name, "empty");
  assert.equal(listRows(groups, { query: "other" }).length, 0);
}

// A field that holds a tab would shift every later field, which is why `\t` is the separator
// and why docker escapes one in a name; a short line is still read, with its gaps empty.
{
  const c = parseLine(["id", "name", "img", "exited"]);
  assert.equal(c.state, "exited");
  assert.equal(c.project, "");
  assert.equal(c.health, null);
  assert.equal(c.oneoff, false);
}

// Ports: IPv6's repeat of the same mapping is dropped, an exposed port keeps its own shape,
// and a host that is every interface is kept as data (the chip drops it).
{
  assert.deepEqual(parsePorts("0.0.0.0:6432->5432/tcp, [::]:6432->5432/tcp"), [
    { host: "0.0.0.0", hostPort: "6432", containerPort: "5432", proto: "tcp", exposed: false },
  ]);
  assert.deepEqual(parsePorts("8080/tcp, 8443/tcp"), [
    { host: null, hostPort: null, containerPort: "8080", proto: "tcp", exposed: true },
    { host: null, hostPort: null, containerPort: "8443", proto: "tcp", exposed: true },
  ]);
  assert.deepEqual(parsePorts("127.0.0.1:5432->5432/tcp"), [
    { host: "127.0.0.1", hostPort: "5432", containerPort: "5432", proto: "tcp", exposed: false },
  ]);
  assert.deepEqual(parsePorts(""), []);
  assert.equal(portSummary(parsePorts("0.0.0.0:6432->5432/tcp, 9000/tcp")), "6432→5432, 9000");
}

// An image keeps its tag and loses a registry; a digest keeps its first 12.
{
  assert.equal(shortImage("postgres:16-alpine"), "postgres:16-alpine");
  assert.equal(shortImage("ghcr.io/acme/app:1.2"), "app:1.2");
  assert.equal(shortImage("sha256:4f3c2b1a9e8d7c6b5a4f"), "4f3c2b1a9e8d");
  assert.equal(shortImage(""), "");
}

// A dot: green when up, red only when it failed, grey for a clean stop or one never started.
{
  const dot = (state, status, health) => dotOf({ state, status, health });
  assert.equal(dot("running", "Up 4 hours", "healthy"), "running");
  assert.equal(dot("running", "Up 4 hours (unhealthy)", "unhealthy"), "error");
  assert.equal(dot("exited", "Exited (1) 2 days ago", null), "error");
  assert.equal(dot("exited", "Exited (0) 2 days ago", null), "stopped");
  assert.equal(dot("created", "Created", null), "stopped");
  assert.equal(dot("restarting", "Restarting (1) 3 seconds ago", null), "warning");
  assert.equal(dot("paused", "Up 2 hours (Paused)", null), "paused");
  assert.equal(dot("dead", "Dead", null), "error");
}

// What each state allows: a paused container is stopped, not started, and a dead one is
// only removable.
{
  assert.equal(isUp({ state: "running" }), true);
  assert.equal(isUp({ state: "paused" }), false);
  assert.equal(canStop({ state: "running" }), true);
  assert.equal(canStop({ state: "exited" }), false);
  assert.equal(canStart({ state: "exited" }), true);
  assert.equal(canStart({ state: "created" }), true);
  assert.equal(canStart({ state: "running" }), false);
}

// Only known startup transitions animate; terminal states keep their status indicators.
{
  assert.equal(startupLabel({ state: "starting", health: "unhealthy" }), "Starting…");
  assert.equal(startupLabel({ state: "restarting" }), "Restarting…");
  assert.equal(startupLabel({ state: "created" }, true), "Starting…");
  assert.equal(startupLabel({ state: "created" }), null);
  const checking = parseLine(HEALTHY.replace("(healthy)", "(health: starting)").replace("\thealthy\t", "\tstarting\t").split("\t"));
  assert.equal(startupLabel(checking), "Starting…");
  assert.equal(startupLabel({ ...checking, health: null }), "Starting…");
  assert.equal(startupLabel({ ...checking, health: "unhealthy" }), null);
  assert.equal(startupLabel(parseLine(HEALTHY.split("\t")), true), null);
  assert.equal(startupLabel(parseLine(PLAIN.split("\t")), true), null);
  assert.equal(startupLabel(parseLine(STOPPED.split("\t")), true), null);
  assert.equal(startupLabel({ state: "paused", health: "starting" }), null);
}

// Grouping: compose projects first by name, standalone last, the running rows above the
// stopped ones, and the project's worst dot on its header.
{
  const all = parsePs([HEALTHY, PLAIN, EXPOSED, STOPPED, CLEAN_EXIT].join("\n"));
  assert.equal(all.length, 5);
  const groups = groupContainers(all);
  assert.deepEqual(groups.map((g) => g.name), ["aiacc-worker", "wiremock", STANDALONE]);
  assert.equal(groups[0].total, 3);
  assert.equal(groups[0].up, 1);
  assert.equal(groups[0].workdir, "/Users/alfa/PycharmProjects/aiacc-worker");
  assert.equal(groups[0].dot, "error", "an exited failure is the worst in its project");
  // Running first, then by name: the one-off migrate is above old-worker.
  assert.deepEqual(groups[0].containers.map((c) => c.name), ["aiacc-worker-postgres", "migrate", "old-worker"]);
  assert.equal(groups[2].standalone, true);
  assert.deepEqual(groups[2].containers.map((c) => c.name), ["sample-mcp-server"]);
}

// Rows: a header before each project's containers, and a fold drops the rows but keeps the
// header with its count.
{
  const groups = groupContainers(parsePs([HEALTHY, PLAIN, EXPOSED, STOPPED].join("\n")));
  const rows = listRows(groups);
  assert.deepEqual(rows.map((r) => `${r.kind}:${r.kind === "group" ? r.group.name : r.container.name}`), [
    "group:aiacc-worker",
    "container:aiacc-worker-postgres",
    "container:old-worker",
    "group:wiremock",
    "container:wiremock",
    "group:standalone",
    "container:sample-mcp-server",
  ]);
  const folded = listRows(groups, { collapsed: new Set(["aiacc-worker"]) });
  assert.deepEqual(folded.filter((r) => r.kind === "group").map((r) => r.group.name), ["aiacc-worker", "wiremock", "standalone"]);
  assert.equal(folded.filter((r) => r.kind === "container" && r.group.name === "aiacc-worker").length, 0);
}

// Search: a name, an image, a service, a port, or a project; a project with no matching
// container says nothing, and a matching project name shows all of its rows.
{
  const groups = groupContainers(parsePs([HEALTHY, PLAIN, EXPOSED, STOPPED].join("\n")));
  const names = (q) => listRows(groups, { query: q }).filter((r) => r.kind === "container").map((r) => r.container.name);
  assert.deepEqual(names("redis"), []);
  assert.deepEqual(names("postgres"), ["aiacc-worker-postgres"]);
  assert.deepEqual(names("6432"), ["aiacc-worker-postgres"]);
  assert.deepEqual(names("WIREMOCK"), ["wiremock"]);
  // The image "aiacc-worker-app" matches too, so the standalone row comes with them.
  assert.deepEqual(names("worker"), ["aiacc-worker-postgres", "old-worker", "sample-mcp-server"]);
  // A project name alone shows every row it holds.
  assert.deepEqual(names("aiacc-worker").length, 3);
}

// The header's numbers, and that a failing container is called out.
{
  const all = parsePs([HEALTHY, PLAIN, EXPOSED, STOPPED].join("\n"));
  assert.deepEqual(summary(all), { total: 4, up: 3, down: 1, unhealthy: 1 });
  assert.equal(summaryText(all), "3 running · 4 total · 1 failing");
  assert.equal(summaryText(parsePs(HEALTHY)), "1 running · 1 total");
}

// No docker output at all is an empty list, not a crash.
{
  assert.deepEqual(parsePs(""), []);
  assert.deepEqual(parsePs("\n\n"), []);
  assert.deepEqual(groupContainers([]), []);
  assert.deepEqual(listRows([]), []);
}
