// Offworld console pieces for the `Offworld` layout, chosen by props().part:
//   plate  the housing plate at the top left (and under the macOS window buttons): a
//          Voight-Kampff eye. The pupil dilates and contracts; the replicant eye-shine (the red
//          glint Blade Runner gives every replicant's eyes) glows in its corner.
//   keys   the column of key tiles beside the work area, in the manner of Ron Cobb's semiotic
//          standard for the Nostromo: bold pictograms on colour-coded tiles, each numbered.
//          Amber tiles work the panes, bone ones the side panels, blue the commands. A lit tile
//          is on (zoomed, panel shown); an unlit one is dark with its pictogram in colour.
//          The hazard tile at the foot lights red and strobes while an agent is blocked; it then
//          goes to that agent.
// Fonts: Michroma, VT323 and Share Tech Mono (SIL OFL 1.1) in ./fonts load for the whole layout.
// Icons in ./icons, drawn for this layout.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, run, panes, layout, agents, updates, shared, layoutOptions } from "herdr";
// Local: the palette is palette-nav (Herdr's palette with ctrl+n / ctrl+p), as ctrl+shift+p opens it.
// A press while it's open dismisses it (its heartbeat is fresh): don't open it again.
const openPalette = () => {
  // The layout's "palette" option: Herdr's own palette unless palette-nav is chosen.
  if (layoutOptions().palette !== "palette-nav") { run("app.palette"); return; }
  const alive = shared("palette-nav.alive");
  if (alive && Date.now() - alive.at < 700) run("overlay.close", { id: alive.overlay });
  else run("mod.open", { name: "palette-nav" });
};


const C = { void: "#080a09", glass: "#100f0c", glassOn: "#1c1a12", bezel: "#1a1914", bezelHi: "#2e2c24", bezelLo: "#0e0d0a",
  grid: "#211f19", gridHi: "#3a372d", phosDim: "#8d8670", phos: "#45d67a", pale: "#cbc4ab",
  amber: "#dba02c", amberDim: "#7a5200", red: "#dc3a2d", redBg: "#300604", neonBlue: "#44b1d8", blueDim: "#185f7a",
  hazard: "#c7a424", bone: "#cbc4ab", label: "#8d8670" };
const HEAD = "Michroma";
const MONO = "Share Tech Mono";
const ICON = (name) => `mods/offworld-frame/icons/${name}.svg`;

const PANEL_PX = { files: 368, changes: 368, markdown: 640 };
const showPanel = (id) => {
  run("layout.select", { stack: "panel-body", child: id });
  run("layout.resize", { id: "panel", px: PANEL_PX[id] ?? 368 });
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

export default class OffworldFrame extends View {
  // The Voight-Kampff eye, drawn in circles: sclera, iris, dilating pupil, eye-shine.
  plate() {
    const ring = (d, color, w = 1, fill = null) => div().absolute().w(d).h(d).rounded(d / 2).border(w).border_color(color)
      .when(Boolean(fill), (el) => el.bg(fill)).left((56 - d) / 2).top((56 - d) / 2);
    return v_flex().size_full().items_center().justify_center().gap(7)
      .child(div().relative().w(56).h(56).flex_none()
        .child(ring(56, C.gridHi, 1, C.void))
        .child(ring(46, C.phosDim + "66", 1))
        .child(ring(38, C.phos, 2, C.glassOn))
        // Iris fibres: a few short spokes.
        .children([0, 1, 2, 3, 4, 5].map((i) => div().absolute().w(1).h(5).bg(C.phosDim)
          .left(27.5 + Math.round(13 * Math.sin(i * Math.PI / 3))).top(25.5 - Math.round(13 * Math.cos(i * Math.PI / 3)))))
        // The pupil, centred in a fixed box so it grows from the middle.
        .child(div().absolute().left(14).top(14).w(28).h(28).flex().items_center().justify_center()
          .child(div().w(10).h(10).rounded(14).bg(C.void).border(1).border_color(C.phosDim)
            .loop("width", { from: 7, to: 19, period: 3400, easing: "ease-in-out" })
            .loop("height", { from: 7, to: 19, period: 3400, easing: "ease-in-out" })))
        // Replicant eye-shine.
        .child(div().absolute().left(33).top(17).w(5).h(5).rounded(3).bg(C.red)
          .loop("opacity", { from: 0.35, to: 1, period: 2200 })))
      .child(v_flex().items_center()
        .child(div().font_family(HEAD).text_size(8.5).text_color(C.amber).child("WATCH"))
        .child(div().font_family(MONO).text_size(10.5).text_color(C.label).child("OFFWORLD")));
  }

  keys() {
    const root = layout();
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const focused = panes().find((p) => p.focused);
    const shown = (id) => Boolean(panel && !panel.hidden && body?.active === id);
    const togglePanel = (id) => (shown(id) ? run("layout.hide", { id: "panel" }) : showPanel(id));
    const blocked = agents().find((a) => a.status === "blocked");
    // A tile: pictogram over its number and caption. Lit: the category colour with dark ink.
    const tile = (id, n, icon, caption, color, lit, action, strobe = false) => v_flex().id(id).w(54).h(50).flex_none()
      .items_center().justify_center().gap(2).rounded(6).border(1).border_b(3)
      .border_color(lit ? color : C.bezelLo).bg(lit ? color : C.bezel)
      .cursor_pointer().hover((s) => s.border_color(color))
      .when(strobe, (el) => el.loop("opacity", { from: 0.3, to: 1, period: 480 }))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(svg(ICON(icon)).w(20).h(20).text_color(lit ? C.void : color))
      .child(h_flex().gap(2).items_center()
        .child(div().font_family(MONO).text_size(9).text_color(lit ? C.void : C.label).child(String(n).padStart(2, "0")))
        .child(div().font_family(HEAD).text_size(8).text_color(lit ? C.void : C.label).child(caption)));
    const rule = () => div().w(44).h(0).flex_none().border_t(1).border_color(C.bezelHi);
    const ready = Boolean(updates()?.app?.ready);
    return v_flex().size_full().items_center().py(10).gap(8)
      .child(div().font_family(HEAD).text_size(8.5).text_color(C.label).child("SEMIOTIC"))
      .child(tile("k-split-r", 1, "split-r", "SPLIT", C.amber, true, () => run("pane.split", { direction: "right" })))
      .child(tile("k-split-d", 2, "split-d", "SPLIT", C.amber, true, () => run("pane.split", { direction: "down" })))
      .child(tile("k-zoom", 3, "zoom", focused?.zoomed ? "UNZOOM" : "ZOOM", C.amber, Boolean(focused?.zoomed),
        () => run("pane.zoom", focused ? { pane: focused.pane } : {})))
      .child(rule())
      .child(tile("k-files", 4, "files", "FILES", C.bone, shown("files"), () => togglePanel("files")))
      .child(tile("k-diff", 5, "diff", "DIFF", C.bone, shown("changes"), () => togglePanel("changes")))
      .child(tile("k-md", 6, "md", "MD", C.bone, shown("markdown"), () => togglePanel("markdown")))
      .child(rule())
      .child(tile("k-cmd", 7, "cmd", "CMD", C.neonBlue, false, () => openPalette()))
      .child(tile("k-set", 8, "set", ready ? "SET *" : "SET", C.neonBlue, ready, () => run("app.settings")))
      .child(div().flex_1())
      .child(tile("k-alarm", 9, "hazard", blocked ? "ALERT" : "CLEAR", blocked ? C.red : C.hazard, Boolean(blocked),
        () => { if (blocked?.pane) run("pane.focus", { pane: blocked.pane }); }, Boolean(blocked)));
  }

  render() {
    return props()?.part === "keys" ? this.keys() : this.plate();
  }
}
