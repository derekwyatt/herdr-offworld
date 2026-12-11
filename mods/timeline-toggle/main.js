// Timeline toggle: opens the Timeline (the over9k-prompts mod) as a pane to the right of the
// focused one, or closes it when the shown tab has one. Two parts:
//   opened as an overlay (`mod.open:timeline-toggle`: Alt+Shift+M, and the TIMELINE buttons of
//   the themed headers): it toggles, then closes itself;
//   placed in a layout (beside the shipped tab bar, as markdown-dock is): a tab-bar button.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, closeOverlay, focused, panes, props, run, theme } from "herdr";

const TIMELINE = "over9k-prompts";
const stop = (_e, cx) => cx.stop_propagation();

// The Timeline pane in the shown tab, if there is one.
const timelinePane = () => {
  const f = focused();
  return f?.tab ? panes().find((p) => p.tab === f.tab && p.mod === TIMELINE) ?? null : null;
};

const toggle = () => {
  const open = timelinePane();
  if (open) run("pane.close", { pane: open.pane });
  else run("pane.split", { direction: "right", mod: TIMELINE });
};

export default class TimelineToggle extends View {
  init() {
    const overlay = props()?.overlay;
    if (!overlay) return;
    if (!checking()) toggle();
    closeOverlay(overlay);
  }

  render() {
    if (props()?.overlay) return div();
    const t = theme(), on = Boolean(timelinePane());
    return h_flex().size_full().pr(6).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .child(h_flex().id("toggle-timeline").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => toggle())
        .child(div().font_semibold().child("⋮")).child("timeline"));
  }
}
