// Offworld header for the `Offworld` layout: the MU/TH/UR 6000 console of a Nostromo-class hauler
// on a sleeper ship: the humans lie in cryo and replicants stand the watch. Green phosphor on black glass.
//   MU/TH/UR 6000 ▸ INTERFACE 2037 READY FOR INQUIRY█     H E R D R    THIS COMPUTER  [▮▮ lamp]
//   [◧ REGISTRY] [01 CLAUDE CODE ▮▯▮] [02 ZSH] [+]  - - - - - - -  FILES DIFF MD … [V-K ◨]
// The typing line types the way Mother's screen does: each new letter lands orange, then turns
// green (two monospaced layers on one clock). The space name sits in pale phosphor with a pink
// and a blue fringe, a CRT's misconverged beams. Tabs are the Nostromo's chunky keycaps: the
// shown one backlit green; a working tab's hatch marches; done shows an amber ✓; blocked turns
// red and strobes.
// Behavior kept from `tabs` (via bladerunner2050-header): drag to reorder, double-click to
// rename, right-click menu, scroll to switch, per-space side panel memory. REGISTRY and V-K fold
// away the spaces and the agents; STACK docks them split (registry left, V-K right) or stacked
// (both left). It also opens the wake-up (offworld-boot) the first time the layout shows in an
// app run.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, agents, run, openOverlay, window, shared, setShared, layout, nextCommand, focused, layoutOptions } from "herdr";
import { TabDrag } from "./tabdrag.js";

const C = { void: "#080a09", glass: "#100f0c", glassOn: "#1c1a12", bezel: "#1a1914", bezelHi: "#2e2c24",
  grid: "#211f19", gridHi: "#3a372d", phosDim: "#8d8670", phos: "#45d67a", pale: "#cbc4ab",
  amber: "#dba02c", amberDim: "#7a5200", lead: "#de6c2e", red: "#dc3a2d", redBg: "#300604", neon: "#d5438f", neonBlue: "#44b1d8",
  hazard: "#c7a424", bone: "#cbc4ab" };
const HEAD = "Michroma";
const CRT = "VT323";
const MONO = "Share Tech Mono";
const NBSP = " ";
const STROBE = { from: 0.25, to: 1, period: 520 };
const rint = (a, b) => Math.round(a + Math.random() * (b - a));
const drawn = new Map();
const draw = (key, make) => {
  if (!drawn.has(key)) { if (drawn.size > 400) drawn.clear(); drawn.set(key, make()); }
  return drawn.get(key);
};
const two = (n) => String(n).padStart(2, "0");
const spread = (s) => [...String(s)].map((ch) => (ch === " " ? NBSP + NBSP : ch)).join(NBSP);

// Mother's typing, as two frame lists on one clock: the green layer shows the text up to the
// letter before, the orange layer only the newest letter (padded with spaces; the font is
// monospaced, so it lands in place). Types, holds ~24 s with a blinking block, then types again.
const TYPE_MS = 45;
function motherFrames(text) {
  const green = [], orange = [];
  for (let i = 1; i <= text.length; i++) {
    green.push(text.slice(0, i - 1) + NBSP);
    orange.push(NBSP.repeat(i - 1) + text[i - 1]);
  }
  // The hold: the text never changes (the cursor is a box of its own, CURSOR below). A "█" in
  // the text came from another font and moved the whole line each time it blinked.
  for (let i = 0; i < 540; i++) { green.push(text); orange.push(NBSP); }
  return { green, orange };
}
const MOTHER = motherFrames("INTERFACE 2037 READY FOR INQUIRY");

// A hatched bar that slides natively (a working tab).
const hatch = (w, h, color) => div().relative().w(w).h(h).flex_none().overflow_hidden()
  .child(h_flex().absolute().top(0).left(0).h(h).gap(3).loop("left", { from: 0, to: -6, period: 500 })
    .children(Array.from({ length: Math.ceil(w / 6) + 2 }, () => div().w(3).h(h).flex_none().bg(color))));

const CURSOR = { from: 0.1, to: 1, period: 620 };

// Side panel widths: Markdown reads better wide.
const PANEL_PX = { files: 368, changes: 368, markdown: 640, "markdown-local": 640 };
// The side panel's Markdown block: the layout's "markdown" option picks md-review ("markdown", the
// standard one) or markdown-panel ("markdown-local"); the other one stays hidden, so its mod may be missing.
const mdChild = () => (layoutOptions().markdown === "markdown-panel" ? "markdown-local" : "markdown");
// Add-on keys (layout options, on unless switched off in Settings > Look).
const addOn = (key) => layoutOptions()[key] !== false;
// px: the width this space keeps for the panel (syncPanel); else the panel's usual width.
const showPanel = (id, px) => {
  run("layout.select", { stack: "panel-body", child: id });
  run("layout.resize", { id: "panel", px: px ?? PANEL_PX[id] ?? 368 });
  run("layout.show", { id: "panel" });
};
function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
// Docking. Split: the "sidebar" column holds the registry, the "monitor" column V-K. Stacked:
// "monitor" stays hidden and "sidebar" holds the registry over "agents-docked", a second V-K.
const DOCK = "offworld.dock";
const dockMode = () => (shared(DOCK) === "stacked" ? "stacked" : "split");
const isShown = (root, id) => { const n = find(root, id); return Boolean(n && !n.hidden); };
const shownNow = (root, mode) => (mode === "stacked"
  ? { index: isShown(root, "sidebar") && isShown(root, "spaces"), lapd: isShown(root, "sidebar") && isShown(root, "agents-docked") }
  : { index: isShown(root, "sidebar"), lapd: isShown(root, "monitor") });
const set = (id, on) => run(on ? "layout.show" : "layout.hide", { id });
const place = (mode, { index, lapd }) => {
  if (mode === "stacked") {
    set("monitor", false); set("spaces", index); set("agents-docked", lapd); set("sidebar", index || lapd);
  } else {
    set("agents-docked", false); set("spaces", true); set("sidebar", index); set("monitor", lapd);
  }
};
const toggleSide = (which) => {
  const mode = dockMode(), s = shownNow(layout(), mode);
  place(mode, { ...s, [which]: !s[which] });
};
const switchDock = () => {
  if (!find(layout(), "agents-docked")) return;
  const mode = dockMode(), next = mode === "split" ? "stacked" : "split";
  const s = shownNow(layout(), mode);
  setShared(DOCK, next);
  place(next, { index: s.index, lapd: true });
};
const toggleMarkdown = () => {
  const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
  if (panel && !panel.hidden && body?.active === mdChild()) run("layout.hide", { id: "panel" });
  else showPanel(mdChild());
};
const timelineOn = () => {
  const f = focused();
  return Boolean(f?.tab && panes().some((p) => p.tab === f.tab && p.mod === "over9k-prompts"));
};
const toggleTimeline = () => run("mod.open", { name: "timeline-toggle" });

// Text with a misconverged CRT's fringe: pink a pixel left, blue a pixel right, pale on top.
const fringed = (text, size, font = CRT) => {
  const layer = (color, dx) => div().absolute().top(0).left(dx).whitespace_nowrap().text_color(color).child(text);
  return div().relative().flex_none().font_family(font).text_size(size).line_height(1)
    .child(layer(C.neon + "aa", -1.5)).child(layer(C.neonBlue + "aa", 1.5))
    .child(div().relative().whitespace_nowrap().text_color(C.pale).child(text));
};

// The Questions window (the questions mod: what Claude asked in passing). Its key lights while the
// window is up and counts the open questions; the mod keeps both in shared state.
const questionsOn = () => shared("questions.shown") === true;
const questionsLabel = () => {
  const n = Number(shared("questions.open")) || 0;
  return n ? `QUESTIONS ${n}` : "QUESTIONS";
};
const toggleQuestions = () => run("mod.open", { name: "questions" });

export default class OffworldHeader extends View {
  init(_props, cx) {
    this.tabdrag = new TabDrag(6); // dragging tabs to reorder them (tabdrag.js)
    this.scroll = ScrollHandle.new(); // keeps the shown tab in view as you cycle (as the shipped `tabs` does)
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    // The width each space keeps for each side panel: { space: { panel: px } }.
    try { this.sizes = JSON.parse(localStorage.getItem("panel-sizes") ?? "{}"); } catch { this.sizes = {}; }
    // Keys (keys.json, layout:Offworld): ctrl-shift-m the Markdown panel, ctrl-shift-b the
    // registry, ctrl-shift-a V-K, ctrl-shift-d split/stacked docking.
    const COMMANDS = { markdown: toggleMarkdown, index: () => toggleSide("index"), lapd: () => toggleSide("lapd"), dock: switchDock };
    cx.spawn(async (cx) => { for (;;) { COMMANDS[await nextCommand()]?.(); cx.notify(); } });
    // The wake-up plays once per app run: the flag lives in the runtime's memory, so a file
    // save keeps it and a restart clears it.
    if (!globalThis.offworldBooted) {
      globalThis.offworldBooted = true;
      cx.timer.after(60, () => openOverlay({ mod: "offworld-boot", kind: "dialog", modal: true, frame: "none", width: 1, height: 1 }));
    }
  }

  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        this.shownNow = want;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000, px: want ? this.sizes[space.id]?.[want] ?? PANEL_PX[want] ?? 368 : null };
          if (want) showPanel(want, this.sizes[space.id]?.[want]);
          else run("layout.hide", { id: "panel" });
          return;
        }
        // The same panel is open in both spaces: give it this space's width.
        const mine = want ? this.sizes[space.id]?.[want] : null;
        if (mine && mine !== panel.size?.px) {
          this.pending = { want, until: Date.now() + 1000, px: mine };
          run("layout.resize", { id: "panel", px: mine });
          return;
        }
      }
    }
    if (this.pending) {
      const settling = this.pending.want !== now || (this.pending.px && this.pending.px !== panel.size?.px);
      if (settling && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    // A panel just opened here by something that doesn't know this space's width for it (a rail
    // key, a link, a panel key of another mod): give it that width.
    const opened = now && now !== this.shownNow;
    this.shownNow = now;
    const kept = opened ? this.sizes[space.id]?.[now] : null;
    if (kept && panel.size?.px && Math.round(panel.size.px) !== kept) {
      this.pending = { want: now, until: Date.now() + 1000, px: kept };
      run("layout.resize", { id: "panel", px: kept });
      return;
    }
    // Settled in this space: note the open panel's width whenever it changes (a drag of its edge).
    const px = now ? Math.round(panel.size?.px ?? 0) : 0;
    if (px > 0 && this.sizes[space.id]?.[now] !== px) {
      this.sizes[space.id] = { ...this.sizes[space.id], [now]: px };
      localStorage.setItem("panel-sizes", JSON.stringify(this.sizes));
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  // A console key: dark keycap, backlit amber when on.
  key(id, label, action, on = false) {
    return div().id(id).h(22).px(8).flex_none().flex().items_center().rounded(2).border(1).border_b(3)
      .border_color(on ? C.amberDim : C.bezelHi).bg(on ? C.amber : C.bezel)
      .font_family(MONO).text_size(11).text_color(on ? C.void : C.phosDim).cursor_pointer()
      .hover((s) => s.text_color(on ? C.void : C.pale).border_color(C.phosDim))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }

  render() {
    const space = spaces().find((p) => p.active);
    const shown = this.tabdrag.arrange(space?.tabs ?? []);
    // Scroll the row so the shown tab stays in view when it changes (tab.next/prev, a click, a move).
    const active = shown.findIndex((c) => c.active);
    if (shown[active]?.id !== this.selected || active !== this.selectedIndex) {
      this.selected = shown[active]?.id; this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const reveal = (_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } };
    const w = window();
    const ps = panes();

    const item = (c, i) => {
      const program = ps.find((p) => p.tab === c.id && p.program?.agent)?.program ?? ps.find((p) => p.tab === c.id)?.program;
      const name = /^(tb)?\d+$/.test(c.name) ? program?.name ?? "Terminal" : c.name;
      const blocked = c.status === "blocked";
      const lit = c.active && !blocked;
      const ink = blocked ? C.pale : lit ? C.void : C.phosDim;
      return h_flex().id(`tab-${c.id}`).h(26).pl(6).pr(10).gap(8).flex_none().items_center().rounded(2)
        // A rename or status mark on this or an earlier tab can push the shown one out.
        .when(i <= active, (el) => el.on_size_change(reveal))
        .border(1).border_b(4).border_color(blocked ? C.red : lit ? C.phosDim : C.bezelHi)
        .bg(blocked ? C.redBg : lit ? C.phos : C.bezel)
        .text_color(ink).font_family(CRT).text_size(20).line_height(1)
        .cursor_pointer().hover((s) => s.border_color(blocked ? C.red : C.phos))
        .when(blocked, (el) => el.loop("opacity", STROBE))
        .on_mouse_down("left", (e, cx) => this.tabdrag.press(c, shown, e, cx))
        .on_window_mouse_move((e) => this.tabdrag.see(c.id, e))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .child(div().px(3).font_family(MONO).text_size(10.5).text_color(lit ? C.void : blocked ? C.red : C.gridHi)
          .border(1).border_color(lit ? C.void : blocked ? C.red : C.gridHi).child(two(i + 1)))
        .child(div().max_w(220).truncate().child((c.zoomed ? `${name} (zoom)` : name).toUpperCase()))
        .when(c.status === "working", (el) => el.child(hatch(26, 8, lit ? C.void : C.phos)))
        .when(c.status === "done", (el) => el.child(div().text_color(lit ? C.void : C.amber).child("✓")))
        .when(blocked, (el) => el.child(div().text_color(C.red).child("!")));
    };

    const root = layout();
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const skillsgate = find(root, "skillsgate-panel");
    const mode = dockMode(), sides = shownNow(root, mode);
    const side = (which, label) => this.key(`side-${which}`, label, () => toggleSide(which), sides[which]);
    const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), mdChild()];
    this.syncPanel(space, panel, body, enabled);
    const panelKey = (id, label) => {
      const on = panel && !panel.hidden && body?.active === id;
      return this.key(`panel-${id}`, label, () => (on ? run("layout.hide", { id: "panel" }) : showPanel(id, this.sizes[space?.id]?.[id])), on);
    };

    return v_flex().size_full().min_w(0).justify_between()
      .on_scroll_wheel((e) => { if (Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next"); })
      .child(div().h(0).border_t(1).border_color(C.grid))
      .child(h_flex().h(30).gap(14).items_center().min_w(0)
        // Mother's prompt.
        .child(h_flex().flex_none().gap(10).items_center()
          .child(div().px(6).py(1).bg(C.phos).font_family(HEAD).text_size(10).text_color(C.void).child("MU/TH/UR 6000"))
          .child(div().relative().w(320).h(22).flex_none().overflow_hidden().font_family(CRT).text_size(20).line_height(1)
            .child(h_flex().absolute().top(2).left(0).h(18).items_center().gap(2)
              .child(div().whitespace_nowrap().text_color(C.phos).frames(MOTHER.green, TYPE_MS))
              .child(div().w(9).h(15).flex_none().bg(C.phos).loop("opacity", CURSOR)))
            .child(div().absolute().top(2).left(0).h(18).flex().items_center().whitespace_nowrap().text_color(C.lead).frames(MOTHER.orange, TYPE_MS))))
        .child(h_flex().flex_1().min_w(0).justify_center().overflow_hidden()
          .child(fringed(spread((space?.name ?? "—").toUpperCase()), 30)))
        .child(v_flex().flex_none().items_end()
          .child(div().font_family(HEAD).text_size(8.5).text_color(C.phosDim).child("VESSEL"))
          .child(div().font_family(CRT).text_size(20).line_height(1).text_color(C.pale)
            .child((space?.machine ?? "this computer").toUpperCase())))
        .when(Boolean(w?.buttons), (el) => el
          .child(this.key("minimize", "MIN", () => run("window.minimize")))
          .child(this.key("maximize", w.maximized ? "RESTORE" : "MAX", () => run("window.maximize")))
          .child(this.key("close-window", "✕", () => run("window.close")))))
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(side("index", "◧ CRYO"))
        .when(mode === "stacked", (el) => el.child(side("lapd", "◧ CREW")))
        .child(h_flex().id("tab-scroll").flex_1().min_w(0).items_center().gap(6).overflow_x_scrollbar().track_scroll(this.scroll)
            .on_size_change(reveal)
          // A press on a tab starts a drag; moves and the release are followed window-wide (tabdrag.js).
          .on_window_mouse_move((e, cx) => this.tabdrag.move(e, cx))
          .on_window_mouse_up("left", (_e, cx) => this.tabdrag.release(cx))
          .children(shown.map((c, i) => this.tabdrag.place(item(c, i), c.id)))
          .child(div().id("tab-new").h(26).w(28).flex_none().flex().items_center().justify_center().rounded(2)
            .border(1).border_b(4).border_color(C.bezelHi).bg(C.bezel)
            .font_family(CRT).text_color(C.phosDim).text_size(22).cursor_pointer().hover((s) => s.text_color(C.pale).border_color(C.phos))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })).child("+"))
          .child(div().flex_1().min_w(20).h(0).border_t(1).border_color(C.grid)))
        .when(enabled.includes("files"), (el) => el.child(panelKey("files", "FILES")))
        .when(enabled.includes("changes"), (el) => el.child(panelKey("changes", "DIFF")))
        .child(panelKey(mdChild(), "MD"))
        .when(Boolean(skillsgate) && addOn("skillsgate"), (el) => el.child(this.key("panel-skillsgate", "SKILLS",
          () => run("layout.toggle", { id: "skillsgate-panel" }), !skillsgate.hidden)))
        .when(addOn("timeline"), (el) => el.child(this.key("panel-timeline", "TIMELINE", toggleTimeline, timelineOn())))
        .when(addOn("questions"), (el) => el.child(this.key("questions", questionsLabel(), toggleQuestions, questionsOn())))
        .when(Boolean(find(root, "agents-docked")), (el) => el.child(this.key("dock", "STACK", switchDock, mode === "stacked")))
        .when(mode === "split", (el) => el.child(side("lapd", "CREW ◨"))));
  }
}
