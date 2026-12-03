import { svg } from "gpui-kit";
import { SIZE, div, h_flex, glyphIcon } from "./ui.js";
import { glyph } from "./icons.js";

export function header(t, { counts, query, field, focused, actionError, updatedAt, onRefresh, onClose, onAddCompose, sidebarHidden = false, onToggleSidebar }) {
  return h_flex()
    .id("dm-header")
    .h(SIZE.header)
    .px(12)
    .gap(9)
    .items_center()
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .child(svg(`mods/herdr-docker-overlay/icons/docker.svg`).size(21).flex_none())
    .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Docker"))
    .child(
      div().id("dm-toggle-sidebar").size(SIZE.row).flex_none().flex().items_center().justify_center()
        .rounded(SIZE.radius - 1).cursor_pointer().text_color(t.muted)
        .hover((x) => x.bg(t.hover).text_color(t.foreground))
        .tooltip(sidebarHidden ? "Show container list" : "Hide container list")
        .on_click(onToggleSidebar ?? (() => {}))
        .child(svg(glyph(sidebarHidden ? "chevron-right" : "chevron-left")).size(SIZE.icon).flex_none()),
    )
    .child(div().text_size(11.5).text_color(t.dim).child(counts))
    .child(h_flex().flex_1())
    .when(Boolean(actionError), (el) =>
      el.child(
        div()
          .id("dm-act-error")
          .max_w(360)
          .truncate()
          .text_size(11.5)
          .text_color(t.blocked)
          .tooltip(actionError)
          .child(actionError),
      ),
    )
    .child(searchField(t, { query, field, focused }))
    .child(div().id("dm-add-compose").px(7).h(26).flex().items_center().rounded(5).cursor_pointer()
      .hover((x) => x.bg(t.hover)).tooltip("Add a Compose file").text_size(12).text_color(t.muted)
      .on_click(onAddCompose ?? (() => {})).child("+ Compose"))
    .child(
      div()
        .id("dm-refresh")
        .size(SIZE.row)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(SIZE.radius - 1)
        .cursor_pointer()
        .text_color(t.muted)
        .hover((x) => x.bg(t.hover).text_color(t.foreground))
        .tooltip(updatedAt ? `Read again now${updatedAt}` : "Read the containers now")
        .on_click(onRefresh)
        .child(svg(glyph("refresh")).size(SIZE.icon).flex_none()),
    )
    .child(
      div()
        .id("dm-close")
        .size(SIZE.row)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(SIZE.radius - 1)
        .cursor_pointer()
        .text_color(t.dim)
        .hover((x) => x.bg(t.blocked).text_color(t.solid_foreground))
        .tooltip("Close")
        .child(glyphIcon(glyph("close"), 13, t.dim))
        .on_click(onClose),
    );
}

function searchField(t, { query, field, focused }) {
  return h_flex()
    .id("dm-search-box")
    .w(250)
    .h(26)
    .px(7)
    .gap(6)
    .items_center()
    .rounded(7)
    .bg(t.background)
    .border_1()
    .border_color(focused ? t.accent : t.input)
    .child(svg(glyph("search")).size(12).flex_none().text_color(t.dim))
    .child(div().flex_1().min_w(0).child(field ?? placeholder(t, query)))
    .when(Boolean(query), (el) => el.child(glyphIcon(glyph("close"), 11, t.dim)));
}

function placeholder(t, query) {
  return div().truncate().text_size(12).text_color(query ? t.foreground : t.dim).child(query || "Filter…");
}
