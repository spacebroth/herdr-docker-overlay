import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { imageIcon, COMPOSE_ICON, dotIcon, glyph } from "./icons.js";

const here = dirname(fileURLToPath(import.meta.url));
const mod = join(here, "..", "..");
const prefix = "mods/herdr-docker-overlay/";
const onDisk = (path) => join(mod, path.replace(prefix, ""));

{
  assert.equal(imageIcon("postgres:16-alpine"), `${prefix}icons/brand-postgres.svg`);
  assert.equal(imageIcon("docker.io/library/postgres:16"), `${prefix}icons/brand-postgres.svg`);
  assert.equal(imageIcon("redis:7-alpine"), `${prefix}icons/brand-redis.svg`);
  assert.equal(imageIcon("mongo:7"), `${prefix}icons/brand-mongo.svg`);
  assert.equal(imageIcon("mongodb"), `${prefix}icons/brand-mongo.svg`);
  assert.equal(imageIcon("mysql:8"), `${prefix}icons/brand-mysql.svg`);
  assert.equal(imageIcon("mariadb:11"), `${prefix}icons/brand-mysql.svg`);
  assert.equal(imageIcon("nginx:alpine"), `${prefix}icons/brand-nginx.svg`);
  assert.equal(imageIcon("quay.io/minio/minio"), `${prefix}icons/brand-minio.svg`);
  assert.equal(imageIcon("rabbitmq:3-management"), `${prefix}icons/brand-rabbitmq.svg`);
  assert.equal(imageIcon("bitnami/kafka:3.6"), `${prefix}icons/brand-kafka.svg`);
  assert.equal(imageIcon("elasticsearch:8"), `${prefix}icons/brand-elastic.svg`);
  assert.equal(imageIcon("clickhouse/clickhouse-server"), `${prefix}icons/brand-clickhouse.svg`);
  assert.equal(imageIcon("traefik:v3"), `${prefix}icons/brand-traefik.svg`);
  assert.equal(imageIcon("portainer/portainer-ce"), `${prefix}icons/brand-portainer.svg`);
}

// A local build, an app of one's own and an empty name get the whale: the screen must never
// draw nothing where a picture goes.
{
  for (const name of ["aiacc-worker-app", "acme/backend:1.4", "", "sha256:abc123"]) {
    assert.equal(imageIcon(name), `${prefix}icons/docker.svg`);
  }
  assert.equal(imageIcon(null), `${prefix}icons/docker.svg`);
}

{
  const paths = [
    COMPOSE_ICON,
    imageIcon("postgres"),
    imageIcon("unknown-thing"),
    ...["running", "stopped", "error", "warning", "paused"].map(dotIcon),
    ...["refresh", "search", "close", "play", "stop", "restart", "trash", "terminal", "logs", "ports", "cpu", "copy", "chevron-down", "chevron-right", "docker"].map(glyph),
  ];
  for (const path of paths) assert.equal(existsSync(onDisk(path)), true, `${path} is missing`);
}

// Every picture kept has a fill of its own: a fill-less path draws black, which is invisible
// on a dark theme.
{
  const names = ["brand-postgres", "brand-redis", "brand-mongo", "brand-mysql", "brand-nginx", "brand-minio", "brand-rabbitmq", "brand-kafka", "brand-elastic", "brand-clickhouse", "brand-traefik", "brand-portainer", "docker", "compose", "status-running", "status-stopped", "status-error", "status-warning", "status-paused"];
  for (const name of names) {
    const file = join(mod, "icons", `${name}.svg`);
    assert.equal(existsSync(file), true, `${name}.svg is missing`);
    const text = readFileSync(file, "utf8");
    assert.match(text, /fill="#[0-9A-Fa-f]{6}"/, `${name}.svg paints nothing: a path without a fill is drawn black`);
  }
}
