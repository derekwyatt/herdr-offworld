// Offworld alert for the `Offworld` layout: the Nostromo's emergency destruct panel, floating
// over the work area only while an agent is blocked.
//   ▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯   (hazard tape)
//   ▲  E M E R G E N C Y                             T-MINUS 09:41
//   HERDR / CLAUDE CODE                               [ OVERRIDE ]
//   SUBJECT AWAITING INPUT · FAILSAFE CUT-OFF ACTIVE
//   ▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯▮▯
// Black glass in a red frame; the whole panel throbs red like the ship's strobes, and
// EMERGENCY flashes. The countdown starts at 10:00 when the agent stops (it only counts the
// wait: nothing is destroyed). OVERRIDE focuses that agent's pane.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, run, window } from "herdr";

const C = { void: "#080a09", glass: "#080302", red: "#dc3a2d", redDim: "#6a0e07", redBg: "#300604", pale: "#ffd9d4",
  hazard: "#c7a424", amber: "#dba02c", lead: "#de6c2e" };
const HEAD = "Michroma";
const CRT = "VT323";
const MONO = "Share Tech Mono";
const NBSP = " ";
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.round(rnd(a, b));
const two = (n) => String(n).padStart(2, "0");
const spread = (s) => [...String(s)].map((ch) => (ch === " " ? NBSP + NBSP : ch)).join(NBSP);
// T-MINUS 10:00 from when this agent stopped, down to 00:00, then OVERRIDE EXPIRED.
const countdown = (since) => {
  const left = 600 - Math.floor((Date.now() - since) / 1000);
  return left > 0 ? `T-MINUS ${two(Math.floor(left / 60))}:${two(left % 60)}` : "STILL WAITING";
};
// A new random rhythm each time the alert appears; kept while it shows.
const newLook = () => ({
  throb: { from: 0, to: rnd(0.18, 0.28), period: rint(700, 1000), easing: "ease-in-out" },
  title: { from: 0.15, to: 1, period: rint(380, 520) },
});
const tape = () => div().w_full().h(4).flex_none().bg(C.red);

export default class OffworldAlert extends View {
  init(_props, cx) {
    // When each blocked agent stopped (first seen blocked here). The clock ticks once a second,
    // only while something is blocked and the window is shown.
    this.since = new Map();
    cx.timer.every(1000, (cx) => { if (this.since.size && window()?.visible !== false) cx.notify(); });
  }

  render() {
    const blocked = agents().filter((a) => a.status === "blocked");
    const now = Date.now();
    for (const a of blocked) if (!this.since.has(a.address)) this.since.set(a.address, now);
    for (const k of [...this.since.keys()]) if (!blocked.some((a) => a.address === k)) this.since.delete(k);
    if (!blocked.length) { this.look = null; return div(); }
    this.look ??= newLook();
    const look = this.look;
    const a = blocked[0];
    const n = blocked.length;
    const who = [a.space_name, a.pane_name ?? a.program?.name].filter(Boolean).join(" / ").toUpperCase();
    return div().relative().w(640).overflow_hidden().rounded(2).bg(C.glass).border(2).border_color(C.red)
      // The strobe: a red wash over the whole panel, behind the text.
      .child(div().absolute().top(0).left(0).size_full().bg(C.red).loop("opacity", look.throb))
      .child(v_flex().relative()
        .child(tape())
        .child(v_flex().px(18).pt(12).pb(12).gap(8)
          .child(h_flex().items_center().gap(12)
            .child(div().font_family(CRT).text_size(30).line_height(1).text_color(C.red).child("▲"))
            .child(div().flex_1().font_family(HEAD).text_size(18).text_color(C.red).loop("opacity", look.title).child(spread("WATCH REQUEST")))
            .child(div().font_family(CRT).text_size(28).line_height(1).text_color(C.amber).child(countdown(this.since.get(a.address) ?? now))))
          .child(div().h(0).border_t(1).border_color(C.redDim))
          .child(h_flex().gap(14).items_center()
            .child(div().flex_1().min_w(0).truncate().font_family(CRT).text_size(30).line_height(1).text_color(C.pale).child(who))
            .child(div().id("alert-open").h(30).px(16).flex_none().flex().items_center().rounded(2).border(1).border_b(3)
              .border_color(C.red).bg(C.redBg)
              .font_family(HEAD).text_size(10).text_color(C.red).cursor_pointer()
              .hover((s) => s.bg(C.red).text_color(C.void))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => run("pane.focus", { pane: a.pane }))
              .child("ANSWER")))
          .child(div().font_family(MONO).text_size(11).text_color(C.lead)
            .child(n > 1 ? `${n} REPLICANTS AWAITING ORDERS · ANSWER GOES TO THE FIRST` : "REPLICANT AWAITING ORDERS · WORK HELD UNTIL ANSWERED")))
        .child(tape()));
  }
}
