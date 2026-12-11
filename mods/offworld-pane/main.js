// Offworld pane header for the `Offworld` layout: the Esper photo analyser's readout, the
// machine Deckard talks to ("Enhance 224 to 176. Track 45 right. Pull back.").
//   ⌖ CLAUDE CODE  ~/dev/herdr   ESPER 0224·0176  ┊┊┊┊┊┊┊  ▮ RESPONDING  [TRACK 45 →][TRACK ↓][FULL][ENHANCE][✕]
// The grid reading is the pane's own, from its id. Focused: pale name, green crosshair and a
// green underline; the reading in Esper blue. Blocked: red, strobing. Click: focus the pane.
// Props from the app: { pane, terminal }.

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, home, shared } from "herdr";

const C = { void: "#080a09", glassOn: "#1c1a12", bezel: "#1a1914", bezelHi: "#2e2c24", grid: "#211f19", gridHi: "#3a372d",
  phosDim: "#8d8670", phos: "#45d67a", pale: "#cbc4ab", amber: "#dba02c", red: "#dc3a2d", neonBlue: "#44b1d8", blueDim: "#185f7a" };
const CRT = "VT323";
const MONO = "Share Tech Mono";
const WORD = { working: "ON TASK", blocked: "▲ AWAITING ORDERS", done: "TASK COMPLETE", idle: "STANDING BY" };
const STROBE = { from: 0.25, to: 1, period: 520 };
const SEEK = ["▮▯▯", "▯▮▯", "▯▯▮", "▯▮▯"];
const four = (n) => String(n).padStart(4, "0");

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}
function grid(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h >>>= 0;
  return `STATION ${four(h % 512)}·${four((h >>> 9) % 512)}`;
}
// The Esper's dotted measure line, filling what's left.
const dots = (color) => h_flex().flex_1().min_w(10).h(7).items_center().justify_between().overflow_hidden()
  .children(Array.from({ length: 70 }, (_, i) => div().w(i % 8 === 0 ? 2 : 1).h(i % 8 === 0 ? 7 : 1).flex_none().bg(color)));

export default class OffworldPane extends View {
  init() { this.width = 0; }

  render() {
    const p = panes().find((x) => x.pane === props()?.pane);
    if (!p) return div();
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const st = p.status;
    const pane = p.pane;
    const lit = p.focused;
    const roomy = this.width === 0 || this.width > 640;
    // The buttons stay until the pane is very thin; the name and folder truncate first (2026-12-09).
    const keysFit = this.width === 0 || this.width > 380;
    const full = Boolean((shared("fullscreen.state") ?? {})[shared("layout")]);
    const toggleFull = () => { run("pane.focus", { pane }); run("fullscreen.toggle"); };
    const tone = st === "blocked" ? C.red : st === "done" ? C.amber : lit ? C.phos : C.phosDim;
    const key = (id, label, command, args) => div().id(id).h(19).px(6).flex_none().flex().items_center().rounded(2)
      .border(1).border_b(2).border_color(C.bezelHi).bg(C.bezel)
      .font_family(MONO).text_color(lit ? C.phosDim : C.gridHi).text_size(10.5).cursor_pointer()
      .hover((s) => s.border_color(C.phos).text_color(C.pale))
      .on_click((_e, cx) => { cx.stop_propagation(); if (typeof command === "function") command(); else run(command, args); })
      .child(label);
    return h_flex().id(`pane-head-${pane}`).size_full().px(8).gap(10).items_center().bg(C.void)
      .border_b(1).border_color(st === "blocked" ? C.red : lit ? C.phos : C.grid)
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } })
      .on_click(() => run("pane.focus", { pane }))
      .child(h_flex().flex_shrink(1).min_w(0).gap(7).items_center()
        .child(div().font_family(CRT).text_size(20).line_height(1).text_color(lit ? C.phos : C.gridHi).child("⌖"))
        .child(div().min_w(0).max_w(240).truncate().font_family(CRT).text_size(20).line_height(1)
          .text_color(st === "blocked" ? C.red : lit ? C.pale : C.phosDim).child(name.toUpperCase())))
      .child(div().flex_shrink(1).min_w(0).max_w(360).truncate().font_family(MONO).text_size(11)
        .text_color(lit ? C.phosDim : C.gridHi).child(folder(p.cwd)))
      .when(roomy, (el) => el.child(div().flex_none().font_family(MONO).text_size(10.5).text_color(lit ? C.neonBlue : C.blueDim).child(grid(pane))))
      .child(dots(lit ? C.gridHi : C.grid))
      .when(Boolean(WORD[st]), (el) => el.child(h_flex().flex_none().gap(6).items_center().font_family(MONO).text_size(10.5)
        .text_color(tone)
        .when(st === "blocked", (e) => e.loop("opacity", STROBE))
        .when(st === "working", (e) => e.child(div().frames(SEEK, 180)))
        .child(WORD[st])))
      .when(keysFit, (el) => el
        .child(key(`ph-s-${pane}`, "TRACK 45 →", "pane.split", { pane, direction: "right" }))
        .child(key(`ph-d-${pane}`, "TRACK ↓", "pane.split", { pane, direction: "down" }))
        .child(key(`ph-f-${pane}`, full ? "EXIT FULL" : "FULL", toggleFull))
        .child(key(`ph-z-${pane}`, p.zoomed ? "PULL BACK" : "ENHANCE", "pane.zoom", { pane }))
        .child(key(`ph-x-${pane}`, "✕", "pane.close", { pane })));
  }
}
