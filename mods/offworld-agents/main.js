// Offworld agents for the `Offworld` layout: each agent is a replicant of the ship's crew, awake
// and standing the watch while the humans sleep, on the green-phosphor glass of a Nostromo terminal, with scanlines and a slow scan line over a grid.
//   VOIGHT-KAMPFF · EMPATHY TEST                      ● REC
//   (◉) SPACE / PROGRAM                              RESPONDING     (working: the pupil dilates)
//       SUBJ N6-37  ∿∿∿∿∿∿∿∿∿∿ (response trace: sine → chaos → sine)
//   (◉) NOTES / PI                                 ▲ REPLICANT?     (blocked: red, pulsing)
//       SUBJ N2-81  ────────────────
//   SUBJECTS 04 · RESPONDING 01 · ALERT 01
// Each agent gets a serial read from its terminal's address; the iris is its status colour.
// Words: working RESPONDING, blocked ▲ REPLICANT?, done TEST COMPLETE, idle BASELINE.
// Order: blocked first, then responding, complete, baseline. Click: focus its pane.
// Idle agents on an outdated Claude Code carry a RETIRE pill in place of the word.
// The scanlines, grid and scan line sit behind the rows (behind, so they never take a click).

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, run, setAgentOrder, shared } from "herdr";

const C = { void: "#080a09", glass: "#100f0c", glassOn: "#1c1a12", bezel: "#1a1914", bezelHi: "#2e2c24",
  grid: "#211f19", gridHi: "#3a372d", phosDim: "#8d8670", phos: "#45d67a", pale: "#cbc4ab",
  amber: "#dba02c", amberDim: "#7a5200", lead: "#de6c2e", red: "#dc3a2d", redBg: "#300604",
  neon: "#d5438f", neonBlue: "#44b1d8", hazard: "#c7a424", bone: "#cbc4ab" };
const HEAD = "Michroma";
const CRT = "VT323";
const MONO = "Share Tech Mono";
const PULSE = { from: 0.35, to: 1, period: 1000 };
const WORD = { working: "ON TASK", blocked: "▲ NEEDS ORDERS", done: "TASK COMPLETE", idle: "STANDING BY" };
const RANK = { blocked: 0, working: 1, done: 2, idle: 3 };
// Local addition: idle agents on an outdated Claude Code (claude-restart's list), the ones its
// restart takes next, carry a RETIRE tag in place of their status word (they're all idle, so
// the word says nothing more): filled neon and square-cornered, to read at a glance.
const retirePill = () => h_flex().flex_none().h(16).px(7).rounded(2).bg(C.neon).items_center().justify_center()
  .child(div().font_family(HEAD).text_size(9).line_height(1).text_color(C.void).child("RETIRE"));
const two = (n) => String(n).padStart(2, "0");
const ahex = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, "0");
const hash = (s) => {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};
// "UNIT N6-37": the Nexus number of its model (Fable 7, Opus 6, Sonnet 5, Haiku 4; 6 until the
// model is known; claude-restart publishes each terminal's as shared "claude.models") and two
// digits from the address.
const NEXUS = [[/fable/i, 7], [/opus/i, 6], [/sonnet/i, 5], [/haiku/i, 4]];
const serial = (a) => {
  const h = hash(a.address);
  const n = NEXUS.find(([re]) => re.test((shared("claude.models") ?? {})[a.address] ?? ""))?.[1] ?? 6;
  return `UNIT N${n}-${(h >>> 4) % 10}${(h >>> 8) % 10}`;
};

// Random motion. Each element draws its numbers once and keeps them (a loop whose numbers
// changed on every redraw would restart), drawing again only when its key changes: a subject's
// key includes its status, so every new spell of work gets a new wave.
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.round(rnd(a, b));
const drawn = new Map();
const draw = (key, make) => {
  if (!drawn.has(key)) { if (drawn.size > 400) drawn.clear(); drawn.set(key, make()); }
  return drawn.get(key);
};
const pulse = (key, min = 700, max = 1400) => draw(`pulse:${key}`, () => ({ ...PULSE, period: rint(min, max) }));

// The response trace: a string pinned at both ends. It rings on its fundamental, climbs a ladder
// of harmonics, and while still climbing frays: chaos modes join one at a time, lowest first,
// until all 24 churn; then the same in reverse, back to the ringing fundamental (the cycle is
// its own mirror image, so it leaves chaos the way it entered). The frames are pre-drawn by
// wave/wave.py (wave/s<set>f<frame>.svg; 4 sets, each its own ladder and modes, 160 frames
// each); edit and rerun it to change the motion. .frames lists all run on one shared
// clock, so frame i's holder shows a run of text (giving it width, revealing its picture) only on
// step i and is empty otherwise: the holders flip in step, natively. Each spell of work picks a
// set and a pace. Flat (a 1 px line) when not working.
const SIG_W = 120, SIG_H = 16, SETS = 4, FRAMES = 160;
const WIDE = "0".repeat(40); // wider than SIG_W at 10 px
const SLOTS = Array.from({ length: FRAMES }, (_, i) => Array.from({ length: FRAMES }, (_, j) => (i === j ? WIDE : "")));
const flip = (key) => draw(`flip:${key}`, () => ({ set: rint(0, SETS - 1), ms: rint(36, 50) }));
const trace = (key, live, color) => {
  if (!live) return div().w(SIG_W).h(SIG_H).flex_none().border_b(1).border_color(color);
  const f = flip(key);
  return div().relative().w(SIG_W).h(SIG_H).flex_none().overflow_hidden()
    .children(SLOTS.map((slot, i) => h_flex().absolute().top(0).left(0).h(SIG_H).overflow_hidden()
      .child(div().h(SIG_H).whitespace_nowrap().text_size(10).text_color("#00000000").frames(slot, f.ms))
      .child(svg(`mods/offworld-agents/wave/s${f.set}f${String(i).padStart(3, "0")}.svg`)
        .absolute().top(0).left(0).w(SIG_W).h(SIG_H).text_color(color))));
};

// The scan line: one phosphor line drifting down the screen and back, slow, at a random pace per load.
const SWEEP_PERIOD = rint(16000, 26000);

// The iris: outer ring, inner iris ring, and a pupil in a centring box so it grows from the middle.
const iris = (key, st, color) => {
  const hot = st === "blocked", live = st === "working", done = st === "done";
  const size = live ? null : done ? 12 : 6;
  const pupil = div().flex_none().rounded(6).bg(done ? C.amber : hot ? C.red : color);
  if (live) pupil.w(7).h(7).loop("width", draw(`pw:${key}`, () => ({ from: 4, to: 11, period: rint(900, 1800), easing: "ease-in-out" })));
  else pupil.w(size).h(size);
  if (live) pupil.loop("height", draw(`pw:${key}`, () => ({ from: 4, to: 11, period: rint(900, 1800), easing: "ease-in-out" })));
  if (hot) pupil.loop("opacity", pulse(`iris:${key}`));
  return div().w(30).h(30).flex_none().relative().flex().items_center().justify_center()
    .child(div().absolute().top(0).left(0).size_full().rounded(15).border(1).border_color(color))
    .child(div().w(18).h(18).flex_none().rounded(9).border(2).border_color(ahex(color, 0.45))
      .flex().items_center().justify_center().child(pupil));
};

export default class OffworldAgents extends View {
  // Scanlines: a 1 px line every 3 px, behind everything.
  scanlines() {
    const n = Math.min(400, Math.ceil((this.height ?? 900) / 3) + 1);
    return v_flex().absolute().top(0).left(0).w_full().h_full().overflow_hidden()
      .children(Array.from({ length: n }, () => div().w_full().h(3).flex_none().border_t(1).border_color("#cbc4ab0a")));
  }

  // The grid: fixed 24 px squares, more than any panel needs, clipped by the screen.
  grid() {
    return div().absolute().top(0).left(0).size_full().overflow_hidden()
      .child(h_flex().absolute().top(0).left(0).h_full()
        .children(Array.from({ length: 32 }, () => div().w(24).h_full().flex_none().border_l(1).border_color(C.grid))))
      .child(v_flex().absolute().top(0).left(0).w_full()
        .children(Array.from({ length: 80 }, () => div().h(24).w_full().flex_none().border_t(1).border_color(C.grid))));
  }

  // Loop values are window pixels, as on_size_change reports them.
  sweep() {
    const height = this.height ?? 900;
    return div().absolute().left(0).top(0).w_full().h(2).bg("#cbc4ab1a")
      .loop("top", draw(`sweep:${height}`, () => ({ from: 0, to: height, period: SWEEP_PERIOD, easing: "linear" })));
  }

  row(a) {
    const st = a.status;
    const retire = st === "idle" && Boolean(this.outdated?.has(a.address));
    const hot = st === "blocked";
    const color = hot ? C.red : st === "working" ? C.phos : st === "done" ? C.amber : C.phosDim;
    const ink = hot ? C.red : a.focused ? C.pale : C.phosDim;
    const name = [a.space_name, a.pane_name ?? a.program?.name ?? a.tab_name].filter(Boolean).join(" / ").toUpperCase();
    return h_flex().id(`subject-${a.address}`).flex_none().relative().mx(8).pl(11).pr(8).py(6).gap(10).items_center().cursor_pointer()
      .bg(hot ? C.redBg : a.focused ? C.glassOn : ahex(C.glass, 0.6))
      .hover((s) => s.bg(C.glassOn))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .when(a.focused, (el) => el.child(div().absolute().top(0).left(0).w(3).h_full().bg(C.phos)))
      .child(iris(`${a.address}:${st}`, st, color))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().min_w(0).truncate().font_family(CRT).text_size(20).line_height(1).text_color(ink).child(name))
        .child(h_flex().gap(10).items_center()
          .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(C.phosDim).child(serial(a)))
          .child(trace(`${a.address}:${st}`, st === "working", st === "working" ? C.phos : C.gridHi))))
      .child(retire ? retirePill() : div().flex_none().font_family(MONO).text_size(10.5).text_color(color)
        .when(hot, (el) => el.loop("opacity", pulse(a.address))).child(WORD[st] ?? ""));
  }

  render() {
    const list = [...agents()].sort((x, y) => (RANK[x.status] ?? 9) - (RANK[y.status] ?? 9));
    setAgentOrder(list.map((a) => a.address));
    this.outdated = new Set(shared("claude-restart.outdated") ?? []);
    const count = (s) => list.filter((a) => a.status === s).length;
    const off = count("blocked");
    return div().id("voight-kampff-screen").size_full().relative().overflow_hidden().bg(C.glass)
      .on_size_change((size, cx) => { if (Math.round(size.height) !== this.height) { this.height = Math.round(size.height); cx.notify(); } })
      .child(this.scanlines())
      .child(this.grid())
      .child(this.sweep())
      .child(v_flex().absolute().top(0).left(0).size_full().py(10).gap(8)
        .child(h_flex().flex_none().px(12).items_center().gap(8)
          .child(div().font_family(HEAD).text_size(10).text_color(C.amber).child("REPLICANT CREW"))
          .child(div().flex_1().font_family(MONO).text_size(10.5).text_color(C.phosDim).child("NEXUS · ON WATCH"))
          .child(div().font_family(MONO).text_size(11).text_color(C.phos)
            .loop("opacity", draw("rec", () => ({ from: 0.35, to: 1, period: rint(2600, 3400) }))).child("● AWAKE")))
        .child(div().flex_none().mx(12).h(0).border_t(1).border_color(C.gridHi))
        .child(v_flex().id("subjects").flex_1().min_h(0).gap(4).overflow_y_scrollbar()
          .children(list.map((a) => this.row(a)))
          .when(!list.length, (el) => el.child(div().px(12).py(8).font_family(MONO).text_size(11).text_color(C.phosDim).child("NO UNITS AWAKE"))))
        .child(div().flex_none().mx(12).h(0).border_t(1).border_color(C.gridHi))
        .child(h_flex().flex_none().px(12).gap(10).font_family(MONO).text_size(11).text_color(C.phosDim)
          .child(`UNITS ${two(list.length)}`)
          .child(`ON TASK ${two(count("working"))}`)
          .child(div().text_color(off ? C.red : C.phosDim).when(off > 0, (el) => el.loop("opacity", pulse("off"))).child(`ALERT ${two(off)}`))));
  }
}
