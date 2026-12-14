// Questions: what Claude Code asked in passing, kept until you answer.
//
// Claude often ends a turn with a question that doesn't stop the work ("want me to also...?",
// "which one do you prefer?"). They scroll away. `capture.py` (a Claude Code Stop hook, see its
// header) writes each one to ~/.cache/herdr-questions/asked.jsonl; this mod lists the open ones,
// under a heading for each space, its tabs together beneath it. A click on a heading goes to
// that space or agent; ✓ marks a question answered (kept under "answered", where it can be
// reopened).
//
// Answers can be noticed too (the footer's "auto-answer" switch, off until turned on): after
// each turn the hook has Claude Haiku read what you typed since, and writes the questions you
// answered to answered.jsonl with your answer in a few words. Those move to "answered" by
// themselves, tagged "auto"; reopen one it got wrong.
//
// Shown with `mod.open:questions` (Ctrl+Shift+Q, palette "Questions Claude asked") as a window
// that stays where it's dropped; the same key closes it. It also works as a pane or a tab
// (`pane.split {mod: "questions"}`, `tab.new {mod: "questions"}`) or in a layout block.
//
// In the themed layouts it is drawn in the layout's own colours and type (LOOKS, chosen by the
// shown layout's name, or `props.look`), and their headers have a QUESTIONS key. For that key a
// second copy runs in each of those layouts as a zero-size float (`props.host`, beside
// focus-dim): it draws nothing and keeps shared "questions.open" (how many are open) current
// while the window is closed. The window keeps shared "questions.shown" true while it is up.
// A layout's `questions` option (a switch) set to off stops the host.
//
// Files: asked.jsonl and answered.jsonl are the hook's (this mod only reads them); state.json
// beside them is this mod's ({ done: { id: when }, reopened: { id: when }, judge: bool }; the
// hook reads `judge`, the auto-answer switch), written with
// writeTextFile's compare-and-replace so two copies never lose each other's ticks. A question
// is put away when it is in `done`, or answered.jsonl has it later than it was reopened.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import {
  appHome, checking, closeOverlay, exec, focused, layoutOptions, nextCommand, panes, props, readTextFile, run,
  setShared, settings, shared, spaces, theme, window as herdrWindow, writeTextFile,
} from "herdr";

const MOD = "questions";
// How often the files are read while the app's window is visible: by the panel, and by the host.
const EVERY_MS = 3000;
const HOST_EVERY_MS = 5000;
// Shared values the themed headers' QUESTIONS keys read.
const OPEN_KEY = "questions.open";   // how many questions are open
const SHOWN_KEY = "questions.shown"; // true while the window is up

// The themed layouts' looks: colours from each set's own mods (its pane header's table), its
// fonts, square or round corners. `label` is the face for headings, buttons and small print
// (`ls` scales it: the display faces run wide; `min` is the smallest size it stays readable at;
// `flat` for a face with one weight, which a bold would smear),
// `font` the face for the questions themselves
// (none: the layout's UI font). Without a look the panel follows Herdr's theme.
const LOOKS = {
  romulus: { bg: "#0a0906", sub: "#141109", line: "#3a362d", text: "#efe3b4", muted: "#c9a447", dim: "#a88a3e",
    accent: "#f2c14e", accentInk: "#1a1408", hover: "#1c170b", warn: "#ff8a70", label: "Barlow Semi Condensed", ls: 1.1, radius: 0, frame: 0 },
  bladerunner: { bg: "#05080f", sub: "#0a1120", line: "#22304a", text: "#bff6ff", muted: "#2fb3cc", dim: "#3d8a9e",
    accent: "#3ee8ff", accentInk: "#12030a", hover: "#0d1626", warn: "#ff3b6b", label: "Barlow Semi Condensed", ls: 1.1, radius: 0, frame: 0 },
  bladerunner2: { bg: "#080504", sub: "#130b07", line: "#4a2810", text: "#efe9dd", muted: "#8f877b", dim: "#a85a1e",
    accent: "#ff8a2a", accentInk: "#080504", hover: "#1c110a", warn: "#ff4a3a", font: "Barlow", label: "Share Tech Mono", ls: 0.95, radius: 0, frame: 0 },
  bladerunner2050: { bg: "#020a0c", sub: "#061a20", line: "#0d3940", text: "#d2fcff", muted: "#5fe3ea", dim: "#3f9aa4",
    accent: "#5fe3ea", accentInk: "#020a0c", hover: "#082630", warn: "#f4d23c", font: "Barlow", label: "Share Tech Mono", ls: 0.95, radius: 0, frame: 0 },
  offworld: { bg: "#080a09", sub: "#1a1914", line: "#2e2c24", text: "#cbc4ab", muted: "#8d8670", dim: "#6f6a58",
    accent: "#45d67a", accentInk: "#080a09", hover: "#1c1a12", warn: "#dba02c", font: "Share Tech Mono", label: "Share Tech Mono", ls: 0.95, radius: 2, frame: 2 },
  prometheus: { bg: "#060b12", sub: "#0a141d", line: "#16323d", text: "#dff9ff", muted: "#8aa3ad", dim: "#3c8fa6",
    accent: "#7fe9ff", accentInk: "#03050a", hover: "#0c1c27", warn: "#ff3fb4", font: "Jura", weight: 500, label: "Syncopate", ls: 0.72, min: 10, radius: 11, frame: 10 },
  vk: { bg: "#111315", sub: "#181b1e", line: "#33383d", text: "#e8e2d4", muted: "#a59f92", dim: "#7d8f99",
    accent: "#ffa63d", accentInk: "#050505", hover: "#24282c", warn: "#ff3b2f", font: "IBM Plex Mono", label: "Michroma", ls: 0.72, min: 8.5, flat: true, radius: 2, frame: 3 },
  bladerunner2099: { bg: "#15100c", sub: "#1f1711", line: "#4a3a2a", text: "#f1e6c8", muted: "#b8a684", dim: "#8c7a62",
    accent: "#ffb23e", accentInk: "#15100c", hover: "#2a1f17", warn: "#ff4a36", font: "Courier Prime", label: "Big Shoulders", ls: 1.1, flat: true, radius: 2, frame: 3 },
};
const LAYOUT_LOOK = {
  romulus: "romulus", "BladeRunner-2019": "bladerunner", "BladeRunner-2049": "bladerunner2",
  "BladeRunner-2050": "bladerunner2050", Offworld: "offworld", Prometheus: "prometheus", VoightKampff: "vk",
  "BladeRunner-2099": "bladerunner2099",
};
// What the panel is drawn with: the look for this layout, else Herdr's theme in the same terms.
const palette = () => {
  const L = LOOKS[props()?.look] ?? LOOKS[LAYOUT_LOOK[shared("layout")]];
  if (L) return { ...L, themed: true, selected: L.hover };
  const t = theme();
  return {
    bg: t.popover, sub: t.chrome, line: t.border, text: t.foreground, muted: t.muted, dim: t.dim, accent: t.accent,
    accentInk: t.accent_foreground, hover: t.hover, selected: t.selected, quiet: t.raised, warn: t.blocked,
    ls: 1, radius: 5, frame: 8, themed: false,
  };
};
// Fixed wording is in capitals in a look, as the layouts' own labels are. Names stay as titled().
const up = (P, text) => (P.themed ? String(text).toUpperCase() : text);
// An element's text in the look's label face, at `size` before the panel's scale.
const lab = (P, el, size) => el.text_size(Math.max(z(size * P.ls), P.min ?? 0)).when(P.label, (e) => e.font_family(P.label));

// The panel's own text size: a factor on every size it draws (text, rows, buttons, and the
// window it opens in), kept in shared state so it lasts and every copy follows. 1 is the size
// it was designed at, and the default. A−/A+ in the header, or questions.bigger /
// smaller / reset (keys.json "mod:questions": Ctrl+Alt+= / - / 0 while it has the keyboard).
const SCALE_KEY = "questions.textScale";
const SCALE_DEFAULT = 1, SCALE_MIN = 0.8, SCALE_MAX = 3, SCALE_STEP = 0.2;
const textScale = () => {
  const v = Number(shared(SCALE_KEY));
  return Number.isFinite(v) && v > 0 ? v : SCALE_DEFAULT;
};
const setTextScale = (v) => setShared(SCALE_KEY, Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, v)) * 10) / 10);
const z = (n) => Math.round(n * textScale() * 10) / 10;
// The window it opens in grows with the text, a little less than in step.
const windowSize = () => ({ width: Math.round(160 + 300 * textScale()), height: Math.round(340 + 280 * textScale()) });

// What the copy button takes. Closed: the question. Open: what is shown under it, which
// usually repeats the question in its paragraph; when it is only the lead-in ("Two things I
// need from you:"), the question follows it so the copy still says what was asked.
//
// It is laid out to be pasted into the agent's prompt and answered: the copy ends after
// "My Answer: ", with no line break, so the cursor lands there.
const copyText = (r, open) => {
  const asked = !open || !r.ctx ? r.q : r.ctx.includes(r.q) ? r.ctx : `${r.ctx}\n${r.q}`;
  return `Agent's Question: ${asked}\nMy Answer: `;
};

const stop = (_e, cx) => cx.stop_propagation();
const bare = (address) => String(address ?? "").split("/").pop();
const baseName = (path) => String(path ?? "").replace(/\/+$/, "").split("/").pop() || "~";

// Names as this panel shows them when "names" is set to capitalized (the footer's switch, shared
// "questions.titleCase"; off, names read as Herdr has them). Spaces are mostly named after
// folders, so they come in lower case: here each word gets a capital, and initialisms are written in capitals
// ("ai-registry" -> "AI-Registry", "db-tools" -> "DB-Tools"). A word that already has a
// capital is left as it was typed. An initialism is a word in this list, or a short one with
// no vowel in it ("hr", "db", "sql"); add to the list when one is missed.
const INITIALISMS = new Set(["ai", "api", "aws", "ci", "cd", "cli", "cpu", "gpu", "id", "io", "ios", "ip", "it", "os", "pii",
  "qa", "ui", "ux", "url", "uri", "sso", "iam", "aks", "acr", "etl", "eu", "us", "uk"]);
const titleWord = (w) => {
  if (/[A-Z]/.test(w) || !/[a-z]/.test(w)) return w;
  if (INITIALISMS.has(w) || (w.length <= 6 && !/[aeiouy]/.test(w))) return w.toUpperCase();
  return w[0].toUpperCase() + w.slice(1);
};
const CASE_KEY = "questions.titleCase";
const titled = (name) => (shared(CASE_KEY) === true ? String(name ?? "").replace(/[A-Za-z][A-Za-z0-9']*/g, titleWord) : String(name ?? ""));

// A path under the app's folder as the machine's shell sees it: in WSL mode the app's home is
// a Windows path and commands run in the distro.
const shellPath = (path) => {
  const m = settings().wsl && /^([A-Za-z]):[\\/](.*)$/.exec(path);
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : path;
};

const age = (ts, now) => {
  const m = Math.max(0, Math.floor((now - ts) / 60000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
};

const parseAsked = (text) => {
  const rows = [];
  for (const line of (text ?? "").split("\n")) {
    if (!line) continue;
    try {
      const r = JSON.parse(line);
      if (r && typeof r.id === "string" && typeof r.q === "string") rows.push(r);
    } catch {}
  }
  return rows;
};

const parseState = (text) => {
  const map = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  try {
    const s = JSON.parse(text ?? "");
    return { done: map(s?.done), reopened: map(s?.reopened), judge: s?.judge === true };
  } catch {
    return { done: {}, reopened: {}, judge: false };
  }
};

// answered.jsonl as { id: { ts, answer } }, the latest line for each question.
const parseAnswered = (text) => {
  const auto = {};
  for (const line of (text ?? "").split("\n")) {
    if (!line) continue;
    try {
      const r = JSON.parse(line);
      if (typeof r?.id !== "string") continue;
      const ts = Number(r.ts) || 0;
      if (!(r.id in auto) || ts >= auto[r.id].ts) auto[r.id] = { ts, answer: typeof r.answer === "string" ? r.answer : "" };
    } catch {}
  }
  return auto;
};

export default class Questions extends View {
  init(_props, cx) {
    this.rows = [];        // asked.jsonl, parsed
    this.askedText = null; // as last read, to see a change
    this.done = {};        // id -> when it was ticked
    this.reopened = {};    // id -> when it was reopened after the hook found it answered
    this.judge = false;    // state.json "judge": the hook may ask Haiku which questions were answered
    this.stateText = null; // state.json as last read or written (null: no file yet)
    this.auto = {};        // answered.jsonl: id -> { ts, answer }
    this.autoText = null;
    this.expanded = new Set();
    this.showDone = false;
    this.hook = null;      // capture.py status: { installed, current, hooked }
    this.err = "";
    this.dir = null;       // ~/.cache/herdr-questions, once the home folder is known
    this.minute = 0;
    this.host = Boolean(props()?.host);
    if (checking()) return;

    cx.spawn(async (cx) => {
      try {
        // The hook's folder: HERDR_QUESTIONS_DIR where that is set (capture.py reads the same).
        const r = await exec("sh", ["-c", 'printf %s "${HERDR_QUESTIONS_DIR:-$HOME/.cache/herdr-questions}"']);
        if (r.code !== 0 || !r.stdout) throw new Error(r.stderr.trim() || "no home folder");
        this.dir = r.stdout;
      } catch (e) {
        this.err = `Can't reach a shell here: ${e?.message ?? e}`;
        cx.notify();
        return;
      }
      await this.read(cx);
      if (!this.host) await this.hookStatus("status", cx);
    });
    cx.timer.every(this.host ? HOST_EVERY_MS : EVERY_MS, (cx) => {
      if (herdrWindow()?.visible === false || !this.dir) return;
      if (this.host && layoutOptions().questions === false) return;
      cx.spawn((cx) => this.read(cx));
    });
    // The host draws nothing and takes no commands: with it listening too, questions.bigger
    // would step twice.
    if (this.host) return;
    if (props()?.overlay) setShared(SHOWN_KEY, true);
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "close" && props()?.overlay) closeOverlay(props().overlay);
        else if (c === "answered") this.showDone = !this.showDone;
        else if (c === "bigger") setTextScale(textScale() + SCALE_STEP);
        else if (c === "smaller") setTextScale(textScale() - SCALE_STEP);
        else if (c === "reset") setTextScale(SCALE_DEFAULT);
        else if (c === "names") setShared(CASE_KEY, shared(CASE_KEY) !== true);
        else if (c === "auto") { const next = !this.judge; this.change(() => { this.judge = next; }, cx); }
        cx.notify();
      }
    });
  }

  // The window going (closed, or its layout switched away): the headers' key goes dark.
  async close() {
    if (props()?.overlay && !this.host) setShared(SHOWN_KEY, false);
  }

  // Whether a question is put away: ticked, or found answered since it was last reopened.
  away(id) {
    return id in this.done || (id in this.auto && this.auto[id].ts > (this.reopened[id] ?? 0));
  }

  // Reads the three files; redraws when one changed, or once a minute for the ages.
  async read(cx) {
    if (this.reading) return;
    this.reading = true;
    try {
      const [asked, state, answered] = await Promise.all([
        readTextFile(`${this.dir}/asked.jsonl`), readTextFile(`${this.dir}/state.json`),
        readTextFile(`${this.dir}/answered.jsonl`)]);
      let changed = false;
      if (asked !== this.askedText) {
        this.askedText = asked;
        this.rows = parseAsked(asked);
        changed = true;
      }
      if (state !== this.stateText && !this.saving) {
        this.stateText = state;
        ({ done: this.done, reopened: this.reopened, judge: this.judge } = parseState(state));
        changed = true;
      }
      if (answered !== this.autoText) {
        this.autoText = answered;
        this.auto = parseAnswered(answered);
        changed = true;
      }
      const minute = Math.floor(Date.now() / 60000);
      if (minute !== this.minute) {
        this.minute = minute;
        changed = true;
      }
      if (this.err) {
        this.err = "";
        changed = true;
      }
      // For the headers' key: the count, and (a reload can lose it) that the window is up.
      const count = this.rows.reduce((n, r) => n + (this.away(r.id) ? 0 : 1), 0);
      if (shared(OPEN_KEY) !== count) setShared(OPEN_KEY, count);
      if (!this.host && props()?.overlay && shared(SHOWN_KEY) !== true) setShared(SHOWN_KEY, true);
      if (changed && !this.host) cx.notify();
    } catch (e) {
      this.err = `Can't read the questions: ${e?.message ?? e}`;
      cx.notify();
    } finally {
      this.reading = false;
    }
  }

  // Ticks or reopens questions.
  mark(ids, on, cx) {
    this.change(() => {
      const now = Date.now();
      for (const id of ids) {
        if (on) this.done[id] ??= now;
        else {
          delete this.done[id];
          if (id in this.auto) this.reopened[id] = now;
        }
      }
    }, cx);
  }

  // Makes a change to what state.json holds (ticks, reopenings, the auto-answer switch), then
  // saves. A copy that saved in between makes the write fail: take its file, apply ours again,
  // write once more.
  change(apply, cx) {
    apply();
    cx.notify();
    if (!this.dir) return;
    this.saving = true;
    cx.spawn(async (cx) => {
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          // Ticks for questions the hook has since dropped go too.
          const known = new Set(this.rows.map((r) => r.id));
          for (const map of [this.done, this.reopened]) for (const id of Object.keys(map)) if (!known.has(id)) delete map[id];
          const text = `${JSON.stringify({ done: this.done, reopened: this.reopened, judge: this.judge })}\n`;
          try {
            await writeTextFile(`${this.dir}/state.json`, text, this.stateText);
            this.stateText = text;
            this.err = "";
            return;
          } catch (e) {
            const now = await readTextFile(`${this.dir}/state.json`);
            if (now === this.stateText) throw e; // not a newer file: a real failure
            this.stateText = now;
            ({ done: this.done, reopened: this.reopened, judge: this.judge } = parseState(now));
            apply();
          }
        }
      } catch (e) {
        this.err = `Couldn't save: ${e?.message ?? e}`;
      } finally {
        this.saving = false;
        cx.notify();
      }
    });
  }

  // capture.py status | install: is the Stop hook in place, and is it this mod's version.
  async hookStatus(command, cx) {
    try {
      const script = `${shellPath(appHome())}/mods/${MOD}/capture.py`;
      const r = await exec("python3", [script, command], { timeout: 15000 });
      if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `exit ${r.code}`);
      this.hook = JSON.parse(r.stdout);
      this.hookErr = "";
    } catch (e) {
      this.hookErr = `${e?.message ?? e}`;
    }
    this.installing = false;
    cx.notify();
  }

  // The questions as the panel lists them: a section for each space, the agents that asked
  // (one for each terminal, so in effect its tabs) together beneath it in tab order. The
  // space you're in comes first, then the one asked in most recently. Questions whose
  // terminal has gone make a section for their folder, "(closed)".
  sections(rows) {
    const byTerminal = new Map(panes().filter((p) => p.terminal).map((p) => [bare(p.terminal), p]));
    const tabs = new Map();
    for (const s of spaces()) for (const tab of s.tabs) tabs.set(tab.id, { space: s, tab });
    const here = bare(focused()?.terminal);
    const groups = new Map(), sections = new Map();
    for (const r of rows) {
      const pane = r.terminal ? byTerminal.get(r.terminal) : null;
      const at = pane ? tabs.get(pane.tab) : null;
      const key = at ? `t:${r.terminal}` : `d:${r.cwd}`;
      let g = groups.get(key);
      if (!g) {
        const tab = at ? `${at.tab.named ? titled(at.tab.name) : `Tab ${at.tab.name}`}${pane.name ? ` · ${titled(pane.name)}` : ""}` : "";
        g = { key, pane: at ? pane : null, tab, index: at?.tab.index ?? 0, here: Boolean(at) && r.terminal === here, rows: [] };
        groups.set(key, g);
        const sectionKey = at ? `s:${at.space.id}` : key;
        let sec = sections.get(sectionKey);
        if (!sec) {
          sec = {
            key: sectionKey, space: at?.space.id ?? null, groups: [], here: false, newest: 0, count: 0,
            label: at ? titled(at.space.name) : titled(baseName(r.cwd)),
            // A space with one tab doesn't need the tab named.
            lone: at ? !at.tab.named && at.space.tabs.length < 2 && !pane.name : true,
          };
          sections.set(sectionKey, sec);
        }
        sec.groups.push(g);
        g.section = sec;
      }
      g.rows.push(r);
      g.section.count++;
      g.section.newest = Math.max(g.section.newest, r.ts ?? 0);
      g.section.here ||= g.here;
    }
    const list = [...sections.values()];
    for (const sec of list) {
      sec.groups.sort((a, b) => a.index - b.index || a.tab.localeCompare(b.tab));
      for (const g of sec.groups) g.rows.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
    }
    return list.sort((a, b) => Number(b.here) - Number(a.here) || b.newest - a.newest);
  }

  button(P, id, label, tip, on_click) {
    return lab(P, h_flex(), 12).id(id).flex_none().h(z(22)).px(z(7)).items_center().justify_center().rounded(z(P.radius))
      .text_color(P.muted).border(1).border_color(P.line)
      .hover((s) => s.bg(P.hover).text_color(P.text).border_color(P.themed ? P.accent : P.line))
      .tooltip(tip).on_mouse_down("left", stop).on_click(on_click).child(up(P, label));
  }

  row(P, r, isDone, now) {
    const open = this.expanded.has(r.id);
    // The answer the hook found, while that is what keeps the question put away.
    const found = isDone && !(r.id in this.done) ? this.auto[r.id] : null;
    return h_flex().id(`q-${r.id}`).flex_none().w_full().px(z(12)).py(z(7)).gap(z(8)).items_start()
      .hover((s) => s.bg(P.hover)).on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        open ? this.expanded.delete(r.id) : this.expanded.add(r.id);
        cx.notify();
      })
      .child(v_flex().flex_1().min_w(0).gap(z(4))
        .child(div().text_color(isDone ? P.muted : P.text).child(r.q))
        .when(open && r.ctx, (el) => el.child(v_flex().pl(z(8)).border_l(2).border_color(P.themed ? P.accent : P.line).gap(z(2))
          .text_size(z(12)).text_color(P.muted).children(r.ctx.split("\n").map((line) => div().child(line)))))
        .when(found, (el) => el.child(h_flex().gap(z(6)).items_start().text_size(z(12))
          .child(div().flex_none().text_color(P.themed ? P.accent : P.dim).child("↳"))
          .child(div().flex_1().min_w(0).text_color(P.text).child(found.answer || "answered"))))
        .child(lab(P, h_flex(), 11).gap(z(6)).text_color(P.dim)
          .child(age(r.ts ?? now, now))
          .when(found, (el) => el.child(`· auto ${age(found.ts, now)}`))
          .when(r.ctx && !open, (el) => el.child("· more"))))
      .child(h_flex().flex_none().gap(z(4))
        .child(this.button(P, `copy-${r.id}`, "copy", open && r.ctx ? "Copy what's shown under the question, ready to answer" : "Copy the question, ready to answer",
          (_e, cx) => cx.write_to_clipboard?.(copyText(r, open))))
        .child(isDone
          ? this.button(P, `undo-${r.id}`, "reopen", "Put it back with the open ones", (_e, cx) => this.mark([r.id], false, cx))
          : this.button(P, `done-${r.id}`, "✓", "Answered: put it away", (_e, cx) => this.mark([r.id], true, cx))));
  }

  // A heading row: a space's (`sub` false) or, beneath it, one of its tabs'.
  heading(P, h) {
    return lab(P, h_flex(), 11.5).id(`h-${h.key}`).flex_none().h(z(h.sub ? 24 : 26)).pl(z(h.sub ? 24 : 12)).pr(z(12)).gap(z(6)).items_center()
      .when(!h.sub, (el) => el.bg(P.sub))
      .border_b(1).border_color(P.line)
      .on_mouse_down("left", stop)
      .when(h.go, (el) => el.hover((s) => s.bg(P.hover)).tooltip(h.tip).on_click(h.go))
      .child(div().flex_none().w(z(6)).h(z(6)).rounded(z(P.themed ? Math.min(P.radius, 3) : 3)).bg(h.here ? P.accent : h.live ? P.muted : P.line))
      .child(div().flex_1().min_w(0).truncate().text_color(h.live ? (h.sub ? P.muted : P.themed ? P.accent : P.text) : P.muted)
        .when(!h.sub && !P.flat, (el) => el.font_semibold()).child(h.label))
      .child(div().flex_none().text_color(P.dim).child(String(h.count)))
      .when(h.all, (el) => el.child(
        this.button(P, `all-${h.key}`, "✓ all", "Put all of these away", (_e, cx) => this.mark(h.all, true, cx))));
  }

  section(P, sec, isDone, now) {
    const goTo = (g) => (g.pane ? () => run("pane.focus", { pane: g.pane.pane }) : null);
    const all = (g) => (!isDone && g.rows.length > 1 ? g.rows.map((r) => r.id) : null);
    const rows = (g) => g.rows.map((r) => this.row(P, r, isDone, now));
    // One agent asked: its tab goes in the space's heading, and the rows follow.
    if (sec.groups.length === 1) {
      const g = sec.groups[0];
      return v_flex().flex_none().w_full()
        .child(this.heading(P, {
          key: sec.key, here: g.here, live: Boolean(g.pane), count: g.rows.length, all: all(g), go: goTo(g), tip: "Go to this agent",
          label: g.pane ? (sec.lone ? sec.label : `${sec.label} · ${g.tab}`) : `${sec.label} ${up(P, "(closed)")}`,
        }))
        .children(rows(g));
    }
    return v_flex().flex_none().w_full()
      .child(this.heading(P, {
        key: sec.key, here: sec.here, live: true, count: sec.count, label: sec.label,
        go: () => run("space.select", { id: sec.space }), tip: "Go to this space",
      }))
      .children(sec.groups.flatMap((g) => [
        this.heading(P, { key: g.key, sub: true, here: g.here, live: true, count: g.rows.length, all: all(g), label: g.tab, go: goTo(g), tip: "Go to this agent" }),
        ...rows(g)]));
  }

  banner(P) {
    const h = this.hook;
    const missing = h && !(h.installed && h.hooked);
    const old = h && !missing && !h.current;
    if (!this.hookErr && !missing && !old) return null;
    const text = this.hookErr ? `Couldn't check the capture hook: ${this.hookErr}`
      : missing ? "Claude Code isn't set up to save its questions yet."
      : "The capture hook is older than this mod.";
    return h_flex().flex_none().px(z(12)).py(z(8)).gap(z(8)).items_center().border_b(1).border_color(P.line)
      .text_size(z(12)).text_color(P.muted)
      .child(div().flex_1().min_w(0).child(text))
      .when(!this.hookErr, (el) => el.child(this.button(P, "install-hook", this.installing ? "…" : missing ? "Set up" : "Update",
        "Copies capture.py to ~/.claude/hooks and adds a Stop hook to Claude Code's settings.json", (_e, cx) => {
          if (this.installing) return;
          this.installing = true;
          cx.notify();
          cx.spawn((cx) => this.hookStatus("install", cx));
        })));
  }

  render() {
    // The host: a float that draws nothing has no frame and takes no room.
    if (this.host) return div();
    const P = palette(), now = Date.now(), overlay = props()?.overlay;
    const open = this.rows.filter((r) => !this.away(r.id));
    const done = this.rows.filter((r) => this.away(r.id));
    const isDone = this.showDone;
    const shown = this.sections(isDone ? done : open);
    const banner = this.banner(P);
    const empty = isDone ? "Nothing put away yet."
      : "Nothing open. A question Claude asks at the end of a turn shows up here.";
    const win = overlay ? windowSize() : null;
    return v_flex().id("questions").bg(P.bg).text_size(z(13)).text_color(P.text)
      .when(P.font, (el) => el.font_family(P.font)).when(P.weight, (el) => el.font_weight(P.weight))
      // As a window it draws its own frame (mod.json: "frame": "none"), so a look can square it.
      .when(win, (el) => el.w(win.width).h(win.height).border(1).border_color(P.line).rounded(P.frame).overflow_hidden().shadow_lg())
      .when(!win, (el) => el.size_full())
      .child(h_flex().flex_none().h(z(34)).px(z(12)).gap(z(8)).items_center().border_b(1).border_color(P.line)
        .child(lab(P, div(), 13).when(!P.flat, (el) => el.font_semibold()).text_color(P.themed ? P.accent : P.text).child(up(P, "Questions")))
        .child(lab(P, h_flex(), 11).flex_none().h(z(18)).px(z(6)).items_center().rounded(z(Math.min(P.radius * 2, 9)))
          .bg(open.length ? P.accent : P.quiet ?? P.sub).text_color(open.length ? P.accentInk : P.muted)
          .child(String(open.length)))
        .child(div().flex_1())
        .child(lab(P, h_flex(), 12).id("show-done").flex_none().h(z(22)).px(z(7)).items_center().rounded(z(P.radius))
          .when(isDone, (el) => el.bg(P.selected)).text_color(isDone ? (P.themed ? P.accent : P.text) : P.muted)
          .hover((s) => s.bg(P.hover)).on_mouse_down("left", stop)
          .on_click((_e, cx) => {
            this.showDone = !this.showDone;
            cx.notify();
          })
          .child(up(P, `answered ${done.length}`)))
        .child(this.button(P, "text-smaller", "A−", "Smaller text", () => setTextScale(textScale() - SCALE_STEP)))
        .child(this.button(P, "text-bigger", "A+", "Larger text", () => setTextScale(textScale() + SCALE_STEP)))
        .when(overlay, (el) => el.child(this.button(P, "close", "✕", "Close", () => closeOverlay(overlay)))))
      .when(banner, (el) => el.child(banner))
      .when(this.err, (el) => el.child(div().flex_none().px(z(12)).py(z(6)).text_size(z(12)).text_color(P.warn).child(this.err)))
      .child(v_flex().id("questions-list").flex_1().min_h(0).overflow_y_scrollbar()
        .when(!shown.length, (el) => el.child(div().px(z(12)).py(z(14)).text_size(z(12)).text_color(P.dim).child(empty)))
        .children(shown.map((sec) => this.section(P, sec, isDone, now))))
      .child(this.footer(P));
  }

  // The two switches: whether answers are looked for, and how names read.
  footer(P) {
    const cased = shared(CASE_KEY) === true;
    const toggle = (id, label, value, tip, on_click) => lab(P, h_flex(), 11).id(id).flex_none().h(z(20)).px(z(6)).gap(z(5)).items_center().rounded(z(P.radius))
      .text_color(P.dim).hover((s) => s.bg(P.hover).text_color(P.text)).tooltip(tip).on_mouse_down("left", stop).on_click(on_click)
      .child(up(P, label)).child(div().text_color(P.themed ? P.accent : P.muted).child(up(P, value)));
    return h_flex().flex_none().h(z(26)).px(z(6)).gap(z(4)).items_center().border_t(1).border_color(P.line)
      .child(toggle("auto-answer", "auto-answer", this.judge ? "on" : "off",
        "On: after each turn, Claude Haiku reads what you typed since and puts away the questions you answered (one short headless call on your Claude plan per turn, only while that agent has open questions)",
        (_e, cx) => { const next = !this.judge; this.change(() => { this.judge = next; }, cx); }))
      .child(toggle("name-case", "names", cased ? "capitalized" : "as named",
        "Capitalized: space, tab and folder names get a capital on each word, initialisms in capitals (ai-registry reads AI-Registry)",
        () => setShared(CASE_KEY, !cased)));
  }
}
