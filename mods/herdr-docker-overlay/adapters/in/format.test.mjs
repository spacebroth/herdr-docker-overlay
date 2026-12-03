import assert from "node:assert/strict";
import { bytesText, rateText, percentText, uptime, bareName, tildify, anyHost } from "./format.js";

// Sizes: bytes stay whole, kilobytes and up take one decimal below 10 and a decimal between
// 10 and 100, and a missing one is a dash.
{
  assert.equal(bytesText(null), "—");
  assert.equal(bytesText(0), "0 B");
  assert.equal(bytesText(512), "512 B");
  assert.equal(bytesText(123000000), "123 MB");
  assert.equal(bytesText(3.27 * 1e6), "3.27 MB");
  assert.equal(bytesText(1.5e9), "1.50 GB");
  assert.equal(bytesText(29.9 * 1024 ** 2), "31.4 MB");
}

// A rate is a size a second; nothing flowing reads as zero, not a dash.
{
  assert.equal(rateText(0), "0 B/s");
  assert.equal(rateText(0.4), "0 B/s");
  assert.equal(rateText(1200), "1.20 kB/s");
  assert.equal(rateText(2.4e6), "2.40 MB/s");
}

// Percentages: whole numbers above 10, one decimal below, and a dash for a stopped row.
{
  assert.equal(percentText(null), "—");
  assert.equal(percentText(0), "0%");
  assert.equal(percentText(0.04), "0.0%");
  assert.equal(percentText(4.3), "4.3%");
  assert.equal(percentText(18.17), "18%");
}

// Uptime: docker's own words, lowercased at the start; an exit keeps its code and becomes
// a past tense a person reads.
{
  assert.equal(uptime("Up 4 hours", "4 hours ago"), "up 4 hours");
  assert.equal(uptime("Up 4 hours (healthy)", "2 days ago"), "up 4 hours (healthy)");
  assert.equal(uptime("Exited (137) 3 days ago", "3 days ago"), "exited 137 · 3 days ago");
  assert.equal(uptime("Exited (0) 1 second ago", "1 second ago"), "exited 0 · 1 second ago");
  assert.equal(uptime("Created", "5 minutes ago"), "never started");
  assert.equal(uptime(null, "5 minutes ago"), "5 minutes ago");
}

// A home folder reads as "~", and a path outside it is left alone.
{
  assert.equal(bareName("/redis-master"), "redis-master");
  assert.equal(tildify("/Users/alfa/src/app", "/Users/alfa"), "~/src/app");
  assert.equal(tildify("/Users/alfa", "/Users/alfa"), "~");
  assert.equal(tildify("/srv/app", "/Users/alfa"), "/srv/app");
  assert.equal(tildify(null, "/Users/alfa"), "");
}

// "0.0.0.0" and its IPv6 spellings are every interface, so a port chip leaves them out.
{
  assert.equal(anyHost("0.0.0.0"), true);
  assert.equal(anyHost("[::]"), true);
  assert.equal(anyHost("::"), true);
  assert.equal(anyHost(null), true);
  assert.equal(anyHost("127.0.0.1"), false);
}
