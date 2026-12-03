export const STATS_TEMPLATE = [
  "{{.Name}}", "{{.CPUPerc}}", "{{.MemUsage}}", "{{.MemPerc}}", "{{.NetIO}}", "{{.BlockIO}}", "{{.PIDs}}",
].join("\t");

const UNIT = [
  ["TiB", 1024 ** 4], ["GiB", 1024 ** 3], ["MiB", 1024 ** 2], ["KiB", 1024], ["B", 1],
  ["TB", 1000 ** 4], ["GB", 1000 ** 3], ["MB", 1000 ** 2], ["kB", 1000], ["KB", 1000],
];

// "356.8MiB" → bytes. A half with no unit, or "0B", is 0. A percentage ("18.2%") or anything
// unknown is null, so the caller can tell "not read" from "zero".
export function bytes(text) {
  const m = /^\s*([\d.]+)\s*([A-Za-z]*)\s*$/.exec(text ?? "");
  if (!m) return null;
  const value = Number(m[1]);
  if (!Number.isFinite(value)) return null;
  const unit = m[2];
  if (!unit) return 0;
  const found = UNIT.find(([u]) => u === unit);
  return found ? Math.round(value * found[1]) : null;
}

// "18.17%" → 18.17. "-" and "" → null (a stopped container, or a row docker could not read).
export function percent(text) {
  const m = /^\s*(-?[\d.]+)\s*%/.exec(text ?? "");
  return m ? Number(m[1]) : null;
}

export function ioPair(text) {
  const [a, b] = (text ?? "").split(" / ");
  return { in: bytes(a) ?? 0, out: bytes(b) ?? 0 };
}

export function parseStatsLine(fields) {
  const f = (i) => fields[i] ?? "";
  const [used, limit] = f(2).split(" / ");
  const net = ioPair(f(4));
  const block = ioPair(f(5));
  return {
    name: f(0),
    cpu: percent(f(1)),
    mem: bytes(used),
    memLimit: bytes(limit),
    memPercent: percent(f(3)),
    netIn: net.in,
    netOut: net.out,
    blockIn: block.in,
    blockOut: block.out,
    pids: Number(f(6)) || 0,
  };
}

// The whole `docker stats --no-stream` output, keyed by container name. A container that
// stopped between the two calls is simply not in it; a caller keeps what it last knew.
export function parseStats(text) {
  const out = {};
  for (const line of (text ?? "").split("\n")) {
    if (!line.trim()) continue;
    const fields = line.split("\t");
    if (!fields[0]) continue;
    out[fields[0]] = parseStatsLine(fields);
  }
  return out;
}

const delta = (now, then, seconds) => (now == null || then == null || !seconds ? 0 : Math.max(0, now - then) / seconds);

export function rates(now, prev, ms) {
  const seconds = (ms ?? 0) / 1000;
  return {
    ...now,
    netInRate: prev ? delta(now.netIn, prev.netIn, seconds) : 0,
    netOutRate: prev ? delta(now.netOut, prev.netOut, seconds) : 0,
    blockInRate: prev ? delta(now.blockIn, prev.blockIn, seconds) : 0,
    blockOutRate: prev ? delta(now.blockOut, prev.blockOut, seconds) : 0,
  };
}
