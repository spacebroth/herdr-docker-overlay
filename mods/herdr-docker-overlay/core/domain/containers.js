// The Go template `docker ps -a --format` is given. Compose's labels are printed one by one:
// `.Labels` is a comma-separated blob whose values contain commas (config files), so it
// cannot be split back into labels.
export const PS_TEMPLATE = [
  "{{.ID}}", "{{.Names}}", "{{.Image}}", "{{.State}}", "{{.Status}}", "{{.Ports}}",
  '{{.Label "com.docker.compose.project"}}',
  '{{.Label "com.docker.compose.service"}}',
  '{{.Label "com.docker.compose.container-number"}}',
  '{{.Label "com.docker.compose.oneoff"}}',
  '{{.Label "com.docker.compose.project.working_dir"}}',
  "{{.HealthStatus}}",
  "{{.RunningFor}}",
  '{{.Label "com.docker.compose.project.config_files"}}',
  '{{.Label "com.docker.compose.project.environment_file"}}',
].join("\t");

const DOT = {
  running: "running",
  paused: "paused",
  restarting: "warning",
  removing: "warning",
  created: "stopped",
  exited: "stopped",
  dead: "error",
};

// An exited container is red only when it failed: "Exited (0)" is a clean stop.
function exitedCleanly(status) {
  const code = /Exited \((\d+)\)/.exec(status ?? "")?.[1];
  return code === undefined || code === "0";
}

export function dotOf(c) {
  if (c.health === "unhealthy") return "error";
  if (c.state === "exited" && !exitedCleanly(c.status)) return "error";
  return DOT[c.state] ?? "stopped";
}

export const STARTING_LABEL = "Starting…";

export function startupLabel(c, composeStarting = false) {
  if (c.state === "restarting") return "Restarting…";
  if (c.state === "starting" || (c.state === "created" && composeStarting)) return STARTING_LABEL;
  if (c.state === "running" && (c.health === "starting" || (!c.health && /\(health: starting\)/i.test(c.status)))) {
    return STARTING_LABEL;
  }
  return null;
}

// Running or not: only "running" takes a Terminal, Stop and Restart; "paused" and
// "restarting" are in between, so they are not "up".
export const isUp = (c) => c.state === "running";
export const canStop = (c) => c.state === "running" || c.state === "paused" || c.state === "restarting";
export const canStart = (c) => c.state === "exited" || c.state === "created" || c.state === "dead";

// A published port, "0.0.0.0:6432->5432/tcp" or an exposed one, "8080/tcp". Docker prints
// the same mapping twice, once for IPv4 and once for IPv6 (`[::]:6432->5432/tcp`); the IPv6
// copy is dropped. `host` is null when nothing is published to the host.
export function parsePorts(text) {
  const out = [];
  const seen = new Set();
  for (const raw of (text ?? "").split(",")) {
    const item = raw.trim();
    if (!item) continue;
    const arrow = item.indexOf("->");
    if (arrow === -1) {
      const [port, proto = "tcp"] = item.split("/");
      const key = `exposed:${port}/${proto}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ host: null, hostPort: null, containerPort: port, proto, exposed: true });
      continue;
    }
    const left = item.slice(0, arrow), right = item.slice(arrow + 2);
    const [containerPort, proto = "tcp"] = right.split("/");
    const cut = left.lastIndexOf(":");
    const host = cut === -1 ? null : left.slice(0, cut);
    const hostPort = cut === -1 ? left : left.slice(cut + 1);
    // The IPv6 spelling of the same mapping.
    if (host === "[::]" && seen.has(`${hostPort}:${containerPort}/${proto}`)) continue;
    const key = `${hostPort}:${containerPort}/${proto}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ host, hostPort, containerPort, proto, exposed: false });
  }
  return out;
}

export function portSummary(ports) {
  return ports
    .map((p) => (p.exposed ? p.containerPort : `${p.hostPort}→${p.containerPort}`))
    .join(", ");
}

// "postgres:16-alpine" stays; "ghcr.io/acme/app:1.2" loses the registry, and a bare digest
// keeps its first 12 characters.
export function shortImage(image) {
  const text = image ?? "";
  if (text.startsWith("sha256:")) return text.slice(7, 19);
  const slash = text.lastIndexOf("/");
  const tail = slash === -1 ? text : text.slice(slash + 1);
  return tail || text;
}

// One line of `docker ps` as a container. `fields` may be short when an older docker prints
// fewer; missing parts read as "".
export function parseLine(fields) {
  const f = (i) => fields[i] ?? "";
  const ports = parsePorts(f(5));
  const c = {
    id: f(0),
    name: f(1),
    image: f(2),
    state: f(3) || "unknown",
    status: f(4),
    ports,
    portText: portSummary(ports),
    project: f(6),
    service: f(7),
    number: f(8),
    oneoff: f(9).toLowerCase() === "true",
    workdir: f(10),
    health: f(11) === "none" || f(11) === "" ? null : f(11),
    runningFor: f(12),
    configFiles: f(13),
    environmentFile: f(14),
  };
  c.dot = dotOf(c);
  return c;
}

export function parsePs(text) {
  const out = [];
  for (const line of (text ?? "").split("\n")) {
    if (!line.trim()) continue;
    const fields = line.split("\t");
    if (fields.length < 4) continue;
    out.push(parseLine(fields));
  }
  return out;
}

export const STANDALONE = "standalone";
export const groupOf = (c) => (c.project ? c.project : STANDALONE);

export function groupContainers(containers, projects = []) {
  const byProject = new Map();
  for (const p of projects) byProject.set(p.name, []);
  for (const c of containers) {
    const key = groupOf(c);
    if (!byProject.has(key)) byProject.set(key, []);
    byProject.get(key).push(c);
  }
  const rank = { error: 0, warning: 1, paused: 2, running: 3, stopped: 4 };
  const groups = [...byProject].map(([name, list]) => {
    const project = projects.find((p) => p.name === name);
    const worst = list.reduce((w, c) => (rank[c.dot] < rank[w] ? c.dot : w), "stopped");
    return {
      name,
      standalone: name === STANDALONE,
      containers: list,
      total: list.length,
      up: list.filter(isUp).length,
      workdir: project?.workdir ?? list.find((c) => c.workdir)?.workdir ?? null,
      project: project ?? null,
      dot: worst,
    };
  });
  groups.sort((a, b) => Number(a.standalone) - Number(b.standalone) || a.name.localeCompare(b.name));
  for (const g of groups) {
    g.containers.sort((a, b) => Number(isUp(b)) - Number(isUp(a)) || a.name.localeCompare(b.name));
  }
  return groups;
}

export function listRows(groups, { query = "", collapsed = new Set() } = {}) {
  const q = query.trim().toLowerCase();
  const match = (c) =>
    !q ||
    [c.name, c.image, c.project, c.service, c.id, c.portText].some((v) => (v ?? "").toLowerCase().includes(q));
  const rows = [];
  for (const g of groups) {
    const shown = g.containers.filter(match);
    const nameHits = !q || g.name.toLowerCase().includes(q);
    if (!shown.length && !nameHits) continue;
    rows.push({ kind: "group", group: g, count: shown.length });
    if (collapsed.has(g.name) && !q) continue;
    for (const c of shown) rows.push({ kind: "container", container: c, group: g });
  }
  return rows;
}

// GPUI reports arrow keys as "up" and "down", not browser-style "ArrowUp".
export function navigationDelta(key) {
  return key === "up" ? -1 : key === "down" ? 1 : 0;
}

// Hidden-sidebar navigation follows the filtered list but includes folded projects.
export function nextContainer(groups, { query = "", collapsed = new Set(), includeFolded = false, selectedId = null, delta = 1 } = {}) {
  const rows = listRows(groups, { query, collapsed: includeFolded ? new Set() : collapsed });
  const containers = rows.filter((row) => row.kind === "container").map((row) => row.container);
  if (!containers.length) return null;
  const index = containers.findIndex((c) => c.id === selectedId);
  const next = index < 0 ? 0 : Math.max(0, Math.min(containers.length - 1, index + delta));
  return containers[next];
}

export function summary(containers) {
  const up = containers.filter(isUp).length;
  const unhealthy = containers.filter((c) => c.dot === "error").length;
  return { total: containers.length, up, down: containers.length - up, unhealthy };
}

export function summaryText(containers) {
  const s = summary(containers);
  const parts = [`${s.up} running`, `${s.total} total`];
  if (s.unhealthy) parts.push(`${s.unhealthy} failing`);
  return parts.join(" · ");
}
