import assert from "node:assert/strict";
import { bytes, percent, ioPair, parseStats, parseStatsLine, rates, STATS_TEMPLATE } from "./stats.js";

// The field order the template asks for, read back from a real `docker stats` line.
{
  assert.equal(STATS_TEMPLATE.split("\t").length, 7);
  const s = parseStatsLine(["app", "0.04%", "356.8MiB / 1.915GiB", "18.20%", "0B / 0B", "123MB / 0B", "10"]);
  assert.deepEqual(s, {
    name: "app",
    cpu: 0.04,
    mem: Math.round(356.8 * 1024 ** 2),
    memLimit: Math.round(1.915 * 1024 ** 3),
    memPercent: 18.2,
    netIn: 0,
    netOut: 0,
    blockIn: 123000000,
    blockOut: 0,
    pids: 10,
  });
}

// Sizes: both families of unit, and the two shapes docker writes with no number at all.
{
  assert.equal(bytes("0B"), 0);
  assert.equal(bytes("123MB"), 123000000);
  assert.equal(bytes("1.915GiB"), Math.round(1.915 * 1024 ** 3));
  assert.equal(bytes("2.5kB"), 2500);
  assert.equal(bytes("0"), 0);
  assert.equal(bytes("—"), null);
  assert.equal(bytes(""), null);
  assert.equal(bytes("12.5"), 0);
}

// Percentages: a dash and a dash-with-no-unit both mean "not read".
{
  assert.equal(percent("0.04%"), 0.04);
  assert.equal(percent("18.20%"), 18.2);
  assert.equal(percent("--"), null);
  assert.equal(percent(""), null);
}

// I/O comes in pairs; a missing half is zero rather than a broken row.
{
  assert.deepEqual(ioPair("3.27MB / 3.86MB"), { in: 3270000, out: 3860000 });
  assert.deepEqual(ioPair("123MB / 0B"), { in: 123000000, out: 0 });
  assert.deepEqual(ioPair(""), { in: 0, out: 0 });
}

// The whole output, keyed by name: two containers, then one row for a stopped one docker
// left out.
{
  const text = [
    "app\t0.04%\t356.8MiB / 1.915GiB\t18.20%\t0B / 0B\t123MB / 0B\t10",
    "redis-master\t0.63%\t4.949MiB / 1.915GiB\t0.25%\t177kB / 110kB\t1.43MB / 7.36MB\t7",
  ].join("\n");
  const s = parseStats(text);
  assert.deepEqual(Object.keys(s), ["app", "redis-master"]);
  assert.equal(s["redis-master"].pids, 7);
  assert.deepEqual(parseStats(""), {});
}

// Rates: no previous sample means no rate, which is what the first read shows; a second
// read a second later divides by the seconds between them, and a counter that went down
// (a container restarted) is zero, never a negative.
{
  const now = { netIn: 2000, netOut: 1000, blockIn: 500, blockOut: 0 };
  assert.deepEqual(rates(now, null, 0), { ...now, netInRate: 0, netOutRate: 0, blockInRate: 0, blockOutRate: 0 });
  const r = rates(now, { netIn: 0, netOut: 0, blockIn: 0, blockOut: 0 }, 2000);
  assert.equal(r.netInRate, 1000);
  assert.equal(r.netOutRate, 500);
  assert.equal(r.blockInRate, 250);
  const back = rates({ ...now, netIn: 100 }, { ...now, netIn: 5000 }, 1000);
  assert.equal(back.netInRate, 0);
}
