import { ScrollHandle, Scrollbar } from "gpui-base";
import { SIZE, div, h_flex, v_flex } from "./ui.js";

// The scroll area's default name. The bar beside it is matched to it by this name alone, and
// a bar that finds no such area is only reported in the log.
const SCROLL_ID = "log-scroll";

// flex_none keeps long lines from shrinking instead of overflowing.
function row(t, { rec, mono, size, timestamps, wrap }) {
  const color = rec.level === "error" ? t.blocked : rec.level === "warn" ? t.working : t.muted;
  return h_flex()
    .flex_none()
    .when(!wrap, (el) => el.min_w_full())
    .gap(8)
    .items_start()
    .font_family(mono)
    .text_size(size)
    .when(timestamps, (el) => el.child(div().flex_none().text_color(t.dim).child(rec.at ?? "")))
    .child(div().text_color(color)
      .when(wrap, (el) => el.flex_1().min_w(0).whitespace_normal())
      .when(!wrap, (el) => el.flex_none().whitespace_nowrap())
      .child(rec.text));
}

function toolbar(t, { count, follow, timestamps, wrap, onToggleTimestamps, onToggleWrap, onToggleFollow, onClear, onLogsTerminal, onCopyAll }) {
  const button = (id, label, tip, onClick, active = false) =>
    div()
      .id(id)
      .h(23)
      .flex_none()
      .px(8)
      .flex()
      .items_center()
      .rounded(6)
      .bg(active ? t.selected : t.raised)
      .border_1()
      .border_color(active ? t.accent : t.border)
      .cursor_pointer()
      .text_color(active ? t.foreground : t.muted)
      .hover((s) => s.bg(active ? t.selected : t.hover).text_color(t.foreground))
      .tooltip(tip)
      // A clear is followed by a read, so its own `cx` is passed on; Copy and Open need none.
      .on_click((_e, cx) => onClick(cx))
      .child(div().text_size(11).child(label));
  return h_flex()
    .h(SIZE.toolbar)
    .flex_none()
    .px(10)
    .gap(7)
    .items_center()
    .overflow_x_scroll()
    .border_b(1)
    .border_color(t.border)
    .child(div().text_size(10.5).font_semibold().text_color(t.dim).child("LOGS"))
    .child(div().text_size(11).text_color(t.dim).child(`${String(count)} lines`))
    .child(h_flex().flex_1())
    .child(button("log-timestamps", "Time", "Show Docker timestamps", onToggleTimestamps, timestamps))
    .child(button("log-wrap", "Wrap", "Wrap long lines", onToggleWrap, wrap))
    .child(
      button(
        "log-follow",
        follow ? "● Following" : "○ Paused",
        follow ? "New lines arrive every second and the view stays at the end" : "Press to follow the newest lines again",
        onToggleFollow,
        follow,
      ),
    )
    .child(button("log-copy", "Copy", "Copy every line shown", onCopyAll))
    .child(button("log-clear", "Clear", "Clear the lines shown here; the container keeps writing", onClear))
    .child(button("log-terminal", "In terminal", "docker logs -f in a new tab", onLogsTerminal));
}

// The area the lines scroll in. It is given a box of its own and its bar is laid over that
// box rather than wrapped around the lines: `overflow_y_scrollbar()` puts its bar on a
// wrapper, and the area inside a wrapper that only has a maximum height grows with its text
// and has nothing to scroll. `scroll_to_item` is the handle's way to the end, since a plain
// area has no `scroll_to_bottom` — only a virtual list does.
//
// The wheel is heard on the box around the area, never on the area itself: the target under
// the pointer is the area, so it scrolls first, and the gesture then reaches this box, which
// only notes it. A handler on the scrolling element is what the API calls the wrong tool for a
// region that scrolls.
function scrollArea(t, { id, scroll, records, mono, size, timestamps, wrap, onScrollWheel }) {
  return div().relative().flex_1().min_h(0)
    .on_scroll_wheel((e, cx) => onScrollWheel(e, cx))
    .child(
      v_flex()
        .id(id)
        .absolute()
        .inset_0()
        .p(SIZE.pad)
        .gap(1)
        .when(wrap, (el) => el.overflow_y_scroll())
        // Without stretching rows to the viewport, their intrinsic text width becomes the
        // scroll area's content width. Otherwise only a grandchild overflows and no horizontal
        // scroll range is registered.
        .when(!wrap, (el) => el.items_start().overflow_scroll())
        .when(Boolean(scroll), (el) => el.track_scroll(scroll))
        .children(records.map((rec) => row(t, { rec, mono, size, timestamps, wrap }))),
    )
    .child(Scrollbar.vertical(id).absolute().inset_0())
    .when(!wrap, (el) => el.child(Scrollbar.horizontal(id).mode("always").absolute().inset_0()));
}

export function logsView(t, { id = SCROLL_ID, scroll, records, follow, ready, error, mono, size, timestamps = true, wrap = true, onToggleTimestamps = () => {}, onToggleWrap = () => {}, onToggleFollow, onClear, onLogsTerminal, onCopyAll, onScrollWheel = () => {} }) {
  const head = toolbar(t, {
    count: records.length,
    follow,
    timestamps,
    wrap,
    onToggleTimestamps,
    onToggleWrap,
    onToggleFollow,
    onClear,
    onLogsTerminal,
    onCopyAll,
  });

  if (error) {
    return v_flex().flex_1().min_h(0)
      .child(head)
      .child(div().p(SIZE.pad).text_size(11.5).text_color(t.blocked).child(error));
  }
  if (!ready) {
    return v_flex().flex_1().min_h(0)
      .child(head)
      .child(
        v_flex().p(SIZE.pad).gap(5).children(
          [0, 1, 2, 3, 4].map((i) => div().w(`${String(40 + ((i * 11) % 50))}%`).h(7).rounded(3).bg(t.raised)),
        ),
      );
  }
  if (!records.length) {
    return v_flex().flex_1().min_h(0)
      .child(head)
      .child(
        v_flex().p(SIZE.pad).gap(4)
          .child(div().text_size(12).text_color(t.muted).child("No output yet."))
          .child(div().text_size(11).text_color(t.dim).child("Lines appear here as the container writes them.")),
      );
  }
  return v_flex().flex_1().min_h(0)
    .child(head)
    .child(scrollArea(t, { id, scroll, records, mono, size, timestamps, wrap, onScrollWheel }));
}

export const newLogScroll = () => ScrollHandle.new();
