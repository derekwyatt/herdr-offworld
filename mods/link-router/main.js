// The image preview window that link.js opens. A Herdr window: drag it anywhere by its
// title or the picture, it stays where dropped and opens there next time.
//   [name   1920 × 1088]   [−] 52% [+]  [Fit] [1:1]  [Open]  [✕]
// It grows with the zoom up to MAX_W × MAX_H; past that, right-drag pans the picture (left-drag
// still moves the window) and the wheel scrolls it (Shift+wheel sideways).
// Keys (it takes the keyboard when it opens): + / = zoom in, - zoom out, 0 fit, 1 actual
// size, arrows pan, Esc or q close. Ctrl+wheel zooms. Zooming keeps the middle in place.
// The pan offset is drawn by this mod (the picture moves inside a clipped viewport), not by a
// scroll area, so a drag can set it directly.

import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, theme, exec, appHome, window } from "herdr";

const MAX_W = 1500, MAX_H = 860, MIN_W = 520;
const STEPS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

const nextStep = (z, dir) => (dir > 0
  ? STEPS.find((s) => s > z + 0.001) ?? STEPS[STEPS.length - 1]
  : [...STEPS].reverse().find((s) => s < z - 0.001) ?? STEPS[0]);

export default class LinkPreview extends View {
  init(_props, cx) {
    this.zoom = null; // null: fit
    this.x = 0; this.y = 0; // pan: the picture's pixel at the viewport's top left
    this.pan = null; // while right-dragging: { mx, my, x, y } at the press
    this.handle = cx.focus_handle();
    // A window doesn't take the keyboard when it opens; this one does, so Esc and the keys work.
    cx.timer.after(30, () => this.handle.focus());
  }

  close() { closeOverlay(props()?.overlay); }

  // The staged copy, in the system's own viewer.
  openExternally() {
    const p = props() ?? {};
    const platform = window()?.platform;
    const file = `${appHome()}/${p.image}`;
    if (platform === "windows") exec("explorer.exe", [file.replaceAll("/", "\\")]).catch(() => {});
    else exec(platform === "macos" ? "open" : "xdg-open", [file]).catch(() => {});
  }

  render() {
    const p = props() ?? {};
    const t = theme();
    if (!p.image) return div();
    const known = Number(p.width) > 0 && Number(p.height) > 0;
    const w = known ? Number(p.width) : 900, h = known ? Number(p.height) : 600;
    const fit = Math.min(1, MAX_W / w, MAX_H / h);
    const z = this.zoom ?? fit;
    const dw = Math.max(1, Math.round(w * z)), dh = Math.max(1, Math.round(h * z));
    const vw = Math.max(MIN_W, Math.min(dw, MAX_W)), vh = Math.min(dh, MAX_H);
    const maxX = Math.max(0, dw - vw), maxY = Math.max(0, dh - vh);
    const clamp = () => {
      this.x = Math.min(Math.max(0, this.x), maxX);
      this.y = Math.min(Math.max(0, this.y), maxY);
    };
    clamp();
    const panTo = (x, y, cx) => { this.x = x; this.y = y; cx.notify(); };
    // A new zoom keeps the picture point under the viewport's middle where it is.
    const set = (zoom, cx) => {
      const nz = zoom ?? fit, cxp = (this.x + Math.min(vw, dw) / 2) / z, cyp = (this.y + Math.min(vh, dh) / 2) / z;
      const nw = Math.round(w * nz), nh = Math.round(h * nz);
      const nvw = Math.max(MIN_W, Math.min(nw, MAX_W)), nvh = Math.min(nh, MAX_H);
      this.x = cxp * nz - Math.min(nvw, nw) / 2; this.y = cyp * nz - Math.min(nvh, nh) / 2;
      this.zoom = zoom; cx.notify();
    };
    const zoomBy = (dir, cx) => set(nextStep(z, dir), cx);
    const endPan = (cx) => { if (this.pan) { this.pan = null; cx.notify(); } };
    const STEP = 80;

    const key = (id, label, action, on = false) => h_flex().id(id).h(24).px(8).flex_none().items_center().justify_center()
      .rounded(4).border(1).border_color(on ? t.accent : t.border).text_size(12)
      .text_color(on ? t.accent : t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => action(cx)).child(label);

    return v_flex().id("preview-root").p(10).gap(8).bg(t.popover).text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        const k = e.key_char ?? e.key;
        if (e.key === "escape" || k === "q") this.close();
        else if (k === "+" || k === "=") zoomBy(1, cx);
        else if (k === "-" || k === "_") zoomBy(-1, cx);
        else if (k === "0") set(null, cx);
        else if (k === "1") set(1, cx);
        else if (e.key === "left") panTo(this.x - STEP, this.y, cx);
        else if (e.key === "right") panTo(this.x + STEP, this.y, cx);
        else if (e.key === "up") panTo(this.x, this.y - STEP, cx);
        else if (e.key === "down") panTo(this.x, this.y + STEP, cx);
      })
      .on_mouse_up("right", (_e, cx) => endPan(cx))
      .child(h_flex().w(vw).h(26).flex_none().gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(13).child(p.name ?? "image"))
        .when(known, (el) => el.child(div().flex_none().pr(6).text_size(12).text_color(t.dim).child(`${w} × ${h}`)))
        .child(key("zoom-out", "−", (cx) => zoomBy(-1, cx)))
        .child(div().w(46).flex_none().text_center().text_size(12).text_color(t.muted).child(`${Math.round(z * 100)}%`))
        .child(key("zoom-in", "+", (cx) => zoomBy(1, cx)))
        .child(key("zoom-fit", "Fit", (cx) => set(null, cx), this.zoom === null))
        .child(key("zoom-100", "1:1", (cx) => set(1, cx), this.zoom === 1))
        .child(key("open-ext", "Open", () => this.openExternally()))
        .child(key("close", "✕", () => this.close())))
      .child(div().id("viewport").relative().w(vw).h(vh).flex_none().overflow_hidden().rounded(4).bg(t.background)
        .when(maxX > 0 || maxY > 0, (el) => (this.pan ? el.cursor_grabbing() : el.cursor_grab()))
        .on_mouse_down("right", (e, cx) => {
          cx.stop_propagation();
          this.pan = { mx: e.position.x, my: e.position.y, x: this.x, y: this.y };
          cx.notify();
        })
        .on_mouse_move((e, cx) => {
          if (!this.pan) return;
          panTo(this.pan.x - (e.position.x - this.pan.mx), this.pan.y - (e.position.y - this.pan.my), cx);
        })
        .on_mouse_up("right", (_e, cx) => endPan(cx))
        // A release outside the viewport never reaches it: stop panning once the pointer leaves.
        .on_hover((hovered, cx) => { if (!hovered) endPan(cx); })
        .on_scroll_wheel((e, cx) => {
          cx.stop_propagation();
          if (e.modifiers.control) {
            if (Math.abs(e.delta.y) >= 1) zoomBy(e.delta.y > 0 ? 1 : -1, cx);
            return;
          }
          const dx = e.modifiers.shift ? e.delta.y : e.delta.x, dy = e.modifiers.shift ? 0 : e.delta.y;
          panTo(this.x - dx, this.y - dy, cx);
        })
        .child(image(p.image).absolute().w(dw).h(dh)
          .left(dw <= vw ? Math.round((vw - dw) / 2) : -Math.round(this.x))
          .top(dh <= vh ? Math.round((vh - dh) / 2) : -Math.round(this.y))))
      .child(div().text_size(11).text_color(t.dim)
        .child("Left-drag moves · right-drag or arrows pan · + − zoom · 0 fit · 1 actual size · Ctrl+wheel zoom · Esc close"));
  }
}
