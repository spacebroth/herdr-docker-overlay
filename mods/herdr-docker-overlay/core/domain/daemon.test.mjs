import { test } from "node:test";
import { deepStrictEqual, equal } from "node:assert/strict";
import { dockerDaemon, parseCurrentContext } from "./daemon.js";

const defaultContext = { name: "default", endpoint: "unix:///var/run/docker.sock" };
const desktop = { name: "desktop-linux", endpoint: "unix:///Users/me/.docker/run/docker.sock" };
const rememberedAndOffline = { reachability: "offline", rememberedColima: true };

test("selects the effective endpoint even if contexts for other engines are installed", () => {
  const output = [
    { Name: "colima", Current: false, DockerEndpoint: "unix:///Users/me/.colima/default/docker.sock" },
    { Name: "default", Current: true, DockerEndpoint: "tcp://example.test:2376" },
  ].map((row) => JSON.stringify(row)).join("\n");
  const context = parseCurrentContext(`${output}\n`);
  deepStrictEqual(context, { name: "default", endpoint: "tcp://example.test:2376" });
  equal(dockerDaemon(context, rememberedAndOffline).name, "Docker");
  equal(parseCurrentContext(""), null);
});

test("shows Desktop and named Colima profiles without offering default-profile controls", () => {
  equal(dockerDaemon(desktop, rememberedAndOffline).name, "Docker Desktop");
  equal(dockerDaemon(desktop, rememberedAndOffline).kind, "other");
  equal(dockerDaemon({ name: "desktop-linux", endpoint: "ssh://example.test" }).name, "Docker");
  equal(dockerDaemon({ name: "default", endpoint: "npipe:////./pipe/dockerDesktopLinuxEngine" }).name, "Docker Desktop");
  const named = dockerDaemon({ name: "colima-work", endpoint: "unix:///Users/me/.colima/work/docker.sock" });
  equal(named.name, "Colima");
  equal(named.kind, "other");
});

test("keeps controls after a recognized default Colima stops, without taking over another engine", () => {
  const context = { name: "default", endpoint: "unix:///home/me/.colima/default/docker.sock" };
  equal(dockerDaemon(context).kind, "colima");
  equal(dockerDaemon(context).rememberColima, true);
  equal(dockerDaemon(defaultContext, rememberedAndOffline).kind, "colima");
  equal(dockerDaemon(defaultContext, { reachability: "offline" }).kind, "other");
  equal(dockerDaemon(defaultContext, { ...rememberedAndOffline, reachability: "online" }).kind, "other");
  equal(dockerDaemon({ ...defaultContext, name: "custom" }, rememberedAndOffline).kind, "other");
  equal(dockerDaemon(null, rememberedAndOffline).kind, "other");
});
