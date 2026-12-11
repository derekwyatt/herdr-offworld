// Dragging tabs to reorder them within their space. The same file in every themed tab bar
// (bladerunner-, bladerunner2-, bladerunner2050-, offworld-, romulus-header, bridge-tabs,
// prometheus-glyphs, vk-console): change every copy.
//
// Press a tab and move it: it follows the pointer along the bar, the tabs it passes step aside,
// and it lands where it is let go. A press that doesn't move selects the tab; a double press
// renames it.
//
// The view calls `arrange(tabs)` on its space's tabs, and on each tab `press(c, tabs, e, cx)` from
// its left press, `see(c.id, e)` from its own window mouse move (that is how each tab's box is
// learned: tabs are as wide as their names) and `place(el, c.id)` last. The tab row calls `move`
// and `release` from its window mouse handlers.
import { run, settings } from "herdr";

const SLOP = 4; // how far a press moves (script px) before it is a drag rather than a click
// Event positions and boxes are window px; dividing by the zoom gives the px the script writes.
const zoom = () => Number(settings()?.zoom) || 1;

export class TabDrag {
  // gap: the space between two tabs in the row, in script px.
  constructor(gap) {
    this.gap = gap;
    this.drag = null;
    this.pending = null; // after a drop: the order to show until Herdr's shows it
  }

  // After a drop, the tabs in the new order until the space's own order catches up.
  arrange(tabs) {
    const p = this.pending;
    if (!p) return tabs;
    const ids = tabs.map((c) => c.id);
    if (ids.join() === p.ids.join() || ids.length !== p.ids.length || ids.some((id) => !p.ids.includes(id))) {
      this.pending = null;
      return tabs;
    }
    return [...tabs].sort((a, b) => p.ids.indexOf(a.id) - p.ids.indexOf(b.id));
  }

  press(c, tabs, e, cx) {
    cx.stop_propagation();
    this.pending = null;
    if (e.click_count === 2) { this.drag = null; run("tab.rename", { id: c.id }); return; }
    this.drag = { id: c.id, ids: tabs.map((x) => x.id), startX: e.position.x, rects: {}, live: false, dx: 0, to: -1 };
  }

  // A tab's box, while a press waits to become a drag. Kept as it was before anything moved.
  see(id, e) {
    const d = this.drag;
    if (!d || d.live || !e.bounds) return;
    d.rects[id] = { x: e.bounds.x, w: e.bounds.width };
  }

  move(e, cx) {
    const d = this.drag;
    if (!d) return;
    // Released outside the window, where no release reaches us.
    if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; }
    const z = zoom();
    if (!d.live) {
      if (Math.abs(e.position.x - d.startX) / z < SLOP) return;
      // A lone tab has nothing to move past, and every tab's box must be known first.
      if (d.ids.length < 2 || d.ids.some((id) => !d.rects[id])) return;
      d.from = d.ids.indexOf(d.id);
      if (d.from === -1) { this.drag = null; return; }
      d.live = true;
    }
    const me = d.rects[d.id];
    const first = d.rects[d.ids[0]], last = d.rects[d.ids[d.ids.length - 1]];
    // The dragged tab's left edge, kept within the run of tabs.
    const x = Math.min(Math.max(me.x + e.position.x - d.startX, first.x), last.x + last.w - me.w);
    // It passes a tab to its left once its left edge is left of that tab's middle, and one to its
    // right once its right edge is right of that tab's middle.
    let to = 0;
    d.ids.forEach((id, k) => {
      const r = d.rects[id], middle = r.x + r.w / 2;
      if (k < d.from ? x >= middle : k > d.from && x + me.w > middle) to++;
    });
    const dx = (x - me.x) / z;
    if (to === d.to && Math.abs(dx - d.dx) < 0.5) return;
    d.to = to; d.dx = dx;
    cx.notify();
  }

  release(cx) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (!d.live) { run("tab.select", { id: d.id }); return; }
    if (d.to !== d.from) {
      const ids = d.ids.filter((id) => id !== d.id);
      ids.splice(d.to, 0, d.id);
      run("tab.move", { id: d.id, index: d.to + 1 });
      const pending = { ids };
      this.pending = pending;
      cx.timer.after(1500, (later) => { if (this.pending === pending) { this.pending = null; later.notify(); } });
    }
    cx.notify();
  }

  live() { return Boolean(this.drag?.live); }

  dragged(id) { return Boolean(this.drag?.live && this.drag.id === id); }

  // How far a tab sits from its own place while a drag is on, in script px.
  shift(id) {
    const d = this.drag;
    if (!d?.live) return 0;
    if (id === d.id) return d.dx;
    const k = d.ids.indexOf(id);
    const step = d.rects[d.id].w / zoom() + this.gap;
    if (k > d.from && k <= d.to) return -step;
    if (k < d.from && k >= d.to) return step;
    return 0;
  }

  // A tab drawn where the drag has it: the dragged one under the pointer, the others stepped aside.
  place(el, id) {
    if (!this.live()) return el;
    const shift = this.shift(id);
    if (this.dragged(id)) return el.relative().left(shift).opacity(0.8).cursor_grabbing();
    return shift ? el.relative().left(shift) : el;
  }
}
