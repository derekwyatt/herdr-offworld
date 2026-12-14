// claude-restart: after Claude Code updates itself, restarts every out-of-date instance on its
// own session, each one as soon as it is idle. "Restart all" (claude-restart.restartall) does the
// same for every running instance whatever its version: here a network hiccup at start can leave
// sessions unable to reach claude.ai until they're restarted (2026-12-09).
//
// A floating pill (a layout's root `floating` block) that renders nothing until some running
// Claude Code is older than the installed one. Then it shows "⟳ Claude 2.1.332 · restart 7";
// a click arms every out-of-date instance, and the pill counts them down. Palette entries do
// the same (claude-restart.arm / claude-restart.cancel).
//
// An armed instance restarts when Herdr calls it idle: "done" waits until someone has looked
// at it, working and blocked wait, and the one you're focused on waits while the Herdr window
// is active. helper.sh does the restart in the instance's own terminal (stop it, then
// `cd <folder> && claude --resume <session> <its flags>` at the shell prompt). It refuses while
// the prompt box holds a draft or shows a dialog; those are retried every 30 seconds.
// The armed list survives a Herdr restart (localStorage).
//
// After a reboot it brings back the sessions that were running: the helper records which
// terminal runs which session on every scan, and after a reboot the pill shows "relaunch 12".
// A click types `cd <folder> && claude --resume <session> --remote-control` into each of those
// terminals (their shells come back at the same addresses); its ✕ forgets them. Palette entries:
// claude-restart.relaunch / claude-restart.forget.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, appHome, checking, exec, layoutOptions, machines, nextCommand, notify, panes, props, setShared, shared, spaces, theme, window as herdrWindow } from "herdr";

const SCAN_MS = 60_000;      // how often to look for out-of-date instances
const TICK_MS = 2_000;       // how often to check armed instances for idle
const RETRY_MS = 30_000;     // after a draft or a dialog
const STORE = "claude-restart.armed";
const STORE_ANY = "claude-restart.any"; // armed by "restart all": restarted even when current

// The agents run in WSL when the window runs on Windows (see AGENTS.local.md): run the helper
// there. The WSL machine is looked up, never named. Elsewhere (a Mac) it runs right here.
const windowsHome = /^[A-Za-z]:[\\/]/.test(appHome());
const machine = () => {
  if (!windowsHome) return null;
  const sp = spaces();
  return sp.find((s) => s.active)?.machine ?? sp.find((s) => s.machine)?.machine
    ?? (machines() ?? []).find((m) => m.name && !m.temporary)?.name ?? null;
};
const posixPath = (path) => {
  const s = path.replaceAll("\\", "/"), m = /^([A-Za-z]):\/(.*)$/.exec(s);
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2]}` : s;
};
// The core's PATH lacks ~/.local/bin, where claude and hc live.
const withUserPath = (args) => ["-c", 'PATH="$HOME/.local/bin:$HOME/bin:$PATH"; export PATH; exec sh "$@"', "sh", ...args];

async function helper(args, timeout) {
  const on = machine();
  const r = await exec("sh", withUserPath([posixPath(`${appHome()}/mods/claude-restart/helper.sh`), ...args]), on ? { on, timeout } : { timeout });
  return { on, ...JSON.parse(r.stdout) };
}
// hc's bare "t26" <-> agents()' "voight-kampff/t26".
const full = (on, t) => (on ? `${on}/${t}` : t);
const bare = (address) => address.slice(address.indexOf("/") + 1);

// Module scope: shared by every copy (each layout floats its own), so a layout switch keeps it.
const state = {
  installed: null,
  outdated: [],          // full addresses of instances older than `installed`
  armed: new Set(load()),
  any: new Set(load(STORE_ANY)), // armed instances to restart whatever their version
  running: [],           // full addresses of every running instance (last scan)
  busy: new Set(),       // restarts in flight
  later: new Map(),      // address -> time before which not to retry
  drafts: new Set(),     // waiting on a draft or a dialog
  failed: new Map(),     // address -> { command, where }: stopped but not started again
  restarted: 0,          // this round, for the closing toast
  relaunch: [],          // full addresses of terminals whose session from before the reboot can come back
  launching: new Set(),  // relaunches in flight
};
let driver = null;       // the copy that runs the loop
let scanning = false;

function load(key = STORE) {
  try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify([...state.armed]));
    localStorage.setItem(STORE_ANY, JSON.stringify([...state.any]));
  } catch { /* per-viewer convenience */ }
}

async function scan() {
  if (scanning) return;
  scanning = true;
  try {
    const r = await helper(["scan"], 30_000);
    state.installed = r.installed;
    state.relaunch = (r.relaunch ?? []).map((i) => full(r.on, i.t));
    state.outdated = (r.instances ?? []).filter((i) => r.installed && i.version !== r.installed).map((i) => full(r.on, i.t));
    state.running = (r.instances ?? []).map((i) => full(r.on, i.t));
    // Each instance's model ("Opus 5.5"), for the layouts that name agents by it (the Nexus
    // numbers in VoightKampff and Offworld).
    const models = Object.fromEntries((r.instances ?? []).filter((i) => i.model).map((i) => [full(r.on, i.t), i.model]));
    if (JSON.stringify(shared("claude.models") ?? {}) !== JSON.stringify(models)) setShared("claude.models", models);
    // For the agents lists (RETIRE / RECYCLE sections, RETIRE pills). Setting re-renders every
    // mod, so only on a change.
    const was = shared("claude-restart.outdated") ?? [];
    if (was.length !== state.outdated.length || was.some((t, i) => t !== state.outdated[i])) setShared("claude-restart.outdated", state.outdated);
    // A failed restart whose terminal runs Claude again (resumed by hand) is settled.
    for (const t of [...state.failed.keys()]) if ((r.instances ?? []).some((i) => full(r.on, i.t) === t)) state.failed.delete(t);
    // An armed instance that is no longer out of date (restarted by hand, or closed) is done;
    // one armed by "restart all" stays until it restarts or stops running.
    for (const t of [...state.armed]) {
      if (state.busy.has(t)) continue;
      if (state.any.has(t) ? !state.running.includes(t) : !state.outdated.includes(t)) drop(t);
    }
    save();
  } catch (e) {
    console.log("claude-restart scan failed:", String(e?.message ?? e));
  } finally {
    scanning = false;
  }
}

function drop(t) {
  state.armed.delete(t);
  state.any.delete(t);
  state.drafts.delete(t);
  state.later.delete(t);
}

function arm() {
  for (const t of state.outdated) state.armed.add(t);
  state.restarted = 0;
  save();
}

// Every running instance, whatever its version.
function armAll() {
  for (const t of state.running) { state.armed.add(t); state.any.add(t); }
  state.restarted = 0;
  save();
}

function cancel() {
  state.armed.clear();
  state.any.clear();
  state.drafts.clear();
  state.later.clear();
  save();
}

function finishRound() {
  if (state.armed.size || state.busy.size || !state.restarted) return;
  notify({ title: "Claude Code restarted", body: `${state.restarted} instance${state.restarted === 1 ? "" : "s"} restarted, now on ${state.installed}.`, level: "success", timeout: 6000 });
  state.restarted = 0;
}

// Where an agent lives, for a notification: "hardware / Claude Code".
const whereIs = (t) => {
  const a = agents().find((x) => x.address === t);
  return a ? [a.space_name, a.tab_name].filter(Boolean).join(" / ") || t : t;
};

// A restart that stopped Claude but couldn't start it again (or couldn't stop it): say so, with
// the command that brings the session back, rather than dropping it quietly.
function failed(t, where, r) {
  const why = { "resume-failed": "It stopped but didn't start again", "send-failed": "The resume command couldn't be typed",
    "would-not-stop": "It wouldn't stop", "no-shell": "It isn't running under a shell" }[r.reason] ?? r.reason;
  if (r.command) state.failed.set(t, { command: r.command, where });
  notify({ title: `Claude Code in ${where} didn't restart`, level: "error",
    body: r.command ? `${why}. Click to try again.` : `${why}.`,
    ...(r.command ? { action: { name: "claude-restart.retry" } } : {}) });
}

// Type each failed restart's command again (the pill's retry, or the notification's click).
async function retry() {
  for (const [t, f] of [...state.failed]) {
    if (state.busy.has(t)) continue;
    state.busy.add(t);
    try {
      const r = await helper(["resume", bare(t), f.command], 60_000);
      if (r.ok || r.reason === "gone") state.failed.delete(t);
      else failed(t, f.where, r);
    } catch (e) {
      console.log("claude-restart retry failed:", t, String(e?.message ?? e));
    } finally {
      state.busy.delete(t);
    }
  }
  await scan();
}

// Where a terminal lives, for a notification: its space's name (a shell isn't in agents()).
const spaceOf = (t) => {
  const tab = panes().find((p) => p.terminal === t)?.tab;
  return spaces().find((s) => s.tabs.some((x) => x.id === tab))?.name ?? t;
};

// Bring back every session from before the reboot, all at once, then say how it went.
async function relaunchAll() {
  const todo = state.relaunch.filter((t) => !state.launching.has(t));
  if (!todo.length) return;
  for (const t of todo) state.launching.add(t);
  let ok = 0;
  await Promise.all(todo.map(async (t) => {
    const where = spaceOf(t);
    try {
      const r = await helper(["relaunch", bare(t)], 60_000);
      if (r.ok) ok++;
      else if (r.command) failed(t, where, r);
    } catch (e) {
      notify({ title: `Claude Code in ${where} may not have started`, level: "warning",
        body: `The relaunch didn't report back (${String(e?.message ?? e)}). ~/.cache/claude-restart/log.jsonl has what was tried.` });
    } finally {
      state.launching.delete(t);
    }
  }));
  await scan();
  if (ok) notify({ title: "Claude Code relaunched", body: `${ok} session${ok === 1 ? "" : "s"} resumed, with Remote Control.`, level: "success", timeout: 6000 });
}

async function forget() {
  state.relaunch = [];
  try { await helper(["forget"], 15_000); } catch (e) { console.log("claude-restart forget failed:", String(e?.message ?? e)); }
}

async function restart(t) {
  state.busy.add(t);
  const where = whereIs(t);
  try {
    // Stopping can take ~30 s and starting is checked for up to 40 s (helper.sh).
    const r = await helper(["restart", bare(t), ...(state.any.has(t) ? ["--any"] : [])], 120_000);
    if (r.ok) {
      state.restarted++;
      drop(t);
    } else if (r.reason === "draft" || r.reason === "no-prompt") {
      state.drafts.add(t);
      state.later.set(t, Date.now() + RETRY_MS);
    } else if (r.reason === "busy") {
      // It started working between Herdr's report and the helper's check: wait for idle again.
    } else if (r.reason === "current" || r.reason === "not-running" || r.reason === "no-session") {
      drop(t); // nothing to do
    } else {
      drop(t);
      failed(t, where, r);
    }
  } catch (e) {
    // No answer: it may have stopped Claude part-way. Don't try again blind; say so.
    drop(t);
    notify({ title: `Claude Code in ${where} may not have restarted`, level: "warning", timeout: 0,
      body: `The restart didn't report back (${String(e?.message ?? e)}). Check that terminal; ~/.cache/claude-restart/log.jsonl has what was tried.` });
  } finally {
    state.busy.delete(t);
    save();
  }
}

// Start a restart for every armed instance that's idle now.
function tick() {
  if (!state.armed.size) return false;
  const list = agents();
  const windowActive = herdrWindow()?.active ?? true;
  const now = Date.now();
  let started = false;
  for (const t of state.armed) {
    if (state.busy.has(t) || (state.later.get(t) ?? 0) > now) continue;
    const a = list.find((x) => x.address === t);
    if (!a || a.status !== "idle") continue;       // done = not seen yet; working; blocked
    if (a.focused && windowActive) continue;       // you may be about to type in it
    started = true;
    restart(t).then(async () => { await scan(); finishRound(); });
  }
  return started;
}

// The pill's look, from the layout's `props: { look }`, each after that layout's title bars:
// a large angular tag: square corners, a steady edge, and inside it a neon outline with heavy
// end caps and a fill that pulse behind steady text.
// No look: the theme's accent on its background. `alarm`: a failed restart's color.
const LOOKS = {
  // BladeRunner-2019: the neon pink title sign, pink on near-black.
  bladerunner: { bg: "#12030a", edge: "#c8306f", glow: "#ff3b8f", text: "#ff8fc0", dim: "#c8306f", alarm: "#ff3b6b" },
  // BladeRunner-2049: sodium-haze orange on night, Barlow.
  bladerunner2: { bg: "#050403", edge: "#ff8a2a", glow: "#ffb15c", text: "#ffb15c", dim: "#8f877b", font: "Barlow", alarm: "#ff4a3a" },
  // BladeRunner-2050: the teal HUD, ice text, Share Tech Mono.
  bladerunner2050: { bg: "#020a0c", edge: "#17616b", glow: "#5fe3ea", text: "#d2fcff", dim: "#3f9aa4", font: "Share Tech Mono", alarm: "#f4d23c" },
  // VoightKampff: the machine's gunmetal, amber lamps, IBM Plex Mono; the red eyepiece is the alarm.
  vk: { bg: "#111315", edge: "#33383d", glow: "#ffa63d", text: "#e8e2d4", dim: "#a59f92", font: "IBM Plex Mono", alarm: "#ff3b2f" },
  // BladeRunner-2099: shadow and sun, cream Big Shoulders; red alarm.
  bladerunner2099: { bg: "#15100c", edge: "#4a3a2a", glow: "#ffb23e", text: "#f1e6c8", dim: "#b8a684", font: "Big Shoulders", alarm: "#ff4a36" },
  // Prometheus: holographic cyan on dark glass, Jura; magenta alarm.
  prometheus: { bg: "#060b12", edge: "#2a6276", glow: "#7fe9ff", text: "#dff9ff", dim: "#8aa3ad", font: "Jura", alarm: "#ff3fb4" },
  // Offworld: green phosphor on black glass, red alarm.
  offworld: { bg: "#020403", edge: "#3a372d", glow: "#41ff7e", text: "#e9e1c6", dim: "#8d8670", font: "Share Tech Mono", alarm: "#ff2b1c" },
  // Romulus: amber on the dark screen.
  romulus: { bg: "#0a0906", edge: "#6b5520", glow: "#f2c14e", text: "#f2c14e", dim: "#c9a447", font: "Barlow Semi Condensed", alarm: "#ff8a70" },
  // Bridge: an LCARS block, black Antonio on orange; its glow is the peach.
  bridge: { bg: "#ff9966", edge: "#ff9966", glow: "#ffcc99", text: "#000000", dim: "#000000", font: "Antonio", solid: true, alarm: "#ff5544" },
};
const ahex = (hex, a) => hex.slice(0, 7) + Math.round(a * 255).toString(16).padStart(2, "0");
// `over` laid on `base` at `a`, as one opaque color: a hover fill that hides what's beneath.
const mix = (base, over, a) => {
  const ch = (hex, i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(ch(base, i) * (1 - a) + ch(over, i) * a).toString(16).padStart(2, "0")).join("");
};
// The pill's fill is always opaque: a theme color with alpha drops it.
const solidHex = (c) => (/^#[0-9a-f]{6}/i.test(c ?? "") ? c.slice(0, 7) : c);
const lookOf = (t) => LOOKS[props()?.look] ?? { bg: solidHex(t.background), edge: t.border, glow: solidHex(t.accent), text: t.foreground, dim: t.muted };
const PULSE = { from: 0.1, to: 1, period: 1100 };
// A layout can switch it off with a `claude_restart` option (Prometheus has one): then it neither scans
// nor shows. Layouts without the option keep it on.
const enabled = () => layoutOptions().claude_restart !== false;
const PULSE_SLOW = { from: 0.35, to: 0.9, period: 2600 };

export default class ClaudeRestart extends View {
  init(_props, cx) {
    if (checking()) return;
    driver = this;
    // The loop: scan now and every minute; check armed instances every two seconds.
    cx.spawn(async (cx) => {
      let lastScan = 0;
      for (;;) {
        if (!driver) driver = this;
        if (driver === this && enabled()) {
          // Scans pause while the window is hidden, unless restarts are waiting (away is the
          // best time for them).
          const visible = herdrWindow()?.visible !== false;
          if (Date.now() - lastScan >= SCAN_MS && (visible || state.armed.size)) { lastScan = Date.now(); await scan(); }
          tick();
        }
        cx.notify();
        await cx.sleep(TICK_MS);
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "arm") { await scan(); arm(); tick(); }
        else if (c === "restartall") { await scan(); armAll(); tick(); }
        else if (c === "cancel") cancel();
        else if (c === "retry") await retry();
        else if (c === "scan") await scan();
        else if (c === "relaunch") { await scan(); await relaunchAll(); }
        else if (c === "forget") await forget();
        cx.notify();
      }
    });
  }

  close() {
    if (driver === this) driver = null;
  }

  // A failed restart: the pill turns to an alarm (the look's alert color), and a click retries.
  failedPill(L) {
    const n = state.failed.size;
    const alarm = L.alarm ?? "#ff3b3b";
    const pillEl = div().id("claude-restart").relative().bg(L.bg).border(2).border_color(alarm).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .hover((s) => s.bg(mix(L.bg, alarm, 0.25)))
      .tooltip([...state.failed.values()].map((f) => f.where).join(", "))
      .on_click((_e, cx) => { retry(); cx.notify(); })
      .child(div().absolute().top(0).left(0).size_full().border(2).border_l(6).border_r(6).border_color(alarm)
        .bg(ahex(alarm, 0.22)).loop("opacity", PULSE))
      .child(h_flex().relative().h(40).px(22).gap(10).items_center().text_size(17).font_weight(700).text_color(L.solid ? "#000000" : alarm)
        .when(Boolean(L.font), (el) => el.font_family(L.font))
        .child(svg("mods/claude-restart/rotate.svg").size(17).flex_none())
        .child(`${n} DIDN'T RESTART · RETRY`))
      .on_size_change((size, cx) => { const w = Math.round(size.width); if (w !== this.pillW) { this.pillW = w; cx.notify(); } });
    return this.hang(pillEl);
  }

  // After a reboot: "⟳ Claude · relaunch 12" (✕ forgets them), then "relaunching 12".
  relaunchPill(L) {
    const n = state.relaunch.length, going = state.launching.size;
    if (!n && !going) return div();
    const up = (x) => (props()?.look ? x.toUpperCase() : x);
    const ready = !going;
    const neon = div().absolute().top(0).left(0).size_full()
      .border(2).border_l(6).border_r(6).border_color(L.glow).bg(ahex(L.glow, L.solid ? 0.9 : 0.22))
      .loop("opacity", ready ? PULSE : PULSE_SLOW);
    const body = h_flex().relative().h(40).px(22).gap(10).items_center().text_size(17).font_weight(700)
      .text_color(L.text)
      .when(Boolean(L.font), (el) => el.font_family(L.font))
      .child(svg("mods/claude-restart/rotate.svg").size(17).flex_none().text_color(L.solid ? L.text : L.glow))
      .child(up(ready ? `Claude · relaunch ${n}` : `relaunching ${going}`))
      .when(ready, (el) => el.child(div().id("claude-relaunch-forget").px(4).text_color(L.dim)
        .hover((s) => s.text_color(L.text))
        .on_click((_e, cx) => { cx.stop_propagation(); forget(); cx.notify(); })
        .tooltip("Don't relaunch them")
        .child("✕")));
    const pillEl = div().id("claude-restart").relative().bg(L.bg).border(2).border_color(L.edge)
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(ready, (el) => el.hover((s) => s.bg(L.solid ? L.glow : mix(L.bg, L.glow, 0.25)))
        .tooltip(`Resume the Claude Code sessions that ran before the reboot, each in its own terminal, with Remote Control: ${state.relaunch.map(spaceOf).join(", ")}`)
        .on_click((_e, cx) => { relaunchAll(); cx.notify(); }))
      .child(neon)
      .child(body)
      .on_size_change((size, cx) => { const w = Math.round(size.width); if (w !== this.pillW) { this.pillW = w; cx.notify(); } });
    return this.hang(pillEl);
  }

  // Herdr frames a floating block (rounded, padded) around its content, which would round off
  // the tag: so the float's own content is zero-size (no frame is drawn), and the pill hangs
  // from it, centred on the float's spot.
  hang(pillEl) {
    return div().id("cr-host").relative().w(0).h(0)
      .child(div().absolute().top(0).left(-(this.pillW ?? 0) / 2).child(pillEl));
  }

  render() {
    if (!enabled()) return div();
    const n = state.outdated.length, waiting = state.armed.size;
    if (state.failed.size && !state.busy.size && !state.launching.size) return this.failedPill(lookOf(theme()));
    if (!state.installed || (!n && !waiting && !state.busy.size)) return this.relaunchPill(lookOf(theme()));
    const L = lookOf(theme());
    const ready = !waiting && !state.busy.size;
    const up = (x) => (props()?.look ? x.toUpperCase() : x);
    const drafts = [...state.drafts].filter((x) => state.armed.has(x)).length;
    const label = ready
      ? `Claude ${state.installed} · restart ${n}`
      : (state.busy.size
        ? `restarting ${state.busy.size}${waiting - state.busy.size > 0 ? ` · ${waiting - state.busy.size} waiting` : ""}`
        : `${waiting} waiting for idle`) + (drafts ? ` · ${drafts} with a draft` : "");
    // Behind the text: the outline and a faint fill, pulsing (slower while it waits).
    const neon = div().absolute().top(0).left(0).size_full()
      .border(2).border_l(6).border_r(6).border_color(L.glow).bg(ahex(L.glow, L.solid ? 0.9 : 0.22))
      .loop("opacity", ready ? PULSE : PULSE_SLOW);
    const body = h_flex().relative().h(40).px(22).gap(10).items_center().text_size(17).font_weight(700)
      .text_color(L.text)
      .when(Boolean(L.font), (el) => el.font_family(L.font))
      // An icon, not the ⟳ glyph: the glyph sits low in its font, an svg centres in the row.
      .child(svg("mods/claude-restart/rotate.svg").size(17).flex_none().text_color(L.solid ? L.text : L.glow))
      .child(up(label))
      .when(!ready, (el) => el.child(div().id("claude-restart-cancel").px(4).text_color(L.dim)
        .hover((s) => s.text_color(L.text))
        .on_click((_e, cx) => { cancel(); cx.notify(); })
        .tooltip("Cancel the waiting restarts")
        .child("✕")));
    const pillEl = div().id("claude-restart").relative().bg(L.bg).border(2).border_color(L.edge)
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(ready, (el) => el.hover((s) => s.bg(L.solid ? L.glow : mix(L.bg, L.glow, 0.25)))
        .tooltip("Restart each out-of-date Claude Code once it's idle")
        .on_click((_e, cx) => { arm(); tick(); cx.notify(); }))
      .child(neon)
      .child(body)
      .on_size_change((size, cx) => { const w = Math.round(size.width); if (w !== this.pillW) { this.pillW = w; cx.notify(); } });
    return this.hang(pillEl);
  }
}
