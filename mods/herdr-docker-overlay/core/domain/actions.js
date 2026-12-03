// Use argument lists rather than shell strings to avoid interpreting container names.
import { PS_TEMPLATE } from "./containers.js";
import { STATS_TEMPLATE } from "./stats.js";

export function ps() {
  return { command: "docker", args: ["ps", "-a", "--no-trunc", "--format", PS_TEMPLATE] };
}

export function contexts() {
  return { command: "docker", args: ["context", "ls", "--format", "{{json .}}"] };
}

// `docker stats --no-stream` for the containers that are up. docker takes no argument and
// reads every container when none is named; naming them leaves the stopped ones out.
export function stats(names) {
  const args = ["stats", "--no-stream", "--format", STATS_TEMPLATE];
  return { command: "docker", args: names.length ? [...args, ...names] : args };
}

export function logs(id, { tail = 500 } = {}) {
  return { command: "docker", args: ["logs", "--timestamps", "--tail", String(tail), id] };
}

// What was written after `since` (an RFC 3339 stamp). docker prints the line at `since`
// again, which logs.js drops. `tail` keeps a long silence from arriving in one answer, and
// docker applies it to the end of what `--since` matched.
export function logsSince(id, since, { tail = null } = {}) {
  const args = ["logs", "--timestamps", "--since", since];
  if (tail) args.push("--tail", String(tail));
  return { command: "docker", args: [...args, id] };
}

export function logsFollow(id) {
  return { command: "docker", args: ["logs", "-f", "--tail", "500", id] };
}

export function start(id) {
  return { command: "docker", args: ["start", id] };
}

export function stop(id) {
  return { command: "docker", args: ["stop", id] };
}

export function restart(id) {
  return { command: "docker", args: ["restart", id] };
}

// Removal is forced: a running container, or one with a stopped child, would otherwise wait.
export function remove(id) {
  return { command: "docker", args: ["rm", "-f", id] };
}

export function compose(project, args) {
  const prefix = ["compose", "-p", project.name];
  if (project.workdir) prefix.push("--project-directory", project.workdir);
  for (const file of project.files ?? []) prefix.push("-f", file);
  if (project.envFile) prefix.push("--env-file", project.envFile);
  for (const profile of project.profiles ?? []) prefix.push("--profile", profile);
  return { command: "docker", args: [...prefix, ...args], cwd: project.workdir || undefined };
}

export function composeConfig(project) {
  return compose(project, ["config", "--format", "json"]);
}

// `docker exec` into a container. `docker exec` runs no shell to look for one, so the screen
// tries bash and falls back to sh; a distroless image has neither and says so itself.
export function shell(id, { shell: name = "sh", user = null } = {}) {
  const args = ["exec", "-it"];
  if (user) args.push("-u", user);
  args.push(id, name);
  return { command: "docker", args };
}

export const SHELLS = ["bash", "sh"];

export function explain(error) {
  const text = `${error?.stderr ?? ""}\n${error?.stdout ?? ""}\n${error?.message ?? ""}`.trim();
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  if (/failed to connect to the docker API|Cannot connect to the Docker daemon|docker daemon is not running/i.test(text)) {
    return { kind: "daemon", text: "Docker isn't reachable. Start your Docker daemon, then press Refresh." };
  }
  if (error?.code === "ENOENT" || /command not found|not found in \$PATH|^(?:spawn )?docker.*no such file or directory/i.test(first)) {
    return { kind: "missing", text: "The docker command was not found. Install Docker, or put it on PATH." };
  }
  if (/No such container/i.test(text)) return { kind: "gone", text: "That container no longer exists." };
  return { kind: "failed", text: first.replace(/^Error response from daemon:\s*/, "") || "Docker reported an error." };
}
