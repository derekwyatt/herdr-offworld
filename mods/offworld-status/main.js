// Offworld status bar for the `Offworld` layout: the Nostromo's environment readouts along the
// foot of the console, big VT323 numerals on green phosphor.
//   ENVIRON CTR ⁘⁘⁘⁘ │ SECTORS 05  SUBJECTS 02  RESPONDING 01  ALERT 00  MACHINES 01 │ CREW STATUS NOMINAL …  [⌘⇧P]  LOS ANGELES 14:22
//                                                                                                                         28 NOV 2122
// The scope trace runs natively. ALERT turns red and strobes above zero, and the message line
// becomes a WATCH REQUEST (a replicant awaiting orders). Otherwise the line cycles through her routine reports.
// The year shows as 2122, the Nostromo's.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, agents, machines, run, window, keys, shared, layoutOptions } from "herdr";
// Local: the palette is palette-nav (Herdr's palette with ctrl+n / ctrl+p), as ctrl+shift+p opens it.
// A press while it's open dismisses it (its heartbeat is fresh): don't open it again.
const openPalette = () => {
  // The layout's "palette" option: Herdr's own palette unless palette-nav is chosen.
  if (layoutOptions().palette !== "palette-nav") { run("app.palette"); return; }
  const alive = shared("palette-nav.alive");
  if (alive && Date.now() - alive.at < 700) run("overlay.close", { id: alive.overlay });
  else run("mod.open", { name: "palette-nav" });
};


const C = { void: "#080a09", bezel: "#1a1914", bezelHi: "#2e2c24", grid: "#211f19", gridHi: "#3a372d",
  phosDim: "#8d8670", phos: "#45d67a", pale: "#cbc4ab", amber: "#dba02c", lead: "#de6c2e", red: "#dc3a2d", label: "#8d8670" };
const HEAD = "Michroma";
const CRT = "VT323";
const MONO = "Share Tech Mono";
const STROBE = { from: 0.25, to: 1, period: 520 };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const rint = (a, b) => Math.round(a + Math.random() * (b - a));
const two = (n) => String(n).padStart(2, "0");
const clock = () => { const d = new Date(); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const today = () => { const d = new Date(); return `${two(d.getDate())} ${MONTHS[d.getMonth()]} 2122`; };

// The scope: 26 dots, each wandering up and down at its own pace (drawn once per load).
const SCOPE = Array.from({ length: 26 }, () => ({ from: rint(2, 10), to: rint(14, 24), period: rint(300, 1100), easing: "ease-in-out" }));
// Mother's routine reports, one every four seconds.
const REPORTS = ["HYPERSLEEP VAULT ... ALL PODS STABLE", "HUMAN CARGO ........ SLEEPING", "REPLICANT WATCH .... ON DUTY",
  "ENVIRON CTR PURGE .. COMPLETE", "COURSE CORRECTION .. NONE", "WAKE ORDER ......... NOT ISSUED",
  "OFF-WORLD COLONY ... 4.2 LY", "BUILDING BETTER WORLDS"];
const REPORT_FRAMES = REPORTS.flatMap((r) => Array.from({ length: 40 }, () => r));

export default class OffworldStatus extends View {
  init(_props, cx) {
    this.time = clock();
    this.date = today();
    cx.timer.every(10000, (cx) => {
      if (window()?.visible === false) return;
      const now = clock();
      if (now !== this.time) { this.time = now; this.date = today(); cx.notify(); }
    });
  }

  hint() {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    return parts ? parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("") : "COMMANDS";
  }

  scope() {
    return h_flex().flex_none().gap(10).items_center()
      .child(v_flex()
        .child(div().font_family(HEAD).text_size(8.5).text_color(C.amber).child("ENVIRON"))
        .child(div().font_family(HEAD).text_size(8.5).text_color(C.phosDim).child("CTR")))
      .child(div().relative().w(104).h(30).flex_none().border(1).border_color(C.gridHi).bg(C.void).overflow_hidden()
        .child(div().absolute().left(0).top(14).w_full().h(0).border_t(1).border_color(C.grid))
        .child(div().absolute().left(52).top(0).w(0).h_full().border_l(1).border_color(C.grid))
        .children(SCOPE.map((spec, k) => div().absolute().left(2 + k * 4).w(3).h(2).bg(k % 9 === 4 ? C.amber : C.phos).loop("top", spec))));
  }

  readout(label, n, color, strobe = false) {
    return v_flex().flex_none()
      .when(strobe, (el) => el.loop("opacity", STROBE))
      .child(div().font_family(HEAD).text_size(8.5).text_color(color === C.red ? C.red : C.label).child(label))
      .child(div().font_family(CRT).text_size(30).line_height(1).text_color(color).child(two(Math.min(n, 99))));
  }

  render() {
    const list = agents();
    const blocked = list.filter((a) => a.status === "blocked").length;
    const active = list.filter((a) => a.status === "working").length;
    const machineCount = (machines() ?? []).filter((m) => !m.temporary).length || 1;
    const sep = () => div().w(1).h(34).flex_none().bg(C.bezelHi);
    return h_flex().size_full().gap(18).items_center().whitespace_nowrap()
      .child(this.scope())
      .child(sep())
      .child(this.readout("PODS", spaces().length, C.pale))
      .child(this.readout("REPLICANTS", list.length, C.pale))
      .child(this.readout("ON TASK", active, active ? C.phos : C.phosDim))
      .child(this.readout("ALERT", blocked, blocked ? C.red : C.phosDim, blocked > 0))
      .child(this.readout("DECKS", machineCount, C.phosDim))
      .child(sep())
      .child(h_flex().flex_1().min_w(0).overflow_hidden().items_center().gap(8).font_family(CRT).text_size(20).line_height(1)
        .when(blocked > 0, (el) => el
          .child(div().text_color(C.red).loop("opacity", STROBE).child("WATCH REQUEST"))
          .child(div().truncate().text_color(C.lead).child("· A REPLICANT AWAITS ORDERS · WAKE AUTHORITY REQUIRED")))
        .when(blocked === 0, (el) => el
          .child(div().text_color(C.phosDim).child("MU/TH/UR ▸"))
          .child(div().truncate().text_color(C.phos).frames(REPORT_FRAMES, 100))))
      .child(div().id("palette").h(22).px(8).flex_none().flex().items_center().rounded(2).border(1).border_b(3)
        .border_color(C.bezelHi).bg(C.bezel)
        .font_family(MONO).text_size(10.5).text_color(C.phosDim).cursor_pointer().hover((s) => s.border_color(C.phos).text_color(C.pale))
        .on_click(() => openPalette()).child(this.hint()))
      .child(v_flex().flex_none().items_end()
        .child(h_flex().gap(8).items_end()
          .child(div().pb(3).font_family(HEAD).text_size(8.5).text_color(C.label).child("SHIP TIME"))
          .child(div().font_family(CRT).text_size(30).line_height(1).text_color(C.pale).child(this.time)))
        .child(div().font_family(MONO).text_size(10.5).text_color(C.phosDim).child(this.date)));
  }
}
