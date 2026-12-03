// logs.js: docker's stamped lines become the view's records, and a rolling batch keeps its
// place. node --test: no app, no docker.
import assert from "node:assert/strict";
import { splitStamp, toRecords, appended, tailStart, capped, sinceFor, lastStamp, levelOf, afterStamp, stampAt, mergeStreams, MAX_LINES } from "./logs.js";

// A real line: docker's RFC 3339 stamp with nanoseconds, then the program's own text.
{
  const s = splitStamp("2026-12-02T22:45:30.022640533Z 1:M 02 Dec 2026 22:45:30.022 * Background saving started");
  assert.equal(s.stamp, "2026-12-02T22:45:30.022640533Z");
  assert.equal(s.at, "22:45:30.022");
  assert.equal(s.text, "1:M 02 Dec 2026 22:45:30.022 * Background saving started");
}

// A program that prints no stamp of its own still reads: docker's stamp is the only one.
{
  const s = splitStamp("2026-12-02T00:40:01.123456789Z hello there");
  assert.equal(s.text, "hello there");
  const plain = splitStamp("no stamp here");
  assert.equal(plain.stamp, null);
  assert.equal(plain.at, null);
  assert.equal(plain.text, "no stamp here");
}

// A line that is only a stamp: docker always prints a space after it, so the shape it
// writes is stamp, space, nothing.
{
  const s = splitStamp("2026-12-02T00:40:01Z ");
  assert.deepEqual({ at: s.at, text: s.text }, { at: "00:40:01.000", text: "" });
}

// Records carry a running key, so the list's rows keep their identity as lines arrive.
{
  const r = toRecords(["2026-12-02T00:00:01Z one", "2026-12-02T00:00:02Z two"], 7);
  assert.deepEqual(r.map((x) => x.key), [7, 8]);
  assert.deepEqual(r.map((x) => x.text), ["one", "two"]);
  assert.equal(r[0].level, null);
}

// Levels: a JSON field first, then the words programs put in capitals; a normal line is
// uncoloured, and a lowercase "error" deep inside prose is not a level.
{
  assert.equal(levelOf('{"level":"error","msg":"boom"}'), "error");
  assert.equal(levelOf('{"level":"warn","msg":"careful"}'), "warn");
  assert.equal(levelOf('{"level":"info","msg":"ok"}'), null);
  assert.equal(levelOf("2026-12-02 10:00:00 ERROR could not connect"), "error");
  assert.equal(levelOf("12:00:03 WARNING low memory"), "warn");
  assert.equal(levelOf("FATAL: database does not exist"), "error");
  assert.equal(levelOf("Traceback (most recent call last):"), "error");
  assert.equal(levelOf("Warning: deprecated flag"), "warn");
  assert.equal(levelOf("the error handling path ran fine"), null);
  assert.equal(levelOf("GET /health 200"), null);
}

// A fresh batch repeats the tail already shown, because `--since` prints its line again.
// Only what is new is added, and the copy is keyed on from where the last batch stopped.
{
  const shown = toRecords(["2026-12-02T00:00:01Z a", "2026-12-02T00:00:02Z b"], 0);
  const batch = ["2026-12-02T00:00:02Z b", "2026-12-02T00:00:03Z c", "2026-12-02T00:00:04Z d"];
  const add = appended(shown, batch, 2);
  assert.deepEqual(add.map((r) => r.text), ["c", "d"]);
  assert.deepEqual(add.map((r) => r.key), [2, 3]);
}

// The same text twice at different times is two lines: the stamp is part of the identity.
{
  const shown = toRecords(["2026-12-02T00:00:01Z ping"], 0);
  const add = appended(shown, ["2026-12-02T00:00:05Z ping"], 1);
  assert.deepEqual(add.map((r) => r.text), ["ping"]);
}

// A batch that repeats nothing is taken whole, and an empty batch adds nothing.
{
  const shown = toRecords(["2026-12-02T00:00:01Z a"], 0);
  assert.equal(appended(shown, ["2026-12-02T00:00:09Z z"], 1).length, 1);
  assert.equal(appended(shown, [], 1).length, 0);
  assert.equal(appended([], ["x", "y"], 0).length, 2);
}

// The overlap is the longest run of kept lines the batch begins with, capped so a huge
// buffer does not make the check quadratic.
{
  const shown = toRecords(Array.from({ length: 80 }, (_, i) => `2026-12-02T00:00:${String(i % 60).padStart(2, "0")} line${i}`), 0);
  const batch = ["huge"];
  assert.equal(tailStart(shown, batch), 0);
  assert.equal(tailStart([], ["x"]), 0);
}

// The buffer keeps its newest lines only.
{
  const many = toRecords(Array.from({ length: 10 }, (_, i) => `2026-12-02T00:00:0${i}Z l${i}`), 0);
  assert.equal(capped(many, 3).map((r) => r.text).join(","), "l7,l8,l9");
  assert.equal(capped(many, 10).length, 10);
  assert.equal(capped(many).length, 10);
  assert.equal(MAX_LINES, 1500);
}

// The next `--since` is a second before the newest stamp; no stamp means no `--since`, and
// the caller falls back to a plain tail.
{
  const r = toRecords(["2026-12-02T22:45:30.022640533Z x"], 0);
  assert.equal(sinceFor(r), "2026-12-02T22:45:29.000000000Z");
  assert.equal(sinceFor(toRecords(["plain"], 0)), null);
  assert.equal(lastStamp(r), "2026-12-02T22:45:30.022640533Z");
  assert.equal(lastStamp([]), null);
}

// A press's moment, as the stamp docker prints and reads back: nine digits, always.
{
  assert.equal(stampAt(Date.UTC(2026, 11, 2, 22, 45, 30, 123)), "2026-12-02T22:45:30.123000000Z");
  assert.equal(stampAt(Date.UTC(2026, 11, 2, 22, 45, 30, 123), true), "2026-12-02T22:45:30.000000000Z");
}

// docker writes each line to the stream the program used. A server that logs to stderr
// (MinIO, nginx) would otherwise show nothing at all, so both are merged by docker's stamp.
{
  const out = "2026-12-02T00:00:01Z one\n2026-12-02T00:00:03Z three";
  const err = "2026-12-02T00:00:02Z two\n2026-12-02T00:00:04Z four";
  assert.deepEqual(mergeStreams(out, err), [
    "2026-12-02T00:00:01Z one",
    "2026-12-02T00:00:02Z two",
    "2026-12-02T00:00:03Z three",
    "2026-12-02T00:00:04Z four",
  ]);
  // Only one stream: the other is empty, not a line of nothing.
  assert.deepEqual(mergeStreams("a\nb\n", ""), ["a", "b"]);
  assert.deepEqual(mergeStreams("", "x\ny\n"), ["x", "y"]);
  assert.deepEqual(mergeStreams("", ""), []);
  // `--timestamps` stamps every line; one it did not stamp cannot be placed in time, so it
  // follows the ones that can, in the order its own stream reported it.
  assert.deepEqual(mergeStreams("plain\n2026-12-02T00:00:02Z stamped", "2026-12-02T00:00:01Z err"), [
    "2026-12-02T00:00:01Z err",
    "2026-12-02T00:00:02Z stamped",
    "plain",
  ]);
}

// A clear hides what was already there and keeps what came after it. The boundary line docker
// prints again is dropped; a line with no stamp of its own is kept. Two lines in the same
// millisecond are still told apart: docker writes nine digits, so the comparison is text.
{
  const lines = [
    "2026-12-02T00:00:01.000000000Z old",
    "2026-12-02T00:00:05.000000000Z boundary",
    "2026-12-02T00:00:05.000000001Z just after",
    "2026-12-02T00:00:06.000000000Z new",
    "no stamp at all",
  ];
  const kept = afterStamp(lines, "2026-12-02T00:00:05.000000000Z");
  assert.deepEqual(kept, [
    "2026-12-02T00:00:05.000000001Z just after",
    "2026-12-02T00:00:06.000000000Z new",
    "no stamp at all",
  ]);
  assert.equal(afterStamp(lines, null).length, 5);
  assert.equal(afterStamp(lines, "not a stamp").length, 5);
  assert.equal(afterStamp([], "2026-12-02T00:00:05.000000000Z").length, 0);
}
