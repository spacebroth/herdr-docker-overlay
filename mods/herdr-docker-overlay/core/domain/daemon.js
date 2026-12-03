export function parseCurrentContext(stdout) {
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    if (row.Current === true) return { name: row.Name || "", endpoint: row.DockerEndpoint || "" };
  }
  return null;
}

export function dockerDaemon(context, { reachability, rememberedColima = false } = {}) {
  const { name = "", endpoint = "" } = context ?? {};
  if (/^unix:\/\/.*\/\.colima\/(?:default\/)?docker\.sock$/.test(endpoint)) {
    return { kind: "colima", name: "Colima", rememberColima: true };
  }
  if (name === "default" && endpoint === "unix:///var/run/docker.sock" && reachability === "offline" && rememberedColima) {
    // Colima can remove its Docker context on stop. Keep Start available while
    // Docker has fallen back to its standard socket and nothing is listening.
    return { kind: "colima", name: "Colima", rememberColima: true };
  }
  if (/^unix:\/\/.*\/\.colima\/[^/]+\/docker\.sock$/.test(endpoint)) {
    return { kind: "other", name: "Colima", rememberColima: false };
  }
  if (/^unix:\/\/.*\/\.docker\/(?:run|desktop)\/docker\.sock$/.test(endpoint)
      || /^npipe:\/+\.\/pipe\/dockerDesktop(?:Linux|Windows)Engine$/i.test(endpoint)
      || (name === "desktop-windows" && /^npipe:\/+\.\/pipe\/docker_engine$/i.test(endpoint))) {
    return { kind: "other", name: "Docker Desktop", rememberColima: false };
  }
  return { kind: "other", name: "Docker", rememberColima: false };
}
