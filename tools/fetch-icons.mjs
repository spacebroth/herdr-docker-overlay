// Fetch the fixed Simple Icons set (CC0) into the mod's icons/ folder.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, "mods/herdr-docker-overlay/icons");

// file name → Simple Icons slug. `brand-*` are pictures (their own colours); the rest are
// drawn in the text colour.
//
// Two marks are too dark to read on a dark theme and are recoloured after the fetch: Kafka's
// #231F20 and Elasticsearch's #005571. The set is fixed, so a rebuild is reproducible.
const ICONS = {
  docker: "docker",
  "brand-docker": "docker",
  "brand-postgres": "postgresql",
  "brand-redis": "redis",
  "brand-mongo": "mongodb",
  "brand-mysql": "mysql",
  "brand-nginx": "nginx",
  "brand-minio": "minio",
  "brand-rabbitmq": "rabbitmq",
  "brand-kafka": "apachekafka",
  "brand-elastic": "elasticsearch",
  "brand-clickhouse": "clickhouse",
  "brand-traefik": "traefikproxy",
  "brand-portainer": "portainer",
};

// The source's own fill (Simple Icons puts one on the <svg>) is kept: a brand mark drawn
// with no fill comes out black, which disappears on a dark theme.
const shape = (svg, lighter = null) => {
  const view = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 24 24";
  const fill = lighter ?? /fill="(#[0-9A-Fa-f]{3,8})"/.exec(svg)?.[1] ?? "currentColor";
  const paths = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  if (!paths.length) throw new Error("no path");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}"><path fill="${fill}" d="${paths.join("")}"/></svg>\n`;
};

// A brand colour that disappears on a dark background, replaced by a lighter one of the same
// brand. Everything else keeps the source's colour.
const LIGHTER = { kafka: "#8E8E93", elasticsearch: "#00BFB3" };

mkdirSync(out, { recursive: true });
for (const [file, slug] of Object.entries(ICONS)) {
  const r = await fetch(`https://cdn.simpleicons.org/${slug}`);
  if (!r.ok) throw new Error(`${slug}: HTTP ${r.status}`);
  const light = LIGHTER[slug];
  const made = shape(await r.text(), light);
  writeFileSync(join(out, `${file}.svg`), made);
  console.log(`${file}.svg ← ${slug}`);
}
