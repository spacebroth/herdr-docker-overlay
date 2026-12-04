import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import {
  theme, settings, home, window as appWindow, run, checking, props, shared, setShared,
  closeOverlay, notify, pickFiles,
} from "herdr";
import { SIZE } from "./adapters/in/ui.js";
import { header } from "./adapters/in/header.js";
import { containerList } from "./adapters/in/container-list.js";
import { details, emptyDetails } from "./adapters/in/details.js";
import { logsView, newLogScroll } from "./adapters/in/logs-view.js";
import { call } from "./adapters/out/docker.js";
import * as actions from "./core/domain/actions.js";
import { parsePs, groupContainers, listRows, nextContainer, navigationDelta, summaryText, STARTING_LABEL } from "./core/domain/containers.js";
import { parseStats, rates } from "./core/domain/stats.js";
import { toRecords, appended, capped, sinceFor, afterStamp, stampAt, lastStamp, mergeStreams } from "./core/domain/logs.js";
import { logPreferences, setLogPreference } from "./core/domain/log-preferences.js";
import { snapshotView, scrollItemFor } from "./core/domain/view-state.js";
import { DEFAULT_COMMAND, parseCommand, setResource, parseList } from "./core/domain/colima.js";
import { dockerDaemon, parseCurrentContext } from "./core/domain/daemon.js";

const PS_EVERY = 4000;
const STATS_EVERY = 6000;
const LOGS_EVERY = 1000;
// Herdr can lose the first read after opening or switching layouts.
const FIRST_LOOK = 2500;
// Host calls cannot be started during render.
const PRESENCE_EVERY = 1000;
const PS_TIMEOUT = 20000;
const STATS_TIMEOUT = 30000;
const LOGS_TIMEOUT = 15000;
const ACTION_TIMEOUT = 120000;
const LOG_TAIL = 500;
const HIDDEN_EVERY = 15000;

const COLLAPSED_KEY = "docker-manager.collapsed";
const PROJECTS_KEY = "docker-manager.projects";
const LOG_PREFERENCES_KEY = "docker-manager.log-preferences";
const COMPOSE_TIMEOUT = 600000;
const APPLYING_LABEL = "Applying…";
const COLIMA_KEY = "docker-manager.colima-command";
const COLIMA_CONTEXT_KEY = "docker-manager.remembered-colima";
const COLIMA_EVERY = 10000;

// Module data survives closing every copy, unlike a view and its native handles.
// It is intentionally session-only: log output must not be persisted to disk.
let lastOverlay = null;

function dockerReachability(answer) {
  if (answer.code === 0) return "online";
  return actions.explain(answer).kind === "daemon" ? "offline" : "unknown";
}

async function serviceHasBuild(project, service) {
  const config = await call(actions.compose(project, ["config", "--format", "json", service]), PS_TIMEOUT);
  if (config.code !== 0) throw new Error(actions.explain(config).text);
  return Boolean(JSON.parse(config.stdout).services?.[service]?.build);
}

export default class DockerManager extends View {
  init(_props, cx) {
    this.isOverlay = Boolean(props()?.overlay);
    this.ready = false;         // the first read has answered
    this.containers = [];       // every container, as containers.js read it
    this.projects = readProjects();
    this.sidebarHidden = false;
    this.detailsHidden = false;
    this.projectBusy = {};
    this.rebuildingServices = new Map(); // project → service whose image is being built
    this.buildAvailability = new WeakMap(); // project config → service build checks
    this.confirmDown = null;
    this.groups = groupContainers([], this.projects);
    this.rows = [];
    this.error = null;          // docker is not reachable, in the words a person reads
    this.updatedAt = 0;         // when the last good read answered
    this.selectedId = null;     // the container the right column shows
    this.applySelection = null; // the selected container being recreated by Build & apply
    this.hoverId = null;        // the row under the pointer
    this.busy = {};             // id → the action running against it: { kind, label, fake, undo, token }
    this.actionToken = 0;       // one press per container; a later press wins
    this.confirmRemove = null;  // the id waiting for a second press
    this.confirmRebuild = null; // the container waiting for a build choice
    this.actionError = null;    // what the last action said when it failed
    this.stats = {};            // name → the last stats record, with its rates
    this.statsAt = 0;           // when the stats last answered
    this.force = false;         // a press: read now however long ago the last one was
    this.statsPrev = {};        // name → the raw record and its time, for the rates
    this.collapsed = new Set(readCollapsed()); // folded projects, kept across copies
    this.rows = listRows(this.groups, { collapsed: this.collapsed });
    this.query = "";
    this.searchInput = null;
    this.searchFocused = false;
    this.daemon = { kind: "other", name: "Docker" };
    this.dockerContext = null;
    this.rememberedColima = shared(COLIMA_CONTEXT_KEY) === true;
    this.colimaStatus = { state: "checking" };
    this.colimaBusy = null;
    this.colimaError = null;
    this.colimaConfirmStop = false;
    this.colimaOpen = false;
    this.colimaInputFocused = false;
    this.colimaSeq = 0;
    this.colimaReadBusy = false;
    this.colimaInputs = null;

    this.logsId = null;
    this.logPreferences = shared(LOG_PREFERENCES_KEY);
    this.logs = [];
    this.logsSeq = 0;
    this.follow = true;
    this.logsReady = false;
    this.logsError = null;
    this.logsAt = 0;            // when the logs last answered
    this.logKey = "logs-0";     // the scroll area's name, per container so each starts fresh
    // Keep each container's Clear boundary across selections.
    this.clearedAt = {};

    // Sequence numbers prevent stale reads from replacing newer results.
    this.psBusy = false;
    this.psSeq = 0;
    this.statsBusy = false;
    this.statsSeq = 0;
    this.logsBusy = false;
    this.logsSeqAt = 0;         // the number of the log read in flight
    this.logsWait = false;      // a read was asked for while one was running: do it next
    this.hidden = false;        // the window was behind another app: the clocks are paused

    this.handle = cx.focus_handle();
    // Herdr scroll handles must be created outside render.
    this.logScroll = newLogScroll();
    if (checking()) return; // `herdr-app check` runs this; no docker call belongs there
    const saved = this.isOverlay ? lastOverlay : null;
    if (saved) {
      Object.assign(this, saved);
      this.groups = groupContainers(this.containers, this.projects);
      this.rows = listRows(this.groups, { query: this.query, collapsed: this.collapsed });
      this.logKey = `logs-${this.logsId ?? "none"}`;
    }
    this.makeSearch();
    this.startClocks(cx);
    if (saved) {
      // The host cannot restore exact pixel or horizontal offsets.
      if (this.follow) this.scrollLogToEnd();
      else if (this.logsReady && this.logs.length) {
        this.logScroll.scroll_to_item(scrollItemFor(saved.scrollPosition, this.logs.length));
      }
      cx.timer.after(0, (cx) => {
        this.readStats(cx);
        this.readLogs(cx);
        this.readBuildAvailability(cx);
      });
    }
    this.handle.focus();
  }

  // InputState.new is a host call and must not run during render.
  makeSearch() {
    const input = InputState.new({ placeholder: "Filter by name, image, port…", value: this.query });
    input.on("change", (_e, cx) => {
      this.query = input.value();
      this.rows = listRows(this.groups, { query: this.query, collapsed: this.collapsed });
      cx.notify();
    });
    input.on("focus", (_e, cx) => {
      this.searchFocused = true;
      cx.notify();
    });
    input.on("blur", (_e, cx) => {
      this.searchFocused = false;
      cx.notify();
    });
    input.on("submit", (_e, cx) => {
      input.blur();
      this.handle.focus();
      cx.notify();
    });
    this.searchInput = input;
  }

  makeColimaInputs() {
    const saved = shared(COLIMA_KEY);
    const command = InputState.new({ value: typeof saved === "string" && saved ? saved : DEFAULT_COMMAND });
    const cpu = InputState.new({ placeholder: "Default" });
    const memory = InputState.new({ placeholder: "Default" });
    this.colimaInputs = { command, cpu, memory };
    this.colimaSyncing = false;
    for (const input of [command, cpu, memory]) {
      input.on("focus", (_e, cx) => { this.colimaInputFocused = true; cx.notify(); });
      input.on("blur", (_e, cx) => { this.colimaInputFocused = false; cx.notify(); });
    }
    const syncResources = () => {
      try {
        const parsed = parseCommand(command.value());
        this.colimaSyncing = true;
        cpu.set_value(parsed.cpu ?? "");
        memory.set_value(parsed.memory ?? "");
      } catch { /* Keep the previous values while the command is being edited. */ }
      finally { this.colimaSyncing = false; }
    };
    command.on("change", (_e, cx) => {
      if (this.colimaSyncing) return;
      syncResources();
      this.colimaError = null;
      cx.notify();
    });
    for (const [key, input] of [["cpu", cpu], ["memory", memory]]) {
      input.on("change", (_e, cx) => {
        if (this.colimaSyncing) return;
        try {
          const next = setResource(command.value(), key, input.value());
          this.colimaSyncing = true;
          command.set_value(next);
          this.colimaError = null;
        } catch (e) { this.colimaError = e.message; }
        finally { this.colimaSyncing = false; }
        cx.notify();
      });
    }
    syncResources();
  }

  saveColima() {
    const text = this.colimaInputs.command.value().trim();
    const parsed = parseCommand(text);
    for (const key of ["cpu", "memory"]) {
      const value = this.colimaInputs[key].value().trim();
      if (value !== (parsed[key] ?? "")) throw new Error(`Check the ${key === "cpu" ? "CPU" : "RAM"} value before saving.`);
    }
    setShared(COLIMA_KEY, text);
    return text;
  }

  saveColimaAction(cx) {
    try { this.saveColima(); this.colimaError = null; }
    catch (e) { this.colimaError = e.message; }
    cx.notify();
  }

  async currentDockerContext() {
    const result = await call(actions.contexts(), 5000);
    if (result.code !== 0) return null;
    try { return parseCurrentContext(result.stdout); }
    catch { return null; }
  }

  updateDaemon(context, answer) {
    const previous = this.daemon.kind;
    this.dockerContext = context;
    this.daemon = dockerDaemon(context, {
      reachability: dockerReachability(answer),
      rememberedColima: this.rememberedColima,
    });
    if (context && this.daemon.rememberColima !== this.rememberedColima) {
      this.rememberedColima = this.daemon.rememberColima;
      try { setShared(COLIMA_CONTEXT_KEY, this.rememberedColima); } catch { /* Keep it for this window. */ }
    }
    if (previous === this.daemon.kind) return;
    if (this.daemon.kind === "colima") {
      if (!this.colimaInputs) this.makeColimaInputs();
    } else {
      this.colimaOpen = false;
      this.colimaInputFocused = false;
      this.colimaConfirmStop = false;
      this.colimaStatus = { state: "checking" };
      this.colimaError = null;
      this.colimaSeq++;
      this.colimaReadBusy = false;
    }
  }

  readColima(cx) {
    if (this.daemon.kind !== "colima" || this.colimaReadBusy || this.colimaBusy || !this.visible()) return;
    this.colimaReadBusy = true;
    const seq = ++this.colimaSeq;
    cx.spawn(async (cx) => {
      try {
        const result = await call({ command: "colima", args: ["list", "--profile", "default", "--json"] }, PS_TIMEOUT);
        if (seq !== this.colimaSeq) return;
        if (result.code !== 0) {
          this.colimaStatus = { state: "missing" };
          this.colimaError = result.stderr?.trim() || "Could not read Colima status.";
        } else {
          try { this.colimaStatus = parseList(result.stdout); }
          catch { this.colimaStatus = { state: "unknown" }; this.colimaError = "Could not parse Colima status."; }
        }
      } finally {
        if (seq === this.colimaSeq) this.colimaReadBusy = false;
        cx.notify();
      }
    });
  }

  actColima(kind, cx) {
    if (this.daemon.kind !== "colima" || this.colimaBusy) return;
    if (this.colimaStatus.state !== (kind === "start" ? "stopped" : "running")) return;
    if (kind === "stop" && !this.colimaConfirmStop) {
      this.colimaConfirmStop = true;
      cx.notify();
      return;
    }
    let args;
    try {
      if (kind === "start") args = ["start", ...parseCommand(this.saveColima()).args, "--profile", "default"];
      else args = ["stop", "--profile", "default"];
    } catch (e) { this.colimaError = e.message; cx.notify(); return; }
    this.colimaConfirmStop = false;
    this.colimaBusy = kind === "start" ? "Starting…" : "Stopping…";
    this.colimaError = null;
    this.colimaSeq++;
    this.colimaReadBusy = false;
    cx.notify();
    cx.spawn(async (cx) => {
      const context = await this.currentDockerContext();
      let daemon = dockerDaemon(context);
      const fallback = { reachability: "offline", rememberedColima: this.rememberedColima };
      if (daemon.kind !== "colima" && dockerDaemon(context, fallback).kind === "colima") {
        const answer = await call(actions.ps(), PS_TIMEOUT);
        daemon = dockerDaemon(context, { ...fallback, reachability: dockerReachability(answer) });
      }
      if (daemon.kind === "colima") {
        const result = await call({ command: "colima", args }, COMPOSE_TIMEOUT);
        if (result.code !== 0) this.colimaError = result.stderr?.trim() || result.stdout?.trim() || `Colima ${kind} failed.`;
      } else {
        this.actionError = "The active Docker connection changed. No Colima command was run.";
      }
      this.colimaBusy = null;
      this.colimaStatus = { state: "checking" };
      this.readNow(cx);
      this.readLogs(cx);
    });
  }


  startClocks(cx) {
    cx.timer.every(PS_EVERY, (cx) => this.readPs(cx));
    cx.timer.every(STATS_EVERY, (cx) => this.readStats(cx));
    cx.timer.every(LOGS_EVERY, (cx) => this.readLogs(cx));
    cx.timer.every(PRESENCE_EVERY, (cx) => this.resumeIfNeeded(cx));
    cx.timer.every(COLIMA_EVERY, (cx) => this.readColima(cx));
    cx.timer.after(0, (cx) => this.readPs(cx));
    cx.timer.after(FIRST_LOOK, (cx) => {
      if (!this.ready) this.readPs(cx);
    });
  }


  readPs(cx) {
    if (this.psBusy) return;
    if (!this.visible() && !this.force && this.updatedAt && Date.now() - this.updatedAt < HIDDEN_EVERY) return;
    this.psBusy = true;
    const seq = ++this.psSeq;
    cx.spawn(async (cx) => {
      try {
        const [answer, context] = await Promise.all([
          call(actions.ps(), PS_TIMEOUT),
          this.currentDockerContext(),
        ]);
        if (seq !== this.psSeq) return; // a newer read is on its way: this one is old news
        this.updateDaemon(context, answer);
        if (this.colimaStatus.state === "checking") this.readColima(cx);
        if (answer.code !== 0) {
          const text = actions.explain(answer).text;
          if (text === this.error) return; // the same daemon, down: nothing to redraw
          this.error = text;
          this.ready = true;
          return;
        }
        const next = parsePs(answer.stdout);
        this.rememberProjects(next);
        // Do not let an in-flight read overwrite optimistic action state.
        for (const c of next) {
          const b = this.busy[c.id];
          if (b) Object.assign(c, b.fake);
        }
        const changed = this.error !== null || signature(next) !== signature(this.containers);
        this.error = null;
        this.ready = true;
        this.updatedAt = Date.now();
        if (changed) {
          // Keep the rows and selected container pointing at the same objects for optimistic actions.
          this.containers = next;
          this.groups = groupContainers(this.containers, this.projects);
          this.rows = listRows(this.groups, { query: this.query, collapsed: this.collapsed });
        }
        // Apply may have finished without changing the list since the last poll.
        if ((changed || this.applySelection) && this.keepSelection()) this.readLogs(cx);
        this.readBuildAvailability(cx);
      } finally {
        // An answer a newer read has overtaken must not free the gate that read is using.
        if (seq === this.psSeq) this.psBusy = false;
        cx.notify();
      }
    });
  }

  readStats(cx) {
    if (this.statsBusy) return;
    if (!this.visible() && Date.now() - this.statsAt < HIDDEN_EVERY) return;
    const up = this.containers.filter((c) => c.state === "running");
    if (!up.length) {
      if (Object.keys(this.stats).length) {
        this.stats = {};
        this.statsPrev = {};
        cx.notify();
      }
      return;
    }
    this.statsBusy = true;
    const seq = ++this.statsSeq;
    const at = Date.now();
    cx.spawn(async (cx) => {
      let changed = false;
      try {
        const answer = await call(actions.stats(up.map((c) => c.name)), STATS_TIMEOUT);
        if (seq !== this.statsSeq) return;
        if (answer.code === 0) {
          const next = {};
          for (const [name, rec] of Object.entries(parseStats(answer.stdout))) {
            const prev = this.statsPrev[name];
            next[name] = rates(rec, prev?.rec ?? null, prev ? at - prev.at : 0);
            this.statsPrev[name] = { rec, at };
          }
          changed = statsSignature(next) !== statsSignature(this.stats);
          this.stats = next;
          this.statsAt = at;
        }
      } finally {
        // An answer a newer read has overtaken must not free the gate that read is using.
        if (seq === this.statsSeq) this.statsBusy = false;
        if (changed) cx.notify();
      }
    });
  }

  // Queue a new read when selection changes during an in-flight request.
  readLogs(cx) {
    if (!this.logsId) return;
    if (!this.visible() && Date.now() - this.logsAt < HIDDEN_EVERY) return;
    if (this.logsReady && !this.follow) return; // paused: the shown lines are the answer
    const c = this.byId(this.logsId);
    if (!c) return;
    if (this.logsBusy) {
      this.logsWait = true;
      return;
    }
    this.logsBusy = true;
    this.logsWait = false;
    const id = c.id;
    const first = !this.logsReady;
    const cleared = this.clearedAt[id] ?? null;
    const read = ++this.logsSeqAt;
    cx.spawn(async (cx) => {
      let news = false;
      try {
        // After Clear, read from its boundary rather than restoring the old tail.
        const since = first ? null : sinceFor(this.logs);
        const cmd = since
          ? actions.logsSince(id, since)
          : cleared
            ? actions.logsSince(id, cleared, { tail: LOG_TAIL })
            : actions.logs(id, { tail: first ? LOG_TAIL : 200 });
        const answer = await call(cmd, LOGS_TIMEOUT);
        if (this.logsId !== id || read !== this.logsSeqAt) return;
        if (answer.code !== 0) {
          const why = actions.explain(answer);
          this.logsError = why.kind === "gone" ? null : why.text;
          this.logsReady = true;
          news = true;
          return;
        }
        this.logsError = null;
        const batch = mergeStreams(answer.stdout, answer.stderr);
        // Docker's --since includes the boundary line, so exclude it on every read.
        const lines = cleared ? afterStamp(batch, cleared) : batch;
        if (first) {
          this.logs = capped(toRecords(lines, 0));
          this.logsSeq = this.logs.length;
          this.logsReady = true;
          this.scrollLogToEnd();
          news = true;
        } else {
          const add = appended(this.logs, lines, this.logsSeq);
          if (add.length) {
            this.logsSeq += add.length;
            this.logs = capped([...this.logs, ...add]);
            if (this.follow) this.scrollLogToEnd();
            news = true;
          }
        }
      } finally {
        this.logsBusy = false;
        this.logsAt = Date.now();
        if (news) cx.notify();
        if (this.logsWait) {
          this.logsWait = false;
          cx.timer.after(0, (cx) => this.readLogs(cx));
        }
      }
    });
  }

  // Use the newest displayed timestamp so unread lines survive Clear.
  clearLogs(cx) {
    const id = this.logsId;
    if (!id) return;
    const newest = lastStamp(this.logs);
    const stamp = newest ?? stampAt(Date.now());
    this.logsSeqAt++; // an answer already on its way is about the lines that were just dropped
    this.clearedAt[id] = stamp;
    this.logs = [];
    this.logsSeq = 0;
    this.logsReady = false;
    this.logsError = null;
    this.logsAt = 0;
    this.follow = true; // a cleared view is about what comes next, so it follows again
    this.readLogs(cx);
    cx.notify();
  }

  noteLogWheel(e, cx) {
    if (!this.follow || !this.logsReady) return;
    if (!(e.delta?.y > 0 || e.delta_lines?.y > 0)) return;
    this.follow = false;
    cx.notify();
  }

  // Plain scroll areas have no scroll_to_bottom; reveal the last row after layout.
  scrollLogToEnd() {
    const last = this.logs.length - 1;
    if (last < 0) return;
    this.logScroll?.scroll_to_item(last);
  }


  visible() {
    const w = appWindow();
    return w ? w.visible !== false : true;
  }

  resumeIfNeeded(cx) {
    const visible = this.visible();
    if (visible && this.hidden) {
      this.hidden = false;
      this.force = true;
      this.readPs(cx);
      this.readStats(cx);
      this.readLogs(cx);
      this.readColima(cx);
      this.force = false;
    } else if (!visible) {
      this.hidden = true;
    }
  }

  byId(id) {
    return this.containers.find((c) => c.id === id) ?? null;
  }

  selected() {
    return this.byId(this.selectedId);
  }

  toggleLogPreference(name, key, cx) {
    const saved = shared(LOG_PREFERENCES_KEY);
    const current = logPreferences(saved, name);
    this.logPreferences = setLogPreference(saved, name, key, !current[key]);
    try { setShared(LOG_PREFERENCES_KEY, this.logPreferences); } catch { /* Keep it for this window. */ }
    cx.notify();
  }

  busyLabel(id) {
    return this.busy[id]?.label ?? null;
  }

  keepSelection() {
    const previous = this.applySelection;
    // Compose can briefly remove the selected replica before its replacement is visible.
    if (previous && this.projectBusy[previous.project] === APPLYING_LABEL) return false;
    this.applySelection = null;
    if (this.selectedId && this.byId(this.selectedId)) return false;

    const replacement = previous && this.containers.find((c) =>
      !c.oneoff && c.project === previous.project && c.service === previous.service &&
      (previous.number ? c.number === previous.number : c.name === previous.name));
    const next = replacement?.id ?? this.containers.slice().sort((a, b) => a.name.localeCompare(b.name))[0]?.id ?? null;
    if (next === this.selectedId) return false;
    this.selectedId = next;
    this.selectChanged({ keepActionError: Boolean(previous) });
    return true;
  }

  select(c, cx) {
    if (!c) return;
    if (c.id !== this.selectedId) {
      this.selectedId = c.id;
      this.selectChanged();
    }
    this.readLogs(cx);
    this.readBuildAvailability(cx);
    cx.notify();
  }

  selectChanged({ keepActionError = false } = {}) {
    this.logs = [];
    this.logsSeq = 0;
    this.logsReady = false;
    this.logsError = null;
    this.logsId = this.selectedId;
    this.logsAt = 0;
    this.logKey = `logs-${this.selectedId ?? "none"}`;
    this.logsWait = true; // a read in flight for the old container is followed by this one
    this.confirmRemove = null;
    this.confirmRebuild = null;
    this.applySelection = null;
    if (!keepActionError) this.actionError = null;
    this.statsPrev = {};
  }

  toggleGroup(name, cx) {
    const next = new Set(this.collapsed);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    this.collapsed = next;
    writeCollapsed([...next]);
    this.rows = listRows(this.groups, { query: this.query, collapsed: next });
    cx.notify();
  }

  setHover(id, cx) {
    if (this.hoverId === id) return;
    this.hoverId = id;
    cx.notify();
  }

  move(delta, cx) {
    const next = nextContainer(this.groups, {
      query: this.query, collapsed: this.collapsed, includeFolded: this.sidebarHidden,
      selectedId: this.selectedId, delta,
    });
    if (next) this.select(next, cx);
  }


  rememberProjects(containers) {
    let changed = false;
    for (const c of containers) {
      if (!c.project || !c.workdir || !c.configFiles || c.oneoff) continue;
      const files = c.configFiles.split(",").filter(Boolean);
      if (!files.length || files.some((f) => !f.startsWith("/"))) continue;
      const old = this.projects.find((p) => p.name === c.project);
      if (old) continue;
      this.projects.push({ name: c.project, workdir: c.workdir, files, envFile: c.environmentFile || null, profiles: [] });
      changed = true;
    }
    if (changed) writeProjects(this.projects);
  }

  rebuildGroups() {
    this.groups = groupContainers(this.containers, this.projects);
    this.rows = listRows(this.groups, { query: this.query, collapsed: this.collapsed });
  }

  addCompose(cx) {
    cx.spawn(async (cx) => {
      try {
        const files = await pickFiles({ prompt: "Choose Compose files in merge order", multiple: true });
        if (!files?.length) return;
        const file = files[0];
        const workdir = file.slice(0, file.lastIndexOf("/")) || "/";
        const args = ["compose"];
        for (const path of files) args.push("-f", path);
        const answer = await call({ command: "docker", args: [...args, "config", "--format", "json"], cwd: workdir }, PS_TIMEOUT);
        if (answer.code !== 0) {
          this.actionError = `Cannot add Compose: ${actions.explain(answer).text}`;
          return;
        }
        const config = JSON.parse(answer.stdout);
        if (!config.name) throw new Error("Compose did not return a project name.");
        if (this.projectBusy[config.name]) throw new Error(`Project "${config.name}" is busy.`);
        const index = this.projects.findIndex((p) => p.name === config.name);
        const project = { name: config.name, workdir, files, envFile: null, profiles: [] };
        if (index < 0) this.projects.push(project);
        else this.projects[index] = project;
        writeProjects(this.projects);
        this.rebuildGroups();
        this.actionError = null;
        this.readBuildAvailability(cx);
      } catch (e) {
        this.actionError = `Cannot add Compose: ${e?.message ?? String(e)}`;
      } finally {
        cx.notify();
      }
    });
  }

  projectAction(kind, group, cx) {
    if (kind === "cancel-down") { this.confirmDown = null; cx.notify(); return; }
    if (kind === "forget" && !group.total && !this.projectBusy[group.name]) {
      this.projects = this.projects.filter((p) => p.name !== group.name);
      writeProjects(this.projects);
      this.rebuildGroups();
      cx.notify();
      return;
    }
    if (kind === "down") { this.confirmDown = group.name; cx.notify(); return; }
    if (kind !== "up" && kind !== "confirm-down") return;
    const p = this.projects.find((x) => x.name === group.name);
    if (!p) {
      this.actionError = `Compose configuration for ${group.name} is unavailable. Add its Compose file first.`;
      cx.notify();
      return;
    }
    if (this.projectBusy[p.name] || this.containers.some((c) => c.project === p.name && this.busy[c.id])) return;
    this.confirmDown = null;
    this.projectBusy[p.name] = kind === "up" ? STARTING_LABEL : "Taking down…";
    this.actionError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const answer = await call(actions.compose(p, kind === "up" ? ["up", "-d", "--remove-orphans=false"] : ["down", "--remove-orphans=false"]), COMPOSE_TIMEOUT);
        if (answer.code !== 0) this.actionError = `Compose ${kind === "up" ? "up" : "down"} failed: ${actions.explain(answer).text}`;
      } finally {
        delete this.projectBusy[p.name];
        this.readNow(cx);
      }
    });
  }

  composeProject(c) {
    return this.projects.find((p) => p.name === c?.project);
  }

  readBuildAvailability(cx) {
    const c = this.selected();
    if (!c?.service || c.oneoff) return;
    const project = this.composeProject(c);
    if (!project) return;

    let services = this.buildAvailability.get(project);
    if (!services) {
      services = new Map();
      this.buildAvailability.set(project, services);
    }
    const service = c.service;
    if (services.has(service)) return;
    services.set(service, false);
    cx.spawn(async (cx) => {
      try {
        const hasBuild = await serviceHasBuild(project, service);
        if (hasBuild && this.buildAvailability.get(project) === services) {
          services.set(service, true);
          cx.notify();
        }
      } catch {
        // Keep the button hidden when Compose cannot verify the configuration. Refresh retries.
      }
    });
  }

  rebuild(c, apply, cx) {
    const p = this.composeProject(c);
    if (!p) {
      this.actionError = `Compose configuration for ${c.project} is unavailable.`;
      cx.notify();
      return;
    }
    if (this.projectBusy[p.name] || this.containers.some((item) => item.project === p.name && this.busy[item.id])) return;
    this.confirmRebuild = null;
    this.projectBusy[p.name] = "Building…";
    this.rebuildingServices.set(p.name, c.service);
    this.actionError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!await serviceHasBuild(p, c.service)) throw new Error(`Service ${c.service} has no build configuration.`);
        const answer = await call(actions.compose(p, ["build", c.service]), COMPOSE_TIMEOUT);
        if (answer.code !== 0) throw new Error(actions.explain(answer).text);
        const service = `${p.name} / ${c.service}`;
        if (!apply) {
          notify({ title: "Image rebuilt", body: `${service}. Use Up to apply it.`, level: "info" });
          return;
        }

        this.rebuildingServices.delete(p.name);
        if (this.selectedId === c.id) this.applySelection = c;
        this.projectBusy[p.name] = APPLYING_LABEL;
        cx.notify();
        const applied = await call(actions.compose(p, [
          "up", "-d", "--no-deps", "--no-build", "--pull", "never",
          "--force-recreate", "--remove-orphans=false", c.service,
        ]), COMPOSE_TIMEOUT);
        if (applied.code !== 0) {
          this.actionError = `Image rebuilt, but applying it failed: ${actions.explain(applied).text}`;
          return;
        }
        notify({ title: "Image rebuilt and applied", body: service, level: "info" });
      } catch (e) {
        this.actionError = `Rebuild failed: ${e?.message ?? String(e)}`;
      } finally {
        this.rebuildingServices.delete(p.name);
        delete this.projectBusy[p.name];
        this.readNow(cx);
      }
    });
  }

  // Event contexts expire after await; the spawned task has its own context.
  act(kind, c, cx) {
    if (!c) return;
    if (kind === "rebuild") {
      if (this.busy[c.id] || this.projectBusy[c.project]) return;
      this.confirmRemove = null;
      this.confirmRebuild = c.id;
      cx.notify();
      return;
    }
    if (kind === "build-only" || kind === "build-apply") {
      if (this.confirmRebuild !== c.id) return;
      return this.rebuild(c, kind === "build-apply", cx);
    }
    if (kind === "shell") return this.openShell(c);
    if (kind === "logs-terminal") return this.openLogsTerminal(c);
    const cmd = {
      start: () => actions.start(c.id),
      stop: () => actions.stop(c.id),
      restart: () => actions.restart(c.id),
      remove: () => actions.remove(c.id),
    }[kind]?.();
    if (!cmd) return;
    if (this.busy[c.id] || this.projectBusy[c.project]) return; // the press it is already doing

    const token = ++this.actionToken;
    const fake = pendingState(kind);
    const undo = { state: c.state, status: c.status, dot: c.dot, health: c.health };
    Object.assign(c, fake);
    this.busy[c.id] = { kind, label: busyWord(kind), fake, undo, token };
    this.actionError = null;
    this.confirmRemove = null;
    this.confirmRebuild = null;
    cx.notify();

    cx.spawn(async (cx) => {
      const answer = await call(cmd, ACTION_TIMEOUT);
      const mine = this.busy[c.id];
      if (!mine || mine.token !== token) return; // a later press took this container over
      delete this.busy[c.id];
      // A concurrent read may have replaced the container object.
      const now = this.byId(c.id);
      if (answer.code !== 0) {
        if (now) Object.assign(now, undo);
        this.actionError = `${word(kind)} failed: ${actions.explain(answer).text}`;
        this.readNow(cx);
        return;
      }
      if (kind === "remove") {
        notify({ title: "Container removed", body: c.name.replace(/^\//, ""), level: "info" });
        if (this.logsId === c.id) {
          this.selectedId = null;
          this.selectChanged();
        }
        this.readNow(cx);
        return;
      }
      this.readNow(cx);
    });
  }

  readNow(cx) {
    this.psBusy = false;
    this.psSeq++;
    this.readPs(cx);
    this.statsBusy = false;
    this.statsSeq++;
    this.statsPrev = {};
    this.readStats(cx);
    cx.notify();
  }

  refresh(cx) {
    this.logsWait = false;
    this.confirmRebuild = null;
    this.buildAvailability = new WeakMap();
    this.readBuildAvailability(cx);
    this.readNow(cx);
    this.readLogs(cx);
    this.readColima(cx);
  }

  openShell(c) {
    const name = c.name.replace(/^\//, "");
    run("tab.new", { name: `${name} · shell`, argv: ["docker", "exec", "-it", c.id, "bash"] });
    notify({
      title: "Opening a shell",
      body: `${name} · bash. If the image has no bash, run: docker exec -it ${name} sh`,
      level: "info",
      timeout: 6000,
    });
    this.closeSelf();
  }

  openLogsTerminal(c) {
    const name = c.name.replace(/^\//, "");
    run("tab.new", { name: `${name} · logs`, argv: ["docker", "logs", "-f", "--tail", "500", c.id] });
    this.closeSelf();
  }

  // Herdr provides no clipboard write; show selectable text in a notification.
  announceCopy(text) {
    notify({ title: "Copy", body: text, level: "info", timeout: 5000 });
  }


  render(_cx) {
    const t = theme();
    const s = settings();
    const mono = s?.font_family ?? "JetBrains Mono";
    const monoSize = Math.max(10, (Number(s?.font_size) || 12) - 1);
    const sel = this.selected();
    const project = this.composeProject(sel);
    const rebuilding = Boolean(sel?.service && this.rebuildingServices.get(sel.project) === sel.service);
    const logPrefs = logPreferences(this.logPreferences, sel?.name);
    const busyIds = {};
    for (const [id, b] of Object.entries(this.busy)) busyIds[id] = b.label;

    const head = header(t, {
      counts: summaryText(this.containers),
      query: this.query,
      field: this.searchInput ? Input.new(this.searchInput).h(24).px(2).rounded(6).bg(t.background).text_size(12).text_color(t.foreground) : null,
      focused: this.searchFocused,
      daemon: {
        name: this.daemon.name,
        context: this.dockerContext?.name,
        state: !this.ready ? "checking" : this.error ? "unavailable" : "available",
      },
      colima: this.daemon.kind === "colima" ? {
        status: this.colimaStatus,
        docker: !this.ready ? "Checking…" : this.error ? "Unavailable" : "Available",
        busy: this.colimaBusy,
        error: this.colimaError,
        confirmingStop: this.colimaConfirmStop,
        open: this.colimaOpen,
        onOpenChange: (open, cx) => {
          this.colimaOpen = open;
          if (!open) this.colimaConfirmStop = false;
          cx.notify();
        },
        commandInput: this.colimaInputs?.command,
        cpuInput: this.colimaInputs?.cpu,
        memoryInput: this.colimaInputs?.memory,
        onSave: (_e, cx) => this.saveColimaAction(cx),
        onStart: (_e, cx) => this.actColima("start", cx),
        onStop: (_e, cx) => this.actColima("stop", cx),
      } : null,
      actionError: this.actionError,
      updatedAt: this.updatedAt ? agoText(Math.round((Date.now() - this.updatedAt) / 1000)) : "",
      onRefresh: (_e, cx) => this.refresh(cx),
      onAddCompose: (_e, cx) => this.addCompose(cx),
      sidebarHidden: this.sidebarHidden,
      onToggleSidebar: (_e, cx) => {
        this.sidebarHidden = !this.sidebarHidden;
        if (this.sidebarHidden) this.handle.focus();
        cx.notify();
      },
      onClose: () => this.closeSelf(),
    });

    const list = v_flex().w(SIZE.listWidth).flex_none().h_full().min_h(0).bg(t.chrome).border_r(1).border_color(t.border)
      .child(
        div().id("dm-list").flex_1().min_h(0).overflow_y_scrollbar().py(4).px(5)
          .child(containerList(t, {
            groups: this.groups,
            rows: this.rows,
            collapsed: this.collapsed,
            selectedId: this.selectedId,
            hoverId: this.hoverId,
            busy: busyIds,
            projectBusy: this.projectBusy,
            confirmDown: this.confirmDown,
            ready: this.ready,
            error: this.error,
            onSelect: (c, cx) => this.select(c, cx),
            onToggleGroup: (name, cx) => this.toggleGroup(name, cx),
            onAction: (kind, c, cx) => this.act(kind, c, cx),
            onProjectAction: (kind, group, cx) => this.projectAction(kind, group, cx),
            onHoverRow: (id, cx) => this.setHover(id, cx),
          })),
      );

    const right = v_flex().flex_1().min_w(0).h_full().min_h(0)
      .when(!sel, (el) => el.child(emptyDetails(t, { ready: this.ready, error: this.error })))
      .when(Boolean(sel), (el) =>
        el.child(
          v_flex().flex_1().min_h(0).p(16).gap(13)
            .child(details(t, {
              c: sel,
              stats: this.stats[sel.name],
              busy: Boolean(this.busy[sel.id] || this.projectBusy[sel.project]),
              busyLabel: this.busy[sel.id]?.label ?? this.projectBusy[sel.project] ?? null,
              composeStarting: this.projectBusy[sel.project] === STARTING_LABEL,
              canRebuild: rebuilding || this.buildAvailability.get(project)?.get(sel.service) === true,
              rebuilding,
              confirmingRebuild: this.confirmRebuild === sel.id,
              confirmingRemove: this.confirmRemove === sel.id,
              detailsHidden: this.detailsHidden,
              onToggleDetails: (cx) => { this.detailsHidden = !this.detailsHidden; cx.notify(); },
              home: home(),
              onAction: (kind, c, cx) => this.act(kind, c, cx),
              onConfirmRemove: (c, cx) => {
                this.confirmRebuild = null;
                this.confirmRemove = c.id;
                cx.notify();
              },
              onCancelRemove: (cx) => {
                this.confirmRemove = null;
                cx.notify();
              },
              onCopy: (text) => this.announceCopy(text),
            }))
            .child(
              v_flex().flex_1().min_h(0).border_1().border_color(t.border).rounded(SIZE.radius - 1).bg(t.surface)
                .child(logsView(t, {
                  id: this.logKey,
                  scroll: this.logScroll,
                  records: this.logs,
                  follow: this.follow,
                  ready: this.logsReady,
                  error: this.logsError,
                  mono,
                  size: monoSize,
                  timestamps: logPrefs.timestamps,
                  wrap: logPrefs.wrap,
                  onToggleTimestamps: (cx) => this.toggleLogPreference(sel.name, "timestamps", cx),
                  onToggleWrap: (cx) => this.toggleLogPreference(sel.name, "wrap", cx),
                  onToggleFollow: (cx) => {
                    this.follow = !this.follow;
                    if (this.follow) {
                      this.scrollLogToEnd();
                      this.readLogs(cx);
                    }
                    cx.notify();
                  },
                  onClear: (cx) => this.clearLogs(cx),
                  onScrollWheel: (e, cx) => this.noteLogWheel(e, cx),
                  onLogsTerminal: () => this.openLogsTerminal(sel),
                  onCopyAll: () => this.announceCopy(this.logs.map((r) => r.text).join("\n")),
                })),
            ),
        ),
      );

    return v_flex().id("dm-root").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.keys(e, cx))
      .child(head)
      .child(h_flex().flex_1().min_h(0).when(!this.sidebarHidden, (el) => el.child(list)).child(right));
  }

  keys(e, cx) {
    if (this.colimaInputFocused) return;
    if (e.key === "escape") {
      if (this.confirmRebuild !== null) {
        this.confirmRebuild = null;
      } else if (this.query) {
        this.query = "";
        if (this.searchInput) this.searchInput.replace("");
        this.rows = listRows(this.groups, { collapsed: this.collapsed });
      } else if (props()?.overlay) {
        closeOverlay(props().overlay);
      } else {
        return;
      }
      cx.stop_propagation();
      cx.notify();
      return;
    }
    const delta = navigationDelta(e.key);
    if (delta && !this.searchFocused) {
      this.move(delta, cx);
      cx.stop_propagation();
      return;
    }
    if (e.key === "/" && !this.searchFocused) {
      this.searchInput?.focus();
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (e.key === "r" && e.modifiers?.secondary) {
      this.refresh(cx);
      cx.stop_propagation();
    }
  }

  closeSelf() {
    const p = props();
    if (p?.overlay) closeOverlay(p.overlay);
    return true;
  }

  close() {
    if (!this.isOverlay) return;
    let position = null;
    if (this.logsReady && this.logs.length) {
      const offset = this.logScroll.offset();
      const content = this.logScroll.content_size();
      if (content.height > 0) position = { y: offset.y, height: content.height };
    }
    lastOverlay = snapshotView(this, position);
  }
}


function pendingState(kind) {
  if (kind === "stop") return { state: "exited", status: "Stopped", dot: "stopped" };
  if (kind === "start") return { state: "starting", status: "Starting", dot: "warning" };
  if (kind === "restart") return { state: "restarting", status: "Restarting", dot: "warning" };
  return { state: "removing", status: "Removing", dot: "warning" };
}

function busyWord(kind) {
  return { start: STARTING_LABEL, stop: "Stopping…", restart: "Restarting…", remove: "Removing…" }[kind] ?? "Working…";
}

function agoText(seconds) {
  const d = Math.max(0, seconds || 0);
  return d < 60 ? ` · ${String(d)}s ago` : d < 3600 ? ` · ${String(Math.round(d / 60))}m ago` : ` · ${String(Math.round(d / 3600))}h ago`;
}

function word(kind) {
  return kind === "remove" ? "Remove" : kind[0].toUpperCase() + kind.slice(1);
}

function signature(containers) {
  return containers.map((c) => `${c.id}\t${c.name}\t${c.state}\t${c.status}\t${c.dot}\t${c.health ?? ""}\t${c.project}\t${c.service}\t${c.number}\t${c.workdir}\t${c.configFiles}\t${c.environmentFile}`).join("\n");
}

function statsSignature(stats) {
  return Object.entries(stats)
    .map(([name, s]) => `${name}\t${fixed(s.cpu)}\t${s.mem ?? ""}\t${fixed(s.memPercent)}\t${Math.round(s.netInRate ?? 0)}\t${Math.round(s.netOutRate ?? 0)}\t${Math.round(s.blockInRate ?? 0)}\t${Math.round(s.blockOutRate ?? 0)}\t${s.pids ?? ""}`)
    .join("\n");
}

function fixed(n) {
  return n == null ? "" : n.toFixed(1);
}

function readCollapsed() {
  const v = shared(COLLAPSED_KEY);
  return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
}
function writeCollapsed(list) {
  // setShared cannot be called during render.
  try {
    setShared(COLLAPSED_KEY, list);
  } catch {
  }
}

function readProjects() {
  const value = shared(PROJECTS_KEY);
  return Array.isArray(value) ? value.filter((p) => p && typeof p.name === "string" && typeof p.workdir === "string" && Array.isArray(p.files) && p.files.every((f) => typeof f === "string")) : [];
}

function writeProjects(projects) {
  try { setShared(PROJECTS_KEY, projects); } catch { /* A later change retries. */ }
}
