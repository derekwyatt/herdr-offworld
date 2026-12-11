// Offworld spaces for the `Offworld` layout: the CRYO VAULT, one hypersleep pod per space, each
// card a sleeper's record with a vitals graph, on a Nostromo green-phosphor CRT.
//   INCEPT REGISTRY · TYRELL · NEXUS    03
//   ▒ ┌──────────────────────────────────┐
//   ▒ │ N6MA104417               ACTIVE  │   each space is an incept record; the shown one is lit
//   ▒ │ HERDR-CONFIG                     │   phosphor green with a bar on its left edge
//   ▒ │ ▁▁▃▃▃▅▅▂▂▆▆▆▃▃▁▁ (step graph)    │   graph read from its name, one amber peak
//   ▒ │ CREW 02 · SEALED 08 JAN 2116 · main │
//   ▒ └──────────────────────────────────┘
// A hazard stripe runs down the left edge, scanlines and a slow sweep sit behind the list. A working
// record's graph is live (each step rises and falls); a blocked one turns red and pulses (alarm).
// Click: show it. Right-click: the space menu.
// Drag any card, shown or not, to move it: it lifts out and follows the pointer, the others slide
// aside, and a dashed slot shows where it lands. Near the list's top or bottom edge the list
// scrolls. A space stays among its own machine's spaces, as Herdr keeps them.
// (The drag code is bladerunner2-spaces' own; change both together.)

import { View, div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, run, openOverlay, settings } from "herdr";

const C = { void: "#080a09", glass: "#100f0c", glassOn: "#1c1a12", bezel: "#1a1914", bezelHi: "#2e2c24",
  grid: "#211f19", gridHi: "#3a372d", phosDim: "#8d8670", phos: "#45d67a", pale: "#cbc4ab",
  amber: "#dba02c", amberDim: "#7a5200", lead: "#de6c2e", red: "#dc3a2d", redBg: "#300604",
  neon: "#d5438f", neonBlue: "#44b1d8", hazard: "#c7a424", bone: "#cbc4ab" };
const HEAD = "Michroma";
const CRT = "VT323";
const MONO = "Share Tech Mono";
const PULSE = { from: 0.35, to: 1, period: 1000 };
const rint = (a, b) => Math.round(a + Math.random() * (b - a));
const ahex = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, "0");
// Random paces: each element draws its numbers once per key and keeps them (a loop whose
// numbers changed on every redraw would restart). Keys include the status, so each new
// spell of work or wait draws again.
const drawn = new Map();
const draw = (key, make) => {
  if (!drawn.has(key)) { if (drawn.size > 400) drawn.clear(); drawn.set(key, make()); }
  return drawn.get(key);
};
const pulse = (key) => draw(`pulse:${key}`, () => ({ ...PULSE, period: rint(700, 1400) }));
const two = (n) => String(n).padStart(2, "0");

// A space's incept data, the same every time for the same id: serial, date.
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MODELS = ["MA", "FA", "MB", "FB", "MC", "FC"];
function incept(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = (Math.imul(h ^ ch.charCodeAt(0), 16777619)) >>> 0;
  const next = () => { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return h; };
  const model = MODELS[next() % MODELS.length];
  const digits = String(next() % 1000000).padStart(6, "0");
  const day = 1 + (next() % 28), month = MONTHS[next() % 12], year = 2110 + (next() % 13);
  return { serial: `HS-${model}${digits}`, date: `${two(day)} ${month} ${year}` };
}
const STATUS = {
  working: { word: "ATTENDED", color: C.phos },
  blocked: { word: "▲ VITALS", color: C.red },
  done: { word: "CHECKED", color: C.amber },
};
const statusOf = (s) => STATUS[s] ?? { word: "IN STASIS", color: C.phosDim };

// Dragging. Event positions and measured sizes are window px; dividing by the zoom gives the px
// this script writes, which is what the scroll handle reports.
const GAP = 8; // between panels: the list's gap
const SLOP = 4; // how far a press moves before it is a drag rather than a click
const EDGE = 28; // this close to the list's top or bottom edge, a drag scrolls it
const SCROLL_EVERY = 140;
const FALLBACK_H = 96; // a panel's height until it has been measured
const SLIDE = { duration: 160, easing: "ease-out" };
const zoom = () => Number(settings()?.zoom) || 1;
const machineOf = (s) => s?.machine ?? null;

// A channel's graph: the same steps every time for the same name. Steps hold for 1–3 columns.
const GRAPH_H = 30, COLS = 28;
function steps(name) {
  let h = 2166136261;
  for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; return h; };
  const out = [];
  while (out.length < COLS) {
    const level = 4 + (next() % (GRAPH_H - 8)), hold = 1 + (next() % 3);
    for (let k = 0; k < hold && out.length < COLS; k++) out.push(level);
  }
  const peak = out.indexOf(Math.max(...out));
  return { levels: out, peak };
}

export default class OffworldSpaces extends View {
  init() {
    this.scroll = ScrollHandle.new();
    this.heights = new Map(); // space id -> its panel's height, script px
    // While a panel is pressed: { id, grab, startY, live, localY, to, ghostTop }. `grab` is where on
    // the panel it was picked up; `live` once it has moved past SLOP; `localY` the pointer in the
    // list's box; `to` where it would land, in the order without it; `ghostTop` in the content.
    this.drag = null;
    // After a drop, until Herdr's order shows it: { id, to }. The list shows that order meanwhile.
    this.pending = null;
    this.scrollTask = null;
  }

  height(id) { return this.heights.get(id) ?? FALLBACK_H; }

  // Each panel's top in the list's content when listed in `order`.
  tops(order) {
    const out = new Map();
    let y = 0;
    for (const s of order) { out.set(s.id, y); y += this.height(s.id) + GAP; }
    return out;
  }

  // The order the list would show if the dragged panel landed at `to`.
  landed(list, d) {
    const rest = list.filter((s) => s.id !== d.id);
    const me = list.find((s) => s.id === d.id);
    if (me) rest.splice(d.to, 0, me);
    return rest;
  }

  // Where the dragged panel lands, kept inside its machine's block (space.move can't leave it). It
  // passes a panel above once its top edge is above that panel's middle, and one below once its
  // bottom edge is below that panel's middle: the same distance either way.
  target(list, d) {
    const me = list.find((s) => s.id === d.id);
    const others = list.filter((s) => s.id !== d.id);
    const from = list.indexOf(me);
    const tops = this.tops(list);
    let to = 0;
    list.forEach((s, k) => {
      const middle = tops.get(s.id) + this.height(s.id) / 2;
      if (k < from ? d.ghostTop >= middle : k > from && d.ghostTop + this.height(d.id) > middle) to++;
    });
    const mine = others.map((s, k) => (machineOf(s) === machineOf(me) ? k : -1)).filter((k) => k >= 0);
    if (mine.length === 0) return list.indexOf(me);
    return Math.min(Math.max(to, mine[0]), mine[mine.length - 1] + 1);
  }

  // Follow the pointer: where the ghost is and where it would land.
  follow(d) {
    const list = spaces();
    if (!list.some((s) => s.id === d.id)) return false;
    // Kept within the list's panels, so it never stretches the scroll area.
    const end = list.reduce((sum, s) => sum + this.height(s.id) + GAP, -GAP) - this.height(d.id);
    d.ghostTop = Math.min(Math.max(d.localY + this.scroll.offset().y - d.grab, 0), Math.max(end, 0));
    d.to = this.target(list, d);
    return true;
  }

  press(w, e, cx) {
    cx.stop_propagation();
    const grab = (e.local_position?.y ?? 0) / zoom();
    const top = this.tops(spaces()).get(w.id) ?? 0;
    // y0: the pointer in the list's box (script px) at the press: the panel's top in the content,
    // less the scroll, plus where on the panel it was picked up.
    this.drag = { id: w.id, grab, startY: e.position.y, y0: top - this.scroll.offset().y + grab, live: false, localY: 0, to: 0, ghostTop: 0 };
  }

  move(e, cx) {
    const d = this.drag;
    if (!d) return;
    // Released outside the window, where no release reaches us.
    if (e.pressed_button !== "left") return this.cancel(cx);
    // Where the pointer is in the list's box, from where it was pressed plus how far it has moved
    // (window px over the zoom). Not the list's own local_position: since Herdr 0.1.18 that
    // already counts the scroll, so a drag in a scrolled list (the bottom spaces) went astray.
    d.localY = d.y0 + (e.position.y - d.startY) / zoom();
    if (!d.live) {
      if (Math.abs(e.position.y - d.startY) / zoom() < SLOP) return undefined;
      d.live = true;
      this.scrollTask = cx.timer.every(SCROLL_EVERY, (later) => this.edgeScroll(later));
    }
    if (!this.follow(d)) return this.cancel(cx);
    cx.notify();
    return undefined;
  }

  release(cx) {
    const d = this.drag;
    if (!d) return;
    this.stopScroll();
    this.drag = null;
    const list = spaces();
    const from = list.findIndex((s) => s.id === d.id);
    if (from === -1) return cx.notify();
    if (!d.live) run("space.select", { id: d.id });
    else if (d.to !== from) {
      run("space.move", { id: d.id, index: d.to + 1 });
      const pending = { id: d.id, to: d.to };
      this.pending = pending;
      cx.timer.after(1500, (later) => { if (this.pending === pending) { this.pending = null; later.notify(); } });
    }
    return cx.notify();
  }

  cancel(cx) {
    this.stopScroll();
    this.drag = null;
    cx.notify();
  }

  stopScroll() {
    this.scrollTask?.cancel();
    this.scrollTask = null;
  }

  // Held near the top or bottom edge: bring the next panel past that edge into view.
  edgeScroll(cx) {
    const d = this.drag;
    if (!d?.live) return;
    const list = spaces();
    if (!this.follow(d)) return;
    const view = this.scroll.viewport_size().height;
    const offset = this.scroll.offset().y;
    const tops = this.tops(list);
    let reveal = -1;
    if (d.localY < EDGE) list.forEach((s, i) => { if (tops.get(s.id) < offset - 1) reveal = i; });
    else if (d.localY > view - EDGE) reveal = list.findIndex((s) => tops.get(s.id) + this.height(s.id) > offset + view + 1);
    if (reveal >= 0) this.scroll.scroll_to_item(reveal);
    cx.notify();
  }

  // The step graph: guide lines behind a skyline of columns, each a phosphor top edge over a
  // translucent fill, one amber peak. Live (working): every column rises and falls at its own pace.
  graph(w, on, live) {
    const { levels, peak } = steps(w.name);
    const line = on ? C.phos : C.phosDim;
    const fill = ahex(line, on ? 0.18 : 0.1);
    const paces = live ? draw(`graph:${w.id}:${w.status}`, () => levels.map((v) => ({
      from: Math.max(2, v - rint(4, 12)), to: Math.min(GRAPH_H, v + rint(2, 8)), period: rint(500, 1600),
    }))) : null;
    return div().relative().w_full().h(GRAPH_H).overflow_hidden().border_b(1).border_color(on ? C.gridHi : C.grid)
      .child(div().absolute().left(0).top(GRAPH_H / 3).w_full().h(0).border_t(1).border_color(C.grid))
      .child(div().absolute().left(0).top((2 * GRAPH_H) / 3).w_full().h(0).border_t(1).border_color(C.grid))
      .child(h_flex().absolute().left(0).top(0).size_full().items_end()
        .children(levels.map((v, k) => div().flex_1().h(v).border_t(1).border_color(on && k === peak ? C.amber : line).bg(fill)
          .when(Boolean(paces), (el) => el.loop("height", paces[k])))));
  }

  card(w, i, look = {}) {
    const on = w.active || look.ghost;
    const dragging = this.drag?.live;
    const blocked = w.status === "blocked";
    const st = statusOf(w.status);
    const info = incept(w.id);
    const func = w.branch || w.machine || "LOCAL";
    const tabs = w.tabs?.length ?? 0;
    return v_flex().id(`${look.ghost ? "ghost" : "card"}-${w.id}`).relative().overflow_hidden().flex_none().ml(on ? 0 : 10).mr(on ? 0 : 4)
      .px(12).py(8).gap(4).rounded(2).border(1)
      .border_color(look.ghost ? C.pale : blocked ? C.red : on ? C.phos : C.grid)
      .bg(blocked ? C.redBg : on ? C.glassOn : C.glass)
      .when(!look.ghost, (el) => el
        .on_size_change((size) => { this.heights.set(w.id, size.height / zoom()); })
        .on_mouse_down("left", (e, cx) => this.press(w, e, cx))
        .on_mouse_down("right", () => openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } })))
      // Sliding aside for a dragged card.
      .when(dragging && !look.ghost, (el) => el.relative().top(look.shift ?? 0).transition("top", SLIDE))
      .when(look.ghost, (el) => el.opacity(0.96).cursor_grabbing().shadow_lg())
      .when(blocked && !look.ghost, (el) => el.loop("opacity", pulse(w.id)))
      .when(!look.ghost && !dragging, (el) => el.hover((s) => s.border_color(on ? C.pale : C.gridHi)))
      .when(on, (el) => el.child(div().absolute().left(0).top(0).bottom(0).w(3).bg(C.phos)))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(C.phosDim).child(`POD ${two(i + 1)} · ${info.serial}`))
        .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(st.color).child(st.word)))
      .child(div().truncate().font_family(CRT).text_size(24).line_height(1)
        .text_color(blocked ? C.red : on ? C.pale : C.phosDim).child(w.name.toUpperCase()))
      .child(this.graph(w, on, w.status === "working"))
      .child(div().truncate().font_family(MONO).text_size(10.5).text_color(C.phosDim)
        .child(`CREW ${two(Math.min(tabs, 99))} · SEALED ${info.date} · ${String(func).toUpperCase()}`));
  }

  // Where the dragged card will land: an empty, dashed slot of its size.
  slot(w, n, shift) {
    return v_flex().id(`slot-${w.id}`).flex_none().h(this.height(w.id)).ml(10).mr(4)
      .relative().top(shift).transition("top", SLIDE)
      .border(1).border_dashed().border_color(C.phos).rounded(2).items_center().justify_center()
      .font_family(MONO).text_size(10.5).text_color(C.phosDim).child(`ASSIGN · POD ${two(n)}`);
  }

  render() {
    let list = spaces();
    // Just dropped: show the new order until Herdr's catches up.
    const p = this.pending;
    if (p) {
      const at = list.findIndex((s) => s.id === p.id);
      if (at === -1 || at === p.to) this.pending = null;
      else list = this.landed(list, p);
    }
    this.activeAt = list.findIndex((w) => w.active);
    // Bring the active space into view when it, or its place in the list, changes (Ctrl+PgUp/PgDn
    // included); a row already in view stays put. As in Herdr's own spaces list.
    const active = list[this.activeAt]?.id;
    if (!this.drag?.live && (active !== this.revealed || this.activeAt !== this.revealedAt)) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }

    // While dragging, the panels keep their places in the list and slide by `top` to where they'd be.
    const d = this.drag?.live ? this.drag : null;
    let cards;
    if (d) {
      const order = this.landed(list, d);
      const from = this.tops(list), to = this.tops(order);
      const shift = (s) => to.get(s.id) - from.get(s.id);
      const number = (s) => order.findIndex((o) => o.id === s.id) + 1;
      cards = list.map((w) => (w.id === d.id ? this.slot(w, number(w), shift(w)) : this.card(w, number(w) - 1, { shift: shift(w) })));
      const me = list.find((s) => s.id === d.id);
      if (me) cards.push(div().absolute().left(0).right(0).top(d.ghostTop).child(this.card(me, d.to, { ghost: true })));
    } else {
      cards = list.map((w, i) => this.card(w, i));
    }

    // Scanlines behind the list: a 1px line every 3px, and a slow sweep.
    const scan = div().absolute().left(0).top(0).size_full().overflow_hidden()
      .children(Array.from({ length: 470 }, (_, i) => div().absolute().left(0).top(i * 3).w_full().h(1).bg("#cbc4ab0a")))
      .child(div().absolute().left(0).top(0).w_full().h(2).bg("#cbc4ab1a").loop("top", { from: 0, to: 900, period: 7000 }));

    return v_flex().size_full().min_h(0).px(12).gap(8)
      .child(h_flex().flex_none().items_baseline().gap(8)
        .child(div().font_family(HEAD).text_size(10).text_color(C.amber).child("CRYO VAULT"))
        .child(div().flex_1().font_family(MONO).text_size(10.5).text_color(C.phosDim).child("HYPERSLEEP · PODS"))
        .child(div().font_family(CRT).text_size(20).text_color(C.pale).child(two(list.length))))
      .child(div().flex_none().h(0).border_t(1).border_color(C.grid))
      .child(h_flex().flex_1().min_h(0).gap(6)
        .child(v_flex().id("drawer").relative().flex_1().min_w(0).h_full().min_h(0).gap(GAP).overflow_y_scrollbar().track_scroll(this.scroll)
          .child(scan)
          // A block above growing, or the window resizing, shrinks this list and can push the active space out.
          .on_size_change((_size, cx) => { if (this.activeAt >= 0 && !this.drag?.live) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
          // A press on any card starts here; moves and the release are followed window-wide, so the
          // drag keeps going over the gaps, past the list's edges and over terminals.
          .on_window_mouse_move((e, cx) => this.move(e, cx))
          .on_window_mouse_up("left", (_e, cx) => this.release(cx))
          .children(cards)))
      .child(h_flex().id("new-record").flex_none().h(26).items_center().justify_center().border(1).border_color(C.grid)
        .rounded(2).font_family(MONO).text_size(11).text_color(C.phosDim).cursor_pointer().hover((s) => s.border_color(C.phos).text_color(C.pale))
        .on_click(() => run("space.new")).child("+ COMMISSION POD"));
  }
}
