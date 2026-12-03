import { div } from "gpui-kit";
import { h_flex, v_flex, Popover, Input } from "gpui-base";
import { button } from "./ui.js";

export function colimaControl(t, { status, docker, busy, error, commandInput, cpuInput, memoryInput, confirmingStop, open = false, onOpenChange = () => {}, onSave, onStart, onStop }) {
  const label = busy || ({ running: "Running", stopped: "Stopped", missing: "Unavailable", unknown: "Unknown" }[status.state] ?? "Checking…");
  const color = status.state === "running" ? t.accent : status.state === "stopped" ? t.dim : t.blocked;
  const resources = status.cpu != null && status.memory != null ? ` · ${status.cpu} CPU · ${status.memory} GiB RAM` : "";
  const tooltip = `Colima default: ${label}${resources}\nDocker: ${docker}\nClick to configure`;
  const input = (state) => state
    ? Input.new(state).h(26).px(6).rounded(5).bg(t.background).text_size(12).text_color(t.foreground)
    : div().child("—");
  const field = (title, state, width) => v_flex().w(width).gap(4)
    .child(div().text_size(11).text_color(t.muted).child(title))
    .child(input(state));
  const trigger = h_flex().id("dm-colima").h(26).px(7).gap(6).items_center().rounded(5)
    .cursor_pointer().hover((el) => el.bg(t.hover)).tooltip(tooltip)
    .child(div().size(7).rounded(4).bg(color))
    .child(div().text_size(11.5).text_color(t.muted).child(`Colima · ${label}`));
  const content = v_flex().w(480).p(12).gap(9).rounded(7).border_1().border_color(t.border).bg(t.surface)
    .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Colima · default profile"))
    .child(div().text_size(11.5).text_color(t.muted).child(`${label}${resources} · Docker: ${docker}`))
    .child(div().text_size(11).text_color(t.dim).child("Start command (arguments only; no shell)"))
    .child(input(commandInput))
    .child(h_flex().gap(10).child(field("CPU", cpuInput, 100)).child(field("RAM · GiB", memoryInput, 100)))
    .child(div().text_size(11).text_color(t.dim).child("Changes apply on the next start. Stopping Colima stops its containers."))
    .when(Boolean(error), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(error)))
    .child(h_flex().gap(7)
      .child(button(t, { id: "dm-colima-save", label: "Save command", disabled: Boolean(busy), onClick: onSave }))
      .child(button(t, { id: "dm-colima-start", label: "Start", primary: true, disabled: Boolean(busy) || status.state !== "stopped", onClick: onStart }))
      .child(button(t, { id: "dm-colima-stop", label: confirmingStop ? "Confirm stop" : "Stop", danger: true, disabled: Boolean(busy) || status.state !== "running", onClick: onStop })));
  return Popover.new("dm-colima-popover").anchor("top_right").open(open).on_open_change(onOpenChange).trigger(trigger).content(content);
}
