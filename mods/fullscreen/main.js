// Fullscreen: one key (F11, keys.json global) gives the whole window to the terminal and back.
// It hides everything beside the path from the layout's root down to the terminal block (the
// one whose content is the active tab): bars, sidebars, side panels, status rows. If the tab is
// split, it also zooms the focused pane. Pressing it again shows exactly what it hid and undoes
// the zoom. Works in any layout that floats this mod at its root (it renders nothing).
// What it hid is kept per layout in shared state, so a restart or a layout switch while
// fullscreen still restores correctly.

import { View, div } from "gpui-kit";
import { layout, run, shared, setShared, panes, nextCommand } from "herdr";

const KEY = "fullscreen.state"; // { [layout name]: { hidden: [node ids], zoomed: pane id | null } }

// The chain of nodes from the root down to the terminal block.
function termPath(node, path = []) {
  if (!node) return null;
  const here = [...path, node];
  if (node.content?.tab || (node.type === "block" && node.id === "main")) return here;
  if (node.type === "stack") return null; // a stack shows one child; its others aren't beside the terminal
  for (const child of node.children ?? []) {
    const found = termPath(child, here);
    if (found) return found;
  }
  return null;
}

const states = () => shared(KEY) ?? {};
const save = (name, value) => {
  const all = { ...states() };
  if (value) all[name] = value; else delete all[name];
  setShared(KEY, all);
};

function enter(name) {
  const path = termPath(layout());
  if (!path) return;
  const hidden = [];
  for (let i = 0; i < path.length - 1; i++) {
    for (const child of path[i].children ?? []) {
      if (child !== path[i + 1] && child.id && !child.hidden) hidden.push(child.id);
    }
  }
  // Hide first, record after: a node that refuses stays out of the list.
  hidden.forEach((id) => run("layout.hide", { id }));
  const focused = panes().find((p) => p.focused);
  const split = focused && panes().filter((p) => p.tab === focused.tab).length > 1;
  let zoomed = null;
  if (split && !focused.zoomed) { run("pane.zoom", { pane: focused.pane }); zoomed = focused.pane; }
  save(name, { hidden, zoomed });
}

function leave(name, state) {
  (state.hidden ?? []).forEach((id) => run("layout.show", { id }));
  if (state.zoomed && panes().find((p) => p.pane === state.zoomed)?.zoomed) run("pane.zoom", { pane: state.zoomed });
  save(name, null);
}

export default class Fullscreen extends View {
  init(_props, cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command !== "toggle") continue;
        const name = shared("layout");
        if (!name) continue;
        const state = states()[name];
        if (state) leave(name, state); else enter(name);
        cx.notify();
      }
    });
  }

  render() { return div(); }
}
