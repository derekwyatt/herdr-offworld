// focus-dim: darkens the Herdr window while it's unfocused, except terminals and Markdown.
//
// While the OS window is inactive, this mod opens a full-window, frameless
// overlay whose layout mirrors the shown layout's geometry: every area is a
// translucent black "tint" block except the blocks that show terminals
// ({tab}, {terminal}, {agent}), which become clear "hole" blocks, and a shown
// markdown-panel with the framed panel around it, which stays lit too. When the
// window is active again the overlay closes. Nothing is written to layout or
// theme files, and nothing outlives a crash (the overlay isn't kept).
//
// Copies of this mod play three parts, by props().part:
//   (none)  the host, placed invisibly in a layout; watches focus
//   "tint"  a dark block in the overlay
//   "hole"  a clear block in the overlay, over a terminal area
import { View, div } from "gpui-kit";
import { props, layout, layoutOptions, shared, setShared, openOverlay, closeOverlay, window as herdrWindow } from "herdr";

const TINT = "#000000b9"; // black at ~73% (brightness 27.5%): raise the alpha to darken more
const OPEN = "focus-dim.veil"; // shared: the open veil's overlay id, so a reloaded mod can close an orphan

// Module scope is shared by every copy, so a rebuilt host still knows the veil.
let veil = null;

const block = (part, extra = {}) => ({ type: "block", ...extra, content: { mod: "focus-dim", props: { part } } });
const tint = (extra) => block("tint", extra);
const spacer = (px) => tint({ size: { px } });
const sizing = (n) => {
  const s = {};
  for (const k of ["size", "min", "max"]) if (n[k] !== undefined) s[k] = n[k];
  return s;
};

const isTerminal = (c) => !!c && (c.tab !== undefined || c.terminal !== undefined || c.agent !== undefined);
const isMarkdown = (c) => c?.mod === "markdown-panel" || c?.mod === "md-review";
const isLit = (c) => isTerminal(c) || isMarkdown(c);

// Does a node show (not hidden, or behind another stack child) a block whose content passes `test`?
function shows(n, test) {
  if (!n || n.hidden) return false;
  if (n.type === "block") return test(n.content);
  if (n.type === "stack") return shows((n.children ?? []).find((ch) => ch.id === n.active), test);
  return (n.children ?? []).some((ch) => shows(ch, test));
}

// An empty clear block: the real view shows through it, undimmed. Markdown gets this rather than a
// live copy like a terminal's: a second markdown-panel would also take the files sent to it and edit
// the same document. So a click there while the window is unfocused only brings Herdr forward.
const clear = (extra) => block("hole", extra);

// A framed container (border or background: a side panel) that shows Markdown and no terminal:
// light it whole, with its header and frame, so it reads as one lit window.
const framesMarkdown = (n) => n.type !== "block" && !!(n.border || n.background)
  && shows(n, isMarkdown) && !shows(n, isTerminal);

// Space inside a node's edge: padding plus any border, as [top/bottom, left/right].
function inset(n) {
  const p = n.padding ?? 0;
  const [v, h] = Array.isArray(p) ? p : [p, p];
  const b = n.border?.width ?? 0;
  return [v + b, h + b];
}

// Mirror one node. Subtrees without terminals collapse to one tint block of
// the same size; terminal blocks become holes; rows/columns on the way are
// rebuilt with their gaps, dividers and padding as explicit tint spacers.
function mirror(n) {
  if (!shows(n, isLit)) return tint(sizing(n));
  if (framesMarkdown(n)) return clear(sizing(n));
  if (n.type === "block") {
    if (isMarkdown(n.content)) return clear(sizing(n));
    const [v, h] = inset(n);
    // The hole shows the block's own terminals, live: a click there reaches the pane under it
    // (and focuses it), where an empty hole would eat it while the window comes forward.
    const hole = { type: "block", size: { weight: 1 }, content: n.content };
    return v || h ? pad(hole, v, h, sizing(n)) : { ...hole, ...sizing(n) };
  }
  // A stack showing terminals: mirror just its shown child (its header strip, if
  // any, isn't measured, so it stays undimmed).
  if (n.type === "stack") {
    const shown = n.children.find((ch) => ch.id === n.active);
    return { ...mirror(shown), ...sizing(n) };
  }
  const between = (n.gap ?? 0) + (n.divider?.width ?? 0);
  const kids = [];
  for (const ch of (n.children ?? []).filter((ch) => !ch.hidden)) {
    if (kids.length && between) kids.push(spacer(between));
    kids.push(mirror(ch));
  }
  const inner = { type: n.type, gap: 0, resizable: false, children: kids };
  const [v, h] = inset(n);
  return v || h ? pad({ ...inner, size: { weight: 1 } }, v, h, sizing(n)) : { ...inner, ...sizing(n) };
}

// Wrap a node in tint bands: v px above and below, h px left and right.
function pad(node, v, h, outerSizing) {
  const row = { type: "row", gap: 0, resizable: false, size: { weight: 1 },
    children: [...(h ? [spacer(h)] : []), node, ...(h ? [spacer(h)] : [])] };
  return { type: "column", gap: 0, resizable: false, ...outerSizing,
    children: [...(v ? [spacer(v)] : []), row, ...(v ? [spacer(v)] : [])] };
}

// layout() is the layout as written plus clicks: options' `set` patches are not in it (AGENTS.md,
// Layout options). A layout whose option shows a block hidden in the file (BladeRunner-2099's
// bottom usage strip) would mirror without it, the hole's live terminal taller than the real one:
// the two then resize the terminal back and forth and the hole covers the block. So apply the
// selected options' patches to a copy first. Only the geometry fields; content is never patched.
const GEOMETRY = ["hidden", "size", "min", "max", "gap", "padding", "divider", "border"];
function withOptions(tree) {
  const options = tree?.options;
  if (!options || typeof options !== "object") return tree;
  const chosen = layoutOptions() ?? {};
  const copy = JSON.parse(JSON.stringify(tree));
  const byId = new Map();
  const index = (n) => { if (n?.id) byId.set(n.id, n); for (const ch of n?.children ?? []) index(ch); };
  index(copy);
  for (const [key, opt] of Object.entries(options)) {
    if (!opt?.set) continue;
    const v = chosen[key] ?? opt.default;
    const patch = opt.set[opt.kind === "switch" ? (v ? "on" : "off") : String(v)];
    for (const [id, fields] of Object.entries(patch ?? {})) {
      const node = byId.get(id);
      if (!node || !fields) continue;
      for (const k of GEOMETRY) if (k in fields) { if (fields[k] === null) delete node[k]; else node[k] = fields[k]; }
    }
  }
  return copy;
}

// Give every generated node a unique id.
function withIds(n, counter = { i: 0 }) {
  n.id = `focus-dim-${counter.i++}`;
  for (const ch of n.children ?? []) withIds(ch, counter);
  return n;
}

export default class FocusDim extends View {
  init(_props, cx) {
    if (props()?.part) return;
    // A reload forgets `veil` but leaves its window open: close that one.
    const stale = shared(OPEN);
    if (stale && !veil) { closeOverlay(stale); setShared(OPEN, null); }
    this.tick();
    cx.timer.every(200, () => this.tick());
  }

  tick() {
    const active = herdrWindow()?.active ?? true;
    if (!active && !veil) this.open();
    else if (active && veil) this.shut();
  }

  open() {
    const tree = withOptions(layout());
    let veilLayout;
    try {
      veilLayout = tree && typeof tree === "object" ? withIds(mirror(tree)) : null;
    } catch { veilLayout = null; }
    // No `key`: a keyed window remembers where it was dropped, and a press on a pane header in
    // a hole drags the veil. A few px of that, remembered, put the holes' terminals beside the
    // real ones for good: a double image. Unkeyed, it always opens at the corner.
    const spec = { kind: "window", frame: "none", width: 1, height: 1, at: { x: 0, y: 0 } };
    // Can't read the layout: fall back to dimming everything.
    veil = veilLayout ? openOverlay({ ...spec, layout: veilLayout }) : openOverlay({ ...spec, mod: "focus-dim", props: { part: "tint" } });
    setShared(OPEN, veil);
  }

  shut() {
    closeOverlay(veil);
    veil = null;
    setShared(OPEN, null);
  }

  async close() {
    if (!props()?.part && veil) this.shut();
  }

  render() {
    const part = props()?.part;
    if (!part) return div();
    // Swallow presses so the click that refocuses the window doesn't drag the overlay.
    return div().id("veil").size_full().when(part === "tint", (el) => el.bg(TINT))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation());
  }
}
