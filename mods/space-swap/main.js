// space-swap: shows the space you were in before this one; again swaps back (Ctrl+Shift+Y).
// Two parts:
//   the host, a zero-size float in each own layout (beside focus-dim): notes each change of the
//   shown space, keeping the one before it;
//   opened as an overlay (`mod.open:space-swap`, keys.json global): shows that space, then
//   closes itself. The space it left becomes the previous one, so the key toggles.
// The previous space lives in module scope, shared by every copy (host and overlay alike); it
// starts empty when the app starts, until the first switch.
import { View, div } from "gpui-kit";
import { checking, closeOverlay, props, run, spaces } from "herdr";

let current = null;   // id of the shown space, as last seen
let previous = null;  // id of the one shown before it

const shown = () => spaces().find((s) => s.active)?.id ?? null;

function note() {
  const now = shown();
  if (!now || now === current) return;
  if (current) previous = current;
  current = now;
}

function swap() {
  note();
  if (!previous || previous === current) return;
  // A closed space can't be shown: forget it.
  if (!spaces().some((s) => s.id === previous)) { previous = null; return; }
  run("space.select", { id: previous });
  note();
}

export default class SpaceSwap extends View {
  init(_props, cx) {
    const overlay = props()?.overlay;
    if (overlay) {
      if (!checking()) swap();
      closeOverlay(overlay);
      return;
    }
    if (checking()) return;
    note();
    cx.timer.every(250, () => note());
  }

  render() {
    return div();
  }
}
