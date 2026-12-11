// Offworld wake-up: a full-window dialog the header opens once per app run. Four stages, 8.4 s:
//   1 CRT ON      0.0–1.2 s  black; a bright line opens across the middle, the tube warming
//   2 IDENT       1.2–3.0 s  Alien's boot card: white line art on red, the ship's name and number
//   3 MU/TH/UR    3.0–6.0 s  Mother wakes: lines type in green, each new letter orange first
//   4 V-K         6.0–8.4 s  the Voight-Kampff eye fills the screen, pupil dilating, the
//                            replicant eye-shine glowing; MORE HUMAN THAN HUMAN
// Then it closes itself. A click or Esc skips it. Replay it:
// `herdr-app do mod.open --name offworld-boot`. The stage changes are one-shot timers; the
// tube, the scanlines' roll and the pupil are native animations; Mother's typing ticks a timer
// for its three seconds.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, spaces, agents, machines, updates } from "herdr";

const C = { void: "#080a09", glass: "#100f0c", grid: "#211f19", gridHi: "#3a372d", phosDim: "#8d8670", phos: "#45d67a",
  pale: "#cbc4ab", lead: "#de6c2e", amber: "#dba02c", red: "#dc3a2d", card: "#a3180c", white: "#fff4ee", neon: "#d5438f", neonBlue: "#44b1d8" };
const HEAD = "Michroma";
const CRT = "VT323";
const MONO = "Share Tech Mono";
const NBSP = " ";
const STAGES = [1200, 3000, 6000, 8400];
const TYPE_MS = 28;
const two = (n) => String(n).padStart(2, "0");
const spread = (s) => [...String(s)].map((ch) => (ch === " " ? NBSP + NBSP : ch)).join(NBSP);

// Mother's typing is driven by a timer while that stage shows: .frames lists run on the app's
// shared clock, not from when they appear, so they can't type lines in order.
const CHARS_PER_TICK = 3;

export default class OffworldBoot extends View {
  init(_props, cx) {
    this.stage = 0;
    STAGES.forEach((ms, i) => cx.timer.after(ms, (cx) => {
      if (i === STAGES.length - 1) return this.close();
      this.stage = i + 1;
      cx.notify();
    }));
    this.typed = 0;
    cx.timer.every(TYPE_MS, (cx) => { if (this.stage === 2 && !this.closed) { this.typed += CHARS_PER_TICK; cx.notify(); } });
    this.handle = cx.focus_handle();
    cx.timer.after(30, () => this.handle.focus());
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    closeOverlay(props().overlay);
  }

  // Scanlines over everything, with a brighter band rolling down (a CRT's refresh).
  scanlines() {
    return div().absolute().top(0).left(0).size_full().overflow_hidden()
      .child(v_flex().absolute().top(0).left(0).w_full()
        .children(Array.from({ length: 480 }, () => div().h(3).w_full().flex_none().border_t(1).border_color("#00000066"))))
      .child(div().absolute().left(0).w_full().h(120).bg("#45d67a08").loop("top", { from: -120, to: 1400, period: 3800, easing: "linear" }));
  }

  tube() {
    return v_flex().size_full().items_center().justify_center()
      .child(div().h(2).bg(C.pale).loop("width", { from: 0, to: 2400, period: 1300, easing: "ease-out" }))
      .child(div().mt(-1).h(8).bg("#cbc4ab22").loop("width", { from: 0, to: 2000, period: 1300, easing: "ease-out" }));
  }

  // White line art on red: the ship's ident, as the Nostromo boots.
  ident() {
    const line = (w) => div().w(w).h(0).border_t(2).border_color(C.white);
    return v_flex().size_full().items_center().justify_center().bg(C.card).gap(34)
      .child(div().w(860).h(250).border(3).border_color(C.white).relative()
        .child(div().absolute().left(-3).top(100).w(64).h(50).border(3).border_color(C.white))
        .child(div().absolute().right(-3).top(100).w(64).h(50).border(3).border_color(C.white))
        .child(v_flex().size_full().items_center().justify_center().gap(10)
          .child(div().font_family(HEAD).text_size(72).text_color(C.white).child("HERDR"))
          .child(line(640))
          .child(div().font_family(MONO).text_size(26).text_color(C.white).child(spread("OFFWORLD  180924609")))))
      .child(div().font_family(HEAD).text_size(18).text_color(C.white).child(spread("COLONY SLEEPER TRANSPORT · REG 180246")))
      .child(div().font_family(MONO).text_size(20).text_color(C.white).child(`HERDR ${updates()?.app?.version ?? ""} · CORE ${updates()?.core?.version ?? "ONLINE"}`.trim()));
  }

  terminal() {
    const sp = spaces().length, ag = agents().length;
    const remote = (machines() ?? []).filter((m) => !m.temporary).length;
    const lines = [
      "MU/TH/UR 6000 · INTERFACE 2037",
      "",
      `HYPERSLEEP PODS SEALED ........ ${two(sp)}`,
      `REPLICANT CREW AWAKE .......... ${two(ag)}`,
      `DECKS ON LINE ................. ${two(Math.max(remote, 1))}`,
      "HUMAN CARGO ................... SLEEPING",
      "WAKE ORDER .................... NOT ISSUED",
      "",
      "READY FOR INQUIRY",
    ];
    // Each line starts where the one before ended (plus a pause); the newest letter is orange.
    let start = 0;
    const rows = lines.map((text) => {
      const shown = Math.max(0, Math.min(text.length, this.typed - start));
      const typing = shown > 0 && shown < text.length;
      start += text.length + 6;
      return h_flex().h(48).w_full().font_family(CRT).text_size(46).line_height(1).whitespace_nowrap()
        .child(div().text_color(C.phos).child(text.slice(0, typing ? shown - 1 : shown) || NBSP))
        .when(typing, (el) => el.child(div().ml(-1).text_color(C.lead).child(text[shown - 1])));
    });
    return v_flex().size_full().px(140).pt(130).gap(6)
      .children(rows)
      .child(div().font_family(CRT).text_size(46).text_color(C.phos).loop("opacity", { from: 0, to: 1, period: 600 }).child("█"));
  }

  eye() {
    const D = 600;
    const ring = (d, color, w, fill = null) => div().absolute().w(d).h(d).rounded(d / 2).border(w).border_color(color)
      .when(Boolean(fill), (el) => el.bg(fill)).left((D - d) / 2).top((D - d) / 2);
    return v_flex().size_full().items_center().justify_center().gap(28)
      .child(div().relative().w(D).h(D).flex_none()
        .child(ring(D, C.gridHi, 1, C.void))
        .child(ring(514, C.phosDim + "55", 1))
        .child(ring(430, C.phos, 4, "#1c1a12"))
        .children(Array.from({ length: 24 }, (_, i) => div().absolute().w(2).h(i % 2 ? 48 : 72).bg(i % 2 ? C.gridHi : C.phosDim)
          .left(D / 2 - 1 + Math.round(154 * Math.sin(i * Math.PI / 12))).top(D / 2 - 30 - Math.round(154 * Math.cos(i * Math.PI / 12)))))
        .child(div().absolute().left(D / 2 - 160).top(D / 2 - 160).w(320).h(320).flex().items_center().justify_center()
          .child(div().w(80).h(80).rounded(110).bg(C.void).border(2).border_color(C.phosDim)
            .loop("width", { from: 80, to: 250, period: 1800, easing: "ease-in-out" })
            .loop("height", { from: 80, to: 250, period: 1800, easing: "ease-in-out" })))
        .child(div().absolute().left(D / 2 + 72).top(D / 2 - 130).w(42).h(42).rounded(21).bg(C.red)
          .loop("opacity", { from: 0.2, to: 1, period: 900 }))
        // Crosshair over the eye.
        .child(div().absolute().left(0).top(D / 2).w(D).h(0).border_t(1).border_color(C.neonBlue + "66"))
        .child(div().absolute().left(D / 2).top(0).w(0).h(D).border_l(1).border_color(C.neonBlue + "66")))
      .child(div().font_family(HEAD).text_size(34).text_color(C.pale).child(spread("MORE HUMAN THAN HUMAN")))
      .child(div().font_family(MONO).text_size(18).text_color(C.phosDim).loop("opacity", { from: 0.2, to: 1, period: 700 })
        .child("▸ OPENING LAYOUT OFFWORLD"));
  }

  render() {
    const screen = [() => this.tube(), () => this.ident(), () => this.terminal(), () => this.eye()][this.stage]();
    return div().id("offworld-boot").relative().size_full().bg(C.void).cursor_pointer().overflow_hidden()
      .track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") this.close(); })
      .on_click(() => this.close())
      .child(div().absolute().top(0).left(0).size_full().child(screen))
      .child(this.scanlines());
  }
}
