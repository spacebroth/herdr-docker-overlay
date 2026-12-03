export const DEFAULT_COMMAND = "colima start --arch aarch64 --vm-type=vz --vz-rosetta --mount-type=virtiofs --cpu 2 --memory 2";

// Parse quoted arguments, but deliberately do not execute shell expansions or operators.
export function words(text) {
  const result = [];
  let word = "", quote = "", escaped = false, started = false;
  for (const ch of text) {
    if (escaped) { word += ch; escaped = false; started = true; continue; }
    if (ch === "\\" && quote !== "'") { escaped = true; started = true; continue; }
    if (quote) {
      if (ch === quote) quote = "";
      else word += ch;
      started = true;
    } else if (ch === "'" || ch === '"') { quote = ch; started = true; }
    else if (/\s/.test(ch)) {
      if (started) { result.push(word); word = ""; started = false; }
    } else {
      if (";&|<>`$".includes(ch)) throw new Error("Shell operators and expansions are not supported.");
      word += ch; started = true;
    }
  }
  if (escaped || quote) throw new Error("Unfinished quote or escape in command.");
  if (started) result.push(word);
  return result;
}

export function parseCommand(text) {
  const args = words(text);
  if (args[0] !== "colima" || args[1] !== "start") throw new Error("Command must start with colima start.");
  if (args.slice(2).some((arg) => arg === "--" || /^(?:--profile(?:=|$)|-p|--foreground(?:=|$)|-f(?:=|$))/.test(arg))) {
    throw new Error("Profile and foreground flags are not supported; this control uses the default profile.");
  }
  const values = { cpu: null, memory: null };
  for (let i = 2; i < args.length; i++) {
    const match = /^(--cpu|--cpus|-c|--memory|-m)(?:=(.*))?$/.exec(args[i]);
    if (!match) continue;
    const key = /memory|^-m$/.test(match[1]) ? "memory" : "cpu";
    const raw = match[2] ?? args[++i];
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value <= 0 || (key === "cpu" && !Number.isInteger(value))) {
      throw new Error(key === "cpu" ? "CPU must be a positive integer." : "RAM must be a positive number in GiB.");
    }
    values[key] = String(value);
  }
  return { args: args.slice(2), ...values };
}

function quote(arg) {
  return /^[a-zA-Z0-9_./:=,+-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`;
}

export function setResource(text, key, value) {
  const parsed = parseCommand(text);
  const number = Number(value);
  if (!String(value).trim() || !Number.isFinite(number) || number <= 0 || (key === "cpu" && !Number.isInteger(number))) {
    throw new Error(key === "cpu" ? "CPU must be a positive integer." : "RAM must be a positive number in GiB.");
  }
  const out = [];
  for (let i = 0; i < parsed.args.length; i++) {
    const arg = parsed.args[i];
    const match = /^(--cpu|--cpus|-c|--memory|-m)(?:=(.*))?$/.exec(arg);
    const resource = match && (/memory|^-m$/.test(match[1]) ? "memory" : "cpu");
    if (resource === key) {
      if (match[2] === undefined) i++;
    } else out.push(arg);
  }
  out.push(key === "cpu" ? "--cpu" : "--memory", String(number));
  return ["colima", "start", ...out].map(quote).join(" ");
}

export function parseList(text) {
  const rows = text.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line));
  const instance = rows.find((row) => row.name === "default");
  if (!instance) return { state: "stopped", cpu: null, memory: null };
  const state = instance.status === "Running" ? "running" : instance.status === "Stopped" ? "stopped" : "unknown";
  return { state, cpu: instance.cpus ?? null, memory: instance.memory ? instance.memory / 1073741824 : null, runtime: instance.runtime, detail: instance.status };
}
