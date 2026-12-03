export const MAX_LINES = 1500;

// docker's `--timestamps` prefix, "2026-12-02T22:45:30.022640533Z ". Kept apart so the view
// can draw it dim and copy the line without it.
const STAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s([\s\S]*)$/;

// "2026-12-02T22:45:30.022640533Z hello" → { at: "22:45:30.022", stamp, text: "hello" }.
// A line without a stamp keeps `at: null`, so a program that prints its own times still reads.
export function splitStamp(line) {
  const m = STAMP.exec(line ?? "");
  if (!m) return { at: null, stamp: null, text: line ?? "" };
  return { at: shortTime(m[1]), stamp: m[1], text: m[2] };
}

// "22:45:30.022640533" of a stamp, cut to the millisecond and padded when docker wrote no
// fraction ("00:40:01" reads "00:40:01.000").
function shortTime(stamp) {
  const time = stamp.slice(11).replace(/Z$/, "");
  const [hms, frac = ""] = time.split(".");
  return `${hms}.${(frac + "000").slice(0, 3)}`;
}

export function lastStamp(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    if (records[i].stamp) return records[i].stamp;
  }
  return null;
}

// The level the view colours by. Only what a program commonly marks is read: a JSON level
// field, and the words docker and most servers put in front of a failure. Nothing is guessed
// from a message's wording beyond that.
const JSON_LEVEL = /"level"\s*:\s*"(error|fatal|critical|warn|warning|info|debug|trace)"/i;
const ERROR = /\b(?:ERROR|ERR|FATAL|PANIC|CRITICAL|EXCEPTION)\b|\b(?:Traceback|panic:|fatal error)\b/;
const WARN = /\b(?:WARN|WARNING|Warning|Warn)\b/;

export function levelOf(text) {
  const json = JSON_LEVEL.exec(text);
  if (json) {
    const level = json[1].toLowerCase();
    if (level === "error" || level === "fatal" || level === "critical") return "error";
    if (level === "warn" || level === "warning") return "warn";
    return null;
  }
  if (ERROR.test(text)) return "error";
  if (WARN.test(text)) return "warn";
  return null;
}

export function toRecords(lines, seq) {
  return (lines ?? []).map((line) => {
    const s = splitStamp(line);
    return { key: seq++, at: s.at, stamp: s.stamp, text: s.text, level: levelOf(s.text) };
  });
}

// What a fresh batch adds to what is already shown. docker prints the line at `--since`
// again, so a batch's head is dropped while it repeats the tail already kept. Lines are
// compared with their stamp, so two identical messages at different times both survive.
export function tailStart(shown, batch) {
  const last = shown[shown.length - 1];
  if (!last) return 0;
  const batchPar = batch.map((line) => splitStamp(line));
  const most = Math.min(shown.length, batchPar.length, 50);
  for (let n = most; n > 0; n--) {
    let same = true;
    for (let i = 0; i < n; i++) {
      const a = shown[shown.length - n + i];
      const b = batchPar[i];
      if (a.text !== b.text || (a.stamp && b.stamp ? a.stamp !== b.stamp : false)) { same = false; break; }
    }
    if (same) return n;
  }
  return 0;
}

export function appended(shown, batch, seq) {
  return toRecords(batch.slice(tailStart(shown, batch)), seq);
}

export function capped(records, max = MAX_LINES) {
  return records.length > max ? records.slice(records.length - max) : records;
}

// Merge stdout and stderr by Docker's UTC timestamps; unstamped lines follow.
export function mergeStreams(stdout, stderr) {
  const out = (stdout ?? "").split("\n");
  const err = (stderr ?? "").split("\n");
  // An answer ends with a newline, which is not a line.
  if (out.length && out[out.length - 1] === "") out.pop();
  if (err.length && err[err.length - 1] === "") err.pop();
  if (!err.length) return out;
  if (!out.length) return err;
  const all = [...out.map((line) => ({ line, rank: 0 })), ...err.map((line) => ({ line, rank: 1 }))];
  // A stable sort: same stamp, and a line without one, keep the order they were reported in.
  return all
    .map((item, index) => ({ ...item, index, stamp: splitStamp(item.line).stamp }))
    .sort((a, b) => {
      if (a.stamp && b.stamp && a.stamp !== b.stamp) return a.stamp < b.stamp ? -1 : 1;
      if (a.stamp && b.stamp) return a.index - b.index;
      if (a.stamp) return -1;
      if (b.stamp) return 1;
      return a.index - b.index;
    })
    .map((item) => item.line);
}

// The next `--since`, a second before the newest stamp so a line written in that same second
// is not lost. docker takes an RFC 3339 stamp with nanoseconds.
export function sinceFor(records) {
  const stamp = lastStamp(records);
  if (!stamp) return null;
  const ms = Date.parse(stamp);
  if (Number.isNaN(ms)) return null;
  return stampAt(ms - 1000, true);
}

// A millisecond as docker's stamp, padded to nanoseconds the way `--timestamps` writes them:
// "2026-12-03T12:00:00.123000000Z". `whole` cuts it to the second, which is what an overlap
// read wants: the overlap cut drops the line printed again.
export function stampAt(ms, whole = false) {
  const iso = new Date(ms).toISOString();
  return iso.replace(/\.(\d{3})Z$/, whole ? ".000000000Z" : ".$1000000Z");
}

// Compare timestamp strings to preserve Docker's nanoseconds; keep unstamped lines.
export function afterStamp(lines, since) {
  if (!since || Number.isNaN(Date.parse(since))) return lines ?? [];
  const cut = since.trim();
  return (lines ?? []).filter((line) => {
    const stamp = splitStamp(line).stamp;
    return !stamp || stamp > cut;
  });
}
