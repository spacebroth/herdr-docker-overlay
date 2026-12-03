import { test } from "node:test";
import { deepStrictEqual, equal, throws } from "node:assert/strict";
import { DEFAULT_COMMAND, parseCommand, parseList, setResource } from "./colima.js";

test("default command and resource edits", () => {
  const initial = parseCommand(DEFAULT_COMMAND);
  equal(initial.cpu, "2");
  equal(initial.memory, "2");
  const changed = setResource(setResource(DEFAULT_COMMAND, "cpu", "4"), "memory", "3.5");
  const parsed = parseCommand(changed);
  equal(parsed.cpu, "4");
  equal(parsed.memory, "3.5");
  equal(parsed.args.includes("--vz-rosetta"), true);
});

test("arguments are parsed without a shell and invalid commands are rejected", () => {
  deepStrictEqual(parseCommand("colima start --mount '/some path:w' --cpu=3 -m 2").args,
    ["--mount", "/some path:w", "--cpu=3", "-m", "2"]);
  throws(() => parseCommand("colima start; touch /tmp/test"));
  throws(() => parseCommand("colima start --profile other"));
  throws(() => parseCommand("colima start -pother"));
  throws(() => parseCommand("colima start --"));
  throws(() => parseCommand("colima start -f"));
  throws(() => parseCommand("colima start --cpu 1.5"));
  throws(() => setResource(DEFAULT_COMMAND, "memory", "0"));
  throws(() => parseCommand("colima start --mount 'unfinished"));
});

test("resource editing handles aliases and quoted arguments", () => {
  const edited = setResource("colima start --mount '/path with space:w' --cpus=3 -c 4 -m 1", "cpu", "8");
  const parsed = parseCommand(edited);
  deepStrictEqual(parsed.args, ["--mount", "/path with space:w", "-m", "1", "--cpu", "8"]);
  equal(parsed.memory, "1");
});

test("list parsing handles running, stopped, missing and broken profiles", () => {
  deepStrictEqual(parseList('{"name":"default","status":"Running","cpus":2,"memory":2147483648,"runtime":"docker"}'),
    { state: "running", cpu: 2, memory: 2, runtime: "docker", detail: "Running" });
  equal(parseList('{"name":"other","status":"Running"}').state, "stopped");
  equal(parseList('{"name":"default","status":"Stopped"}').state, "stopped");
  equal(parseList('{"name":"default","status":"Broken"}').state, "unknown");
  throws(() => parseList("not json"));
});
