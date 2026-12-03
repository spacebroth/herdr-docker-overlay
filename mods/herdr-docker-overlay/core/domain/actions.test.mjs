import assert from "node:assert/strict";
import {
  ps, stats, logs, logsSince, logsFollow, start, stop, restart, remove, shell, explain, SHELLS, compose,
} from "./actions.js";

// Every command is program + arguments, never a shell string.
{
  const p = ps();
  assert.equal(p.command, "docker");
  assert.deepEqual(p.args.slice(0, 3), ["ps", "-a", "--no-trunc"]);
  assert.equal(p.args[3], "--format");
  assert.equal(p.args[4].split("\t").length, 15);
}

{
  const p = { name: "demo", workdir: "/tmp/a b", files: ["/tmp/a b/one.yml", "/tmp/a b/two.yml"], envFile: "/tmp/a b/.env", profiles: ["dev"] };
  assert.deepEqual(compose(p, ["build", "web"]).args, [
    "compose", "-p", "demo", "--project-directory", "/tmp/a b", "-f", "/tmp/a b/one.yml",
    "-f", "/tmp/a b/two.yml", "--env-file", "/tmp/a b/.env", "--profile", "dev", "build", "web",
  ]);
  assert.equal(compose(p, ["up", "-d"]).cwd, "/tmp/a b");
}

// Stats names the containers that are up and, with none, reads them all.
{
  assert.deepEqual(stats([]).args.slice(0, 3), ["stats", "--no-stream", "--format"]);
  assert.equal(stats([]).args.length, 4);
  assert.deepEqual(stats(["a", "b"]).args.slice(-2), ["a", "b"]);
}

// Logs: a bounded first read, an incremental one, and the unbounded stream a terminal gets.
{
  assert.deepEqual(logs("abc", { tail: 200 }).args, ["logs", "--timestamps", "--tail", "200", "abc"]);
  assert.deepEqual(logs("abc").args, ["logs", "--timestamps", "--tail", "500", "abc"]);
  assert.deepEqual(logsSince("abc", "2026-12-02T22:45:29.000000000Z").args, [
    "logs", "--timestamps", "--since", "2026-12-02T22:45:29.000000000Z", "abc",
  ]);
  // A bounded incremental read: docker applies `--tail` to the end of what `--since` matched.
  assert.deepEqual(logsSince("abc", "2026-12-02T22:45:29.000000000Z", { tail: 500 }).args, [
    "logs", "--timestamps", "--since", "2026-12-02T22:45:29.000000000Z", "--tail", "500", "abc",
  ]);
  assert.deepEqual(logsSince("abc", "2026-12-02T22:45:29.000000000Z", { tail: null }).args.includes("--tail"), false);
  assert.deepEqual(logsFollow("abc").args, ["logs", "-f", "--tail", "500", "abc"]);
}

{
  assert.deepEqual(start("abc").args, ["start", "abc"]);
  assert.deepEqual(stop("abc").args, ["stop", "abc"]);
  assert.deepEqual(restart("abc").args, ["restart", "abc"]);
  assert.deepEqual(remove("abc").args, ["rm", "-f", "abc"]);
}

// A shell is interactive and a TTY, with the user only when one was named, and every shell
// the screen tries is a real one.
{
  assert.deepEqual(shell("abc").args, ["exec", "-it", "abc", "sh"]);
  assert.deepEqual(shell("abc", { shell: "bash" }).args, ["exec", "-it", "abc", "bash"]);
  assert.deepEqual(shell("abc", { shell: "bash", user: "app" }).args, ["exec", "-it", "-u", "app", "abc", "bash"]);
  assert.deepEqual(SHELLS, ["bash", "sh"]);
}

// A name with a space or a quote stays one argument: nothing here is parsed by a shell.
{
  const odd = 'my container"; rm -rf /';
  assert.deepEqual(remove(odd).args, ["rm", "-f", odd]);
  assert.equal(remove(odd).args.length, 3);
  assert.deepEqual(shell(odd).args, ["exec", "-it", odd, "sh"]);
}

// Failures: the daemon, a missing command, a container that is gone, and docker's own words
// for everything else, with its "Error response from daemon:" prefix dropped.
{
  assert.equal(explain({ stderr: "Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?" }).kind, "daemon");
  assert.equal(explain({ stderr: "failed to connect to the docker API at unix:///tmp/nope.sock; check if the path is correct and if the daemon is running: dial unix /tmp/nope.sock: connect: no such file or directory" }).kind, "daemon");
  assert.equal(explain({ code: "ENOENT", message: "spawn docker ENOENT" }).kind, "missing");
  assert.equal(explain({ stderr: "sh: docker: command not found" }).kind, "missing");
  assert.equal(explain({ stderr: "Error response from daemon: No such container: abc" }).kind, "gone");
  const other = explain({ stderr: "Error response from daemon: conflict: unable to remove\nmore text" });
  assert.equal(other.kind, "failed");
  assert.equal(other.text, "conflict: unable to remove");
  assert.equal(explain({ stderr: "" }).text, "Docker reported an error.");
}
