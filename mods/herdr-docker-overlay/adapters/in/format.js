// How the screen writes a number a person reads: sizes, rates, percentages and the time a
// container has been up. Pure: no `herdr`, no `docker`, no `Intl` (QuickJS has none), so
// these are the same on every machine.
//
// The mod's screens are English, as the rest of Herdr's own mods are.

const UNITS = ["B", "kB", "MB", "GB", "TB"];

// 123000000 → "123 MB". Docker's own sizes are powers of 1024, but a person reads both the
// same way, and the unit is what matters in a narrow column.
export function bytesText(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n < 1000) return `${Math.round(n)} B`;
  let value = n, unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) { value /= 1000; unit++; }
  return `${value >= 100 ? Math.round(value) : value.toFixed(value >= 10 ? 1 : 2)} ${UNITS[unit]}`;
}

// A rate between two reads: "1.2 MB/s". Under a byte a second is "0 B/s".
export function rateText(perSecond) {
  if (!perSecond || perSecond < 1) return "0 B/s";
  return `${bytesText(perSecond)}/s`;
}

// 18.170000 → "18%"; 0.5 → "0.5%". A missing number is a dash, which is what a stopped
// container's resources are.
export function percentText(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "0%";
  return `${n < 10 ? n.toFixed(digits) : Math.round(n)}%`;
}

// "6 Up 4 hours" from `docker ps`'s RunningFor, which docker words already; a container that
// never started has "5 minutes ago" and no uptime at all.
export function uptime(status, runningFor) {
  if (!status) return runningFor ?? "—";
  if (status.startsWith("Exited")) return status.replace(/^Exited \((.*)\) (.*)$/, "exited $1 · $2");
  if (status.startsWith("Created")) return "never started";
  return status.replace(/^Up /, "up ");
}

// The name without docker's leading slash (docker prints "/redis-master" in some fields).
export const bareName = (name) => (name ?? "").replace(/^\//, "");

// A folder as a person's home: "~/src/app". The home is the app's, read once by the caller.
export function tildify(path, home) {
  if (!path || !home) return path ?? "";
  const p = path.replace(/\\/g, "/"), h = home.replace(/\\/g, "/").replace(/\/$/, "");
  return p === h ? "~" : p.startsWith(`${h}/`) ? `~${p.slice(h.length)}` : path;
}

// "0.0.0.0" is every interface; a chip that says it would be noise on every row.
export const anyHost = (host) => !host || host === "0.0.0.0" || host === "::" || host === "[::]";
