import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dotIcon } from "./icons.js";

export const SIZE = {
  row: 30,
  groupRow: 30,
  header: 48,
  toolbar: 40,
  chip: 20,
  icon: 14,
  pad: 14,
  radius: 7,
  listWidth: 320,
  minListWidth: 240,
  maxListWidth: 560,
};

// An icon button: a square target with a glyph in it, dim until the pointer is on it. It
// says what it does in a tooltip and in its accessibility name, because the glyph alone
// does not.
export function iconButton(t, { id, icon, tooltip, color = null, danger = false, disabled = false, onClick }) {
  const tint = disabled ? t.dim : danger ? t.blocked : color ?? t.muted;
  return div()
    .id(id)
    .size(SIZE.row)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(SIZE.radius - 1)
    .text_color(tint)
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(danger ? t.blocked : t.hover).text_color(danger ? t.solid_foreground : t.foreground)).on_click(onClick))
    .tooltip(tooltip)
    .child(svg(icon).size(SIZE.icon).flex_none());
}

export function button(t, { id, icon, label, primary = false, danger = false, disabled = false, spinning = false, tooltip, onClick }) {
  const bg = disabled ? t.raised : danger ? t.blocked : primary ? t.solid : t.raised;
  const fg = disabled ? t.dim : danger ? t.solid_foreground : primary ? t.solid_foreground : t.foreground;
  return h_flex()
    .id(id)
    .h(28)
    .px(10)
    .gap(6)
    .items_center()
    .flex_none()
    .rounded(SIZE.radius)
    .border_1()
    .border_color(disabled ? t.border : danger ? t.blocked : primary ? t.solid : t.border)
    .bg(bg)
    .text_color(fg)
    .text_size(12)
    .font_medium()
    // `onClick(event, cx)`: the handler's own context is what may notify and spawn, so it is
    // handed on rather than swallowed here.
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88).bg(danger ? t.blocked : primary ? t.solid : t.hover)).on_click(onClick))
    .when(Boolean(tooltip), (el) => el.tooltip(tooltip))
    .when(Boolean(icon), (el) => {
      const symbol = glyphIcon(icon, 13, spinning ? t.working : null);
      return el.child(spinning ? symbol.spin(850) : symbol);
    })
    .child(label);
}

export function chip(t, text, { color = null, bg = null, mono = false } = {}) {
  return div()
    .h(19)
    .px(6)
    .flex_none()
    .flex()
    .items_center()
    .rounded(5)
    .bg(bg ?? t.raised)
    .text_color(color ?? t.muted)
    .text_size(11)
    .when(mono, (el) => el.font_family("monospace"))
    .child(text);
}

export function section(t, title, children) {
  return v_flex()
    .gap(6)
    .child(div().text_size(10.5).font_semibold().text_color(t.dim).child(title.toUpperCase()))
    .children(children);
}

export function fact(t, label, value, { mono = false, color = null } = {}) {
  return h_flex()
    .gap(8)
    .items_center()
    .child(div().w(78).flex_none().text_size(11.5).text_color(t.dim).child(label))
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .text_size(12)
        .text_color(color ?? t.muted)
        .when(mono, (el) => el.font_family("monospace"))
        .child(value),
    );
}

// A thin bar for a resource: a track, and the filled part by percentage. `tone` is the
// theme color the fill uses, so a full bar reads as a warning without a second palette.
export function meter(t, percent, { tone = null, height = 4 } = {}) {
  const pct = Math.max(0, Math.min(100, percent ?? 0));
  return div()
    .h(height)
    .w_full()
    .rounded(height / 2)
    .bg(t.raised)
    .child(div().h(height).rounded(height / 2).bg(tone ?? t.accent).w(`${pct.toFixed(1)}%`));
}

export function mark(path, size = SIZE.icon + 2) {
  return image(path).w(size).h(size).flex_none();
}

// A glyph drawn in the text colour (an arrow, a chevron, a caret). Without a colour it
// inherits its parent's, which is what a glyph inside a hovered row wants: Herdr accepts a
// theme name or a #rrggbb[aa] literal and refuses anything else, an empty string included.
export function glyphIcon(path, size = 12, color = null) {
  const icon = svg(path).size(size).flex_none();
  return color ? icon.text_color(color) : icon;
}

export function containerStatusIcon(t, dot, size, startup) {
  return startup
    ? glyphIcon(dotIcon("starting"), size, t.working).spin(850)
    : mark(dotIcon(dot), size);
}

export { div, h_flex, v_flex };
