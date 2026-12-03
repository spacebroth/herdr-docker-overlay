// Match the last image path segment so registry and namespace do not hide known brands.
const BRANDS = [
  [/^postgres(?:ql)?\b/, "brand-postgres"],
  [/^redis\b/, "brand-redis"],
  [/^mongo(?:db)?\b/, "brand-mongo"],
  [/^mariadb\b/, "brand-mysql"],
  [/^mysql\b/, "brand-mysql"],
  [/^nginx\b/, "brand-nginx"],
  [/^minio\b/, "brand-minio"],
  [/^rabbitmq\b/, "brand-rabbitmq"],
  [/^kafka\b/, "brand-kafka"],
  [/^elasticsearch\b/, "brand-elastic"],
  [/^clickhouse/, "brand-clickhouse"],
  [/^traefik\b/, "brand-traefik"],
  [/^portainer/, "brand-portainer"],
];

export function imageIcon(image) {
  const full = (image ?? "").trim();
  // A digest names no service; the whale is the honest answer.
  if (!full || full.startsWith("sha256:")) return "mods/herdr-docker-overlay/icons/docker.svg";
  const segment = full.slice(full.lastIndexOf("/") + 1);
  const hit = BRANDS.find(([re]) => re.test(segment));
  return `mods/herdr-docker-overlay/icons/${hit ? hit[1] : "docker"}.svg`;
}

export const COMPOSE_ICON = "mods/herdr-docker-overlay/icons/compose.svg";

export const dotIcon = (dot) => `mods/herdr-docker-overlay/icons/status-${dot}.svg`;

const GLYPH = "mods/herdr-docker-overlay/icons/";
export const glyph = (name) => `${GLYPH}${name}.svg`;
