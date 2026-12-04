import { SIZE, div, h_flex, v_flex, mark, chip, button, section, fact, meter, containerStatusIcon } from "./ui.js";
import { imageIcon, glyph } from "./icons.js";
import { bytesText, rateText, percentText, tildify, anyHost } from "./format.js";
import { isUp, canStart, canStop, startupLabel } from "../../core/domain/containers.js";

const DOT_COLOR = { running: "done", stopped: "dim", error: "blocked", warning: "working", paused: "working" };

function statusWord(c) {
  if (c.health === "unhealthy") return "Unhealthy";
  if (c.state === "running") return "Running";
  if (c.state === "paused") return "Paused";
  if (c.state === "restarting") return "Restarting";
  if (c.state === "exited") return /Exited \(0\)/.test(c.status) ? "Exited" : "Failed";
  if (c.state === "created") return "Created";
  if (c.state === "dead") return "Dead";
  return c.state;
}

function head(t, { c, busy, busyLabel, composeStarting, canRebuild, rebuilding, confirmingRebuild, confirmingRemove, detailsHidden, onToggleDetails, onAction, onConfirmRemove, onCancelRemove }) {
  const up = isUp(c);
  const startup = startupLabel(c, composeStarting);
  const canRun = canStop(c);
  const startable = canStart(c);
  const showRebuild = canRebuild && !c.oneoff;
  return v_flex().gap(10)
    .child(
      h_flex().gap(10).items_center()
        .child(mark(imageIcon(c.image), 26))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(8).items_center().min_w(0)
            .child(div().truncate().text_size(15).font_semibold().text_color(t.foreground).child(c.name.replace(/^\//, "")))
            .child(h_flex().gap(5).flex_none().items_center()
              .child(containerStatusIcon(t, c.dot, 10, startup))
              .child(div().text_size(11.5).text_color(startup ? t.working : t[DOT_COLOR[c.dot]] ?? t.muted)
                .child(startup ?? (composeStarting ? null : busyLabel) ?? statusWord(c)))))
          .child(div().truncate().text_size(11.5).text_color(t.dim).child(c.status || c.state))),
    )
    .child(
      h_flex().gap(6).items_center().flex_wrap()
        .when(startable, (el) => el.child(button(t, { id: "act-start", icon: glyph("play"), label: "Start", primary: true, disabled: busy, onClick: (_e, cx) => onAction("start", c, cx) })))
        .when(canRun, (el) => el.child(button(t, { id: "act-stop", icon: glyph("stop"), label: "Stop", disabled: busy, onClick: (_e, cx) => onAction("stop", c, cx) })))
        .when(canRun || startable, (el) => el.child(button(t, { id: "act-restart", icon: glyph("restart"), label: "Restart", disabled: busy, onClick: (_e, cx) => onAction("restart", c, cx) })))
        .when(showRebuild && !confirmingRebuild, (el) =>
          el.child(button(t, {
            id: "act-rebuild",
            icon: glyph("refresh"),
            spinning: rebuilding,
            label: "Rebuild",
            disabled: busy,
            tooltip: "Build this service's image, with the option to apply it",
            onClick: (_e, cx) => onAction("rebuild", c, cx),
          })),
        )
        .when(showRebuild && confirmingRebuild, (el) =>
          el.child(
            h_flex().gap(4).items_center()
              .child(button(t, {
                id: "act-build-only",
                label: "Build only",
                disabled: busy,
                tooltip: "Build the image and leave the container as is. Esc to cancel.",
                onClick: (_e, cx) => onAction("build-only", c, cx),
              }))
              .child(button(t, {
                id: "act-build-apply",
                label: "Build & apply",
                disabled: busy,
                tooltip: "Build the image and recreate this service on it. Esc to cancel.",
                onClick: (_e, cx) => onAction("build-apply", c, cx),
              })),
          ),
        )
        .when(up, (el) => el.child(button(t, { id: "act-shell", icon: glyph("terminal"), label: "Terminal", disabled: busy, tooltip: "Open a shell in this container, in a new tab", onClick: (_e, cx) => onAction("shell", c, cx) })))
        .when(up, (el) => el.child(button(t, { id: "act-logs-term", icon: glyph("logs"), label: "Follow logs", disabled: busy, tooltip: "docker logs -f in a new tab", onClick: (_e, cx) => onAction("logs-terminal", c, cx) })))
        .when(!confirmingRemove, (el) =>
          el.child(button(t, { id: "act-remove", icon: glyph("trash"), label: "Remove", danger: true, disabled: busy, tooltip: "docker rm -f — deletes the container", onClick: (_e, cx) => onConfirmRemove(c, cx) })),
        )
        .when(confirmingRemove, (el) =>
          el.child(
            h_flex().gap(6).items_center().pl(4).pr(2).h(28).rounded(SIZE.radius).bg(t.raised).border_1().border_color(t.blocked)
              .child(div().text_size(11.5).text_color(t.muted).child("Delete this container?"))
              .child(button(t, { id: "act-remove-yes", icon: glyph("trash"), label: "Delete", danger: true, disabled: busy, onClick: (_e, cx) => onAction("remove", c, cx) }))
              .child(button(t, { id: "act-remove-no", label: "Keep", disabled: busy, onClick: (_e, cx) => onCancelRemove(cx) })),
          ),
        )
        .child(div().id("toggle-details").h(28).px(8).flex_none().flex().items_center()
          .text_size(12).text_color(t.muted).cursor_pointer()
          .hover((el) => el.text_color(t.foreground))
          .tooltip(detailsHidden ? "Show resources, ports and details" : "Hide resources, ports and details")
          .on_click((_e, cx) => onToggleDetails(cx))
          .child(detailsHidden ? "Details ▸" : "Details ▾")),
    );
}

function portChips(t, ports, onCopy) {
  if (!ports.length) return div().text_size(11.5).text_color(t.dim).child("No published ports");
  return h_flex().gap(5).children(
    ports.map((p, i) => {
      const label = p.exposed ? `${p.containerPort}/${p.proto}` : `${p.hostPort} → ${p.containerPort}`;
      const tip = p.exposed ? `Exposed on the container's network, not published to this machine` : `${anyHost(p.host) ? "Any interface" : p.host}:${p.hostPort} → ${p.containerPort}/${p.proto} — click to copy`;
      return div()
        .id(`port-${String(i)}`)
        .cursor_pointer()
        .tooltip(tip)
        .on_click(() => onCopy(p.exposed ? p.containerPort : p.hostPort))
        .child(chip(t, label, { color: p.exposed ? t.dim : t.muted, mono: true }));
    }),
  );
}

function resources(t, { c, stats }) {
  if (!isUp(c)) {
    return div().text_size(11.5).text_color(t.dim).child("Not running: no resources to read.");
  }
  if (!stats) {
    return v_flex().gap(6)
      .child(fact(t, "CPU", "reading…", { mono: true }))
      .child(fact(t, "Memory", "reading…", { mono: true }));
  }
  const memPercent = stats.memPercent ?? (stats.mem != null && stats.memLimit ? (stats.mem / stats.memLimit) * 100 : null);
  const tone = (p) => (p != null && p >= 85 ? t.blocked : p != null && p >= 60 ? t.working : t.accent);
  return v_flex().gap(9)
    .child(
      v_flex().gap(3)
        .child(h_flex().items_center().justify_between()
          .child(div().text_size(11).text_color(t.dim).child("CPU"))
          .child(div().text_size(11.5).font_medium().text_color(t.muted).child(percentText(stats.cpu))))
        .child(meter(t, stats.cpu, { tone: tone(stats.cpu) })),
    )
    .child(
      v_flex().gap(3)
        .child(h_flex().items_center().justify_between()
          .child(div().text_size(11).text_color(t.dim).child("MEMORY"))
          .child(div().text_size(11.5).font_medium().text_color(t.muted).child(`${bytesText(stats.mem)} / ${bytesText(stats.memLimit)}`))
          .child(div().text_size(11).text_color(t.dim).child(percentText(memPercent))))
        .child(meter(t, memPercent, { tone: tone(memPercent) })),
    )
    .child(
      h_flex().gap(14).children([
        h_flex().gap(5).items_center().child(mark(glyph("ports"), 11)).child(div().text_size(11).text_color(t.dim).child("NET")).child(div().text_size(11.5).text_color(t.muted).child(`↓ ${rateText(stats.netInRate)} ↑ ${rateText(stats.netOutRate)}`)),
        h_flex().gap(5).items_center().child(div().text_size(11).text_color(t.dim).child("DISK")).child(div().text_size(11.5).text_color(t.muted).child(`↓ ${rateText(stats.blockInRate)} ↑ ${rateText(stats.blockOutRate)}`)),
        h_flex().gap(5).items_center().child(div().text_size(11).text_color(t.dim).child("PIDS")).child(div().text_size(11.5).text_color(t.muted).child(String(stats.pids ?? 0))),
      ]),
    );
}

export function details(t, { c, stats, busy, busyLabel = null, composeStarting = false, canRebuild = false, rebuilding = false, confirmingRebuild = false, confirmingRemove, detailsHidden = false, onToggleDetails = () => {}, onAction, onCopy, onConfirmRemove, onCancelRemove, home }) {
  const facts = [
    fact(t, "Image", c.image, { mono: true }),
    fact(t, "ID", c.id.slice(0, 12), { mono: true }),
  ];
  if (c.project) facts.push(fact(t, "Project", c.service ? `${c.project} / ${c.service}` : c.project));
  if (c.workdir) facts.push(fact(t, "Folder", tildify(c.workdir, home), { mono: true }));
  return v_flex().gap(14)
    .child(head(t, { c, busy, busyLabel, composeStarting, canRebuild, rebuilding, confirmingRebuild, confirmingRemove, detailsHidden, onToggleDetails, onAction, onConfirmRemove, onCancelRemove }))
    .when(!detailsHidden, (el) => el
      .child(section(t, "Resources", [resources(t, { c, stats })]))
      .child(section(t, "Ports", [portChips(t, c.ports, onCopy)]))
      .child(section(t, "Details", facts)));
}

export function emptyDetails(t, { ready, error }) {
  if (error) {
    return v_flex().items_center().justify_center().size_full().gap(8)
      .child(div().text_size(13).text_color(t.muted).child("Docker is not reachable"))
      .child(div().text_size(11.5).text_color(t.dim).child(error));
  }
  return v_flex().items_center().justify_center().size_full().gap(8)
    .child(mark(glyph("docker"), 34))
    .child(div().text_size(13).text_color(t.muted).child(ready ? "Select a container" : "Reading containers…"))
    .child(div().text_size(11.5).text_color(t.dim).child(ready ? "Its resources, ports and logs show here." : "docker ps -a is running."));
}

export { statusWord };
