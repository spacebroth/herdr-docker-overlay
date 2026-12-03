import { SIZE, div, h_flex, v_flex, mark, glyphIcon, chip, containerStatusIcon } from "./ui.js";
import { imageIcon, COMPOSE_ICON, glyph } from "./icons.js";
import { uptime, bareName } from "./format.js";
import { isUp, canStart, canStop, startupLabel, STARTING_LABEL } from "../../core/domain/containers.js";

function rowActions(t, c, onAction) {
  const out = [];
  if (canStop(c)) out.push({ id: "stop", icon: glyph("stop"), tip: "Stop", act: "stop" });
  else if (canStart(c)) out.push({ id: "start", icon: glyph("play"), tip: "Start", act: "start" });
  out.push({ id: "restart", icon: glyph("restart"), tip: "Restart", act: "restart" });
  return h_flex().gap(1).flex_none().children(
    out.map((b) =>
      div()
        .id(`row-${b.id}-${c.id}`)
        .size(22)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(5)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(b.tip)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onAction(b.act, c, cx);
        })
        .child(glyphIcon(b.icon, 12)),
    ),
  );
}

function containerRow(t, { c, selected, hovered, busy, composeStarting, onSelect, onAction }) {
  const up = isUp(c);
  const startup = startupLabel(c, composeStarting);
  return h_flex()
    .id(`container-${c.id}`)
    .h(SIZE.row)
    .pl(10)
    .pr(5)
    .gap(7)
    .items_center()
    .rounded(SIZE.radius - 1)
    .bg(selected ? t.selected : hovered ? t.hover : t.chrome)
    .border_1()
    // A theme colour or a #rrggbb[aa] literal is all Herdr accepts; "transparent" is neither,
    // so a row without a selection gets a fully transparent border by its alpha instead.
    .border_color(selected ? t.accent : "#00000000")
    .cursor_pointer()
    .on_click((_e, cx) => onSelect(c, cx))
    .hover((s) => s.bg(selected ? t.selected : t.hover))
    .child(div().w(16).h(14).flex_none().flex().items_center().justify_center()
      .child(containerStatusIcon(t, c.dot, 12, startup)))
    .child(mark(imageIcon(c.image), SIZE.icon))
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(up ? t.foreground : t.muted).child(bareName(c.name)))
    .when(Boolean(busy), (el) => el.child(chip(t, busy, { color: t.accent })))
    .when(!busy, (el) => el.child(div().flex_none().text_size(10.5)
      .text_color(startup ? t.working : c.dot === "error" ? t.blocked : t.dim)
      .child(startup ?? uptime(c.status, c.runningFor))))
    .when(!busy && (hovered || selected), (el) => el.child(rowActions(t, c, onAction)));
}

function groupRow(t, { group, collapsed, onToggle, onProjectAction, busy, confirming }) {
  return h_flex()
    .id(`group-${group.name}`)
    .h(SIZE.groupRow)
    .pl(3)
    .pr(6)
    .gap(6)
    .items_center()
    .rounded(SIZE.radius - 1)
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onToggle(group.name, cx))
    .tooltip(group.workdir ? `${group.standalone ? "Not from Compose" : group.name} — ${group.workdir}` : group.standalone ? "Not from Compose" : group.name)
    .child(glyphIcon(collapsed ? glyph("chevron-right") : glyph("chevron-down"), 11, t.dim))
    .child(mark(group.standalone ? glyph("docker") : COMPOSE_ICON, SIZE.icon))
    .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_semibold().text_color(t.muted).child(group.standalone ? "Standalone" : group.name))
    .child(div().text_size(10.5).text_color(group.up ? t.done : t.dim).child(String(group.up)))
    .child(div().text_size(10.5).text_color(t.dim).child(`/${String(group.total)}`))
    .when(!group.standalone && Boolean(busy), (el) => el.child(div().text_size(10).text_color(t.accent).child(busy)))
    .when(!group.standalone && !busy, (el) => el.children(
      (confirming ? [{ kind: "confirm-down", label: "Confirm", tip: `Remove containers and networks for ${group.name}` }, { kind: "cancel-down", label: "Cancel", tip: "Cancel" }]
        : [{ kind: "up", label: "Up", tip: "docker compose up -d" }, { kind: "down", label: "Down", tip: "docker compose down" }, ...(!group.total && group.project ? [{ kind: "forget", label: "×", tip: "Forget this saved project" }] : [])])
        .map((a) => div().id(`project-${a.kind}-${group.name}`).px(4).h(22).flex().items_center().rounded(4)
          .text_size(10.5).text_color(a.kind.includes("down") ? t.blocked : t.muted).cursor_pointer()
          .hover((s) => s.bg(t.raised)).tooltip(a.tip)
          .on_click((e, cx) => { cx.stop_propagation(); onProjectAction?.(a.kind, group, cx); }).child(a.label)),
    ));
}

export function containerList(t, state) {
  const { groups, rows, collapsed, selectedId, hoverId, busy = {}, projectBusy = {}, confirmDown, ready, error, onSelect, onToggleGroup, onAction, onHoverRow, onProjectAction } = state;
  if (error) {
    return v_flex().p(SIZE.pad).gap(8)
      .child(div().text_size(12.5).text_color(t.blocked).child(error))
      .child(div().text_size(11.5).text_color(t.dim).child("The list retries by itself; Refresh tries again now."));
  }
  if (!ready) {
    return v_flex().p(SIZE.pad).gap(7).children(
      [0, 1, 2, 3, 4, 5].map((i) =>
        h_flex().h(SIZE.row).gap(8).items_center()
          .child(div().w(10).h(10).rounded(5).bg(t.raised))
          .child(div().w(`${String(44 + ((i * 13) % 45))}%`).h(8).rounded(4).bg(t.raised)),
      ),
    );
  }
  if (!groups.length) {
    return v_flex().p(SIZE.pad).gap(6)
      .child(div().text_size(12.5).text_color(t.muted).child("No containers."))
      .child(div().text_size(11.5).text_color(t.dim).child("Nothing is running or stopped on this machine's Docker yet."));
  }
  return v_flex().gap(2).children(
    rows.map((r) => {
      if (r.kind === "group") {
        return groupRow(t, { group: r.group, collapsed: collapsed.has(r.group.name), onToggle: onToggleGroup, onProjectAction, busy: projectBusy[r.group.name], confirming: confirmDown === r.group.name });
      }
      const c = r.container;
      return div()
        .id(`hoverwrap-${c.id}`)
        .on_hover((hovered, cx) => onHoverRow(hovered ? c.id : null, cx))
        .child(
          containerRow(t, {
            c,
            selected: c.id === selectedId,
            hovered: c.id === hoverId,
            busy: busy[c.id] ?? null,
            composeStarting: projectBusy[c.project] === STARTING_LABEL,
            onSelect,
            onAction,
          }),
        );
    }),
  );
}
