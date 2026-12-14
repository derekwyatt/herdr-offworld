# Offworld

Herdr as the console of a colony sleeper ship in the manner of *Alien* and *Blade Runner*: your
spaces are hypersleep pods in the CRYO VAULT, where the humans lie IN STASIS, and your agents are
the replicant crew awake on watch. Green phosphor on near-black glass over a picture of rain,
Nostromo-style keycaps and bold pictogram tiles, and red strobes only when a replicant needs
orders.

![Offworld](preview.png)

## What you see

The window has no title bar (`titlebar: "none"`, traffic lights moved off-screen at -100,-100),
14 px padding and 10 px gaps over a dark rain picture (`mods/offworld-frame/art/rain.png`,
`fit: cover`). UI font Share Tech Mono; headings Michroma; big numerals and names VT323 (fonts in
`mods/offworld-frame/fonts`, all SIL OFL). Panels are `#080a09` with a 2 px `#2e2c24` border and
6 px corners; plates and key tiles are `#1a1914` with a 1 px border. Theme `themes/Offworld.json`:
background `#0c0b09`, text `#c6c1b0`, cursor and accent `#45d67a`; working `#45d67a`, blocked
`#dc3a2d`, done `#dba02c`, idle `#8d8670`.

- **Top row (112 px, fixed)**
  - Plate (76 px, `offworld-frame` part `plate`): a Voight-Kampff eye 56 px across, its pupil
    dilating 7 to 19 px every 3.4 s, a red replicant eye-shine glowing in the corner, captioned
    WATCH / OFFWORLD.
  - Console (`offworld-header`, 2 px border, padding 8/14), three lines: a hairline; a 30 px line
    with a green MU/TH/UR 6000 tag, Mother's prompt typing "INTERFACE 2037 READY FOR INQUIRY"
    (each new letter lands orange, then turns green; a green block cursor blinks), the space name
    centred in 30 px VT323 spaced out, pale `#cbc4ab` with a pink and a blue fringe, and at the
    right VESSEL over the machine name (THIS COMPUTER on the local one); then the keycap row:
    ◧ CRYO, the tabs, +, a dotted line, FILES, DIFF, MD, SKILLS, TIMELINE, STACK and CREW ◨. When
    the window has its own buttons (Windows, Linux) MIN, MAX and ✕ follow the name.
- **Left, keys column (76 px, `offworld-frame` part `keys`)**: "SEMIOTIC" over nine 54 x 50 px
  tiles in the manner of Ron Cobb's Nostromo signs, each a 20 px pictogram over a number and a
  caption. Amber (`#dba02c`) work the panes: 01 SPLIT right, 02 SPLIT down, 03 ZOOM. Bone
  (`#cbc4ab`) work the side panels: 04 FILES, 05 DIFF, 06 MD. Blue (`#44b1d8`): 07 CMD, 08 SET.
  At the foot, 09 hazard tile (`#c7a424`, CLEAR). A lit tile is filled with its colour and dark
  ink; an unlit one is dark with a coloured pictogram.
- **Left, the CRYO VAULT (300 px, 200-480, resizable; `offworld-spaces`)**: header CRYO VAULT,
  HYPERSLEEP · PODS and the space count; one card per space (a pod): "POD 01 · HS-MA104417" and
  a status word, the name in 24 px VT323, a step graph (28 columns, one amber peak) read from the
  name, and "CREW 02 · SEALED 08 JAN 2116 · branch" (CREW is the tab count; serial and date come
  from the space id). Scanlines and a slow sweep sit behind the list. The shown pod is lit
  (`#1c1a12`, green border, 3 px green bar on its left). Last, + COMMISSION POD. Below it, hidden:
  `agents-docked`, the crew screen again, for stacked docking.
- **Centre, the terminals**: each pane has a 30 px header (`offworld-pane`, the Esper photo
  analyser): ⌖, the program name, the folder, a reading "STATION 0224·0176" in Esper blue (from
  the pane id), a dotted line, a status word, and keys TRACK 45 → (split right), TRACK ↓ (split
  down), FULL, ENHANCE (zoom; PULL BACK when zoomed) and ✕. Pane gap 10, radius 6, border 2 px
  `#2e2c24`, focus 2 px `#45d67a`, `veil` 0.35 on unfocused panes, terminal padding 14/12,
  terminal opacity 0.9.
- **Side panel (hidden until opened, 368 px, min 280; Markdown 640 px)**: Herdr's Files or Changes,
  or the Markdown panel, in a `#080a09` box with 6 px padding.
- **SKILLS panel (hidden until opened, 400 px, 380-720)**: the skillsgate mod.
- **Right, the REPLICANT CREW (310 px, 220-520; `offworld-agents`)**: the Voight-Kampff screen:
  scanlines, a 24 px grid and a slow sweep line; header REPLICANT CREW, NEXUS · ON WATCH and a
  pulsing "● AWAKE"; one row per agent (iris ring, "SPACE / PROGRAM" in 20 px VT323, a serial
  "UNIT N6-37", status word); a footer UNITS, ON TASK, ALERT. Empty: NO UNITS AWAKE.
- **Bottom row (62 px, fixed)**: the environment readouts (`offworld-status`, weight 1.6) and
  beside them usage limits (`usage-limits`, weight 1.4, min 130). The readouts: ENVIRON CTR with a
  26-dot scope, then 30 px VT323 numerals for PODS, REPLICANTS, ON TASK, ALERT and DECKS (machines),
  Mother's report line, the palette button (it shows the palette key, or COMMANDS), and SHIP TIME
  (local HH:MM, the date in year 2122).

## How it behaves

- **Agent status** shows in every part. Working is green: the pod graph moves, the crew row's iris
  pupil dilates and a 120 x 16 px response trace runs (ON TASK), the tab shows a marching hatch.
  Blocked is red and strobes or pulses (pod: "▲ VITALS"; crew row: "▲ NEEDS ORDERS"; pane header:
  "▲ AWAITING ORDERS"; the tab turns red with "!"). Done is amber (pod CHECKED; crew and pane
  TASK COMPLETE; the tab an amber ✓). Idle is `#8d8670` (pod IN STASIS; crew and pane STANDING BY).
  A working pod is ATTENDED. Crew rows sort blocked, working, done, idle; an idle Claude Code
  agent that claude-restart would restart next carries a neon RETIRE pill in place of its word.
- **Blocked agent**: the emergency card (`offworld-alert`, 640 px) floats top centre of the work
  area: red hazard tape top and bottom, a flashing WATCH REQUEST, a T-MINUS 10:00 count (it counts
  the wait; "STILL WAITING" after 10 minutes; nothing is destroyed), the agent as SPACE / PROGRAM,
  and ANSWER, which focuses that pane. The status bar's Mother line turns to a strobing WATCH
  REQUEST, ALERT goes red, and the keys column's tile 09 turns red and reads ALERT; a click on it
  focuses that agent.
- **First show per app run**: the wake-up (`offworld-boot`, 8.4 s, full window): a CRT line
  opening, the red ship's ident card (HERDR, OFFWORLD 180924609, COLONY SLEEPER TRANSPORT), Mother
  typing the pod and crew counts, then the big Voight-Kampff eye and MORE HUMAN THAN HUMAN. A click
  or Esc skips it.
- **Spaces**: click a pod to show it; right-click for the space menu; drag a pod to reorder (it
  stays among its own machine's spaces; the list scrolls at its edges); + COMMISSION POD makes a
  new space.
- **Tabs**: click to show, drag to reorder, double-click to rename, right-click for the menu,
  scroll over the bar to switch; + opens Herdr's new-menu. Each space remembers which side panel it
  had open, and at what width.
- **Keycaps**: ◧ CRYO and CREW ◨ fold the two columns away; STACK docks the crew screen under the
  pods in the left column. FILES, DIFF and MD show or hide the side panel (lit amber when on);
  SKILLS toggles the skills panel; TIMELINE opens or closes your prompts beside the agent.
- **Keys tiles**: 01 and 02 split, 03 zooms the focused pane, 04-06 toggle the panels, 07 CMD
  opens the palette, 08 SET opens Herdr's settings (reads SET * and lights when an app update is
  ready).
- **Keys** (`keys.json`): in this layout Ctrl+Shift+M Markdown (`offworld-header.markdown`),
  Ctrl+Shift+B the CRYO column (`.index`), Ctrl+Shift+A the CREW column (`.lapd`), Ctrl+Shift+D
  docking (`.dock`); global F11 fullscreen (`fullscreen.toggle`), Ctrl+Shift+Y previous space
  (`mod.open:space-swap`), Alt+Shift+M Timeline (`mod.open:timeline-toggle`).
- **Unfocused window**: everything dims except the terminals and a shown Markdown panel
  (`focus-dim`).
- **Settings > Look** has this layout's options: which Markdown mod the panel shows (md-review or
  markdown-panel), which palette the status bar's button opens (Herdr's or palette-nav), and
  switches for usage limits (on), the SKILLS key (on), the TIMELINE key (on) and the Claude restart
  pill (on).

## Built from

- Layout `layouts/Offworld.json` (`preview: layouts/Offworld.svg`, `theme: Offworld`,
  `ui_font: Share Tech Mono`): root column → `top` row (112 px: `plate` block, `tabs` block with
  offworld-header) → `middle` row (`keys` block; `sidebar` column, 300 px, with `spaces`
  (weight 1.15) and a hidden `agents-docked` (weight 1); `work-body` row with `main` (the tab
  block, header mod `offworld-pane`, 30 px, `reveal: always`, `lone: true`) and a floating `alert`
  top centre, `panel` column (368 px, hidden, holding the `panel-body` stack: `files`, `changes`,
  `markdown` → md-review, `markdown-local` → markdown-panel, hidden) and `skillsgate-panel`
  (hidden); `monitor` column, 310 px, with `agents`) → `status-row` (62 px: `status`,
  `usage-limits`, hidden until the option shows it). Root floats: `focus-dim`, `space-swap`,
  `fullscreen` (bottom), `claude-restart` (top centre, `props.look: "offworld"`).
  `link_handlers: ["link-router"]`. `usage-limits` props: `look: "offworld"`, `scale: 1.4`,
  `panelScale: 1.82`.
- Options: `markdown` (choice; its `set` shows `markdown` and hides `markdown-local`, or the
  reverse), `palette` (choice, read by offworld-status), `usage_limits` (switch; `set` shows or
  hides the block), `skillsgate`, `timeline` (switches read by offworld-header), `claude_restart`
  (switch read by claude-restart).
- Own mods: offworld-frame (parts `plate` and `keys`, nine icon SVGs, the fonts, the rain art),
  offworld-spaces, offworld-agents (160-frame response-trace flipbook in `wave/`, made by
  `wave.py`, 4 sets), offworld-header (`tabdrag.js`; also opens the wake-up and holds the docking
  and per-space panel memory), offworld-pane, offworld-status, offworld-alert, offworld-boot,
  focus-dim, fullscreen, space-swap, claude-restart, timeline-toggle, link-router.
- Other people's mods, shipped unchanged except where NOTICE.md says (see herdr-prometheus's):
  md-review, over9k-prompts (the Timeline; its `place` is `"none"`), usage-limits, skillsgate.
- Herdr's own mods it uses: files and changes (side panel), menu (pod and tab right-click),
  new-menu (the header's +).
- `herdr` functions: `spaces`, `agents`, `panes`, `focused`, `layout`, `layoutOptions`, `run`,
  `openOverlay`, `closeOverlay`, `shared`/`setShared`, `setAgentOrder`, `window`, `keys`,
  `machines`, `updates`, `settings`, `nextCommand`. Commands: `layout.select`, `layout.show`,
  `layout.hide`, `layout.resize`, `layout.toggle`, `mod.open`, `app.palette`, `app.settings`,
  `pane.split`, `pane.zoom`, `pane.close`, `pane.focus`, `space.new`, `space.select`,
  `space.move`, `tab.prev`, `tab.next`, `fullscreen.toggle`, `window.minimize`, `window.maximize`,
  `window.close`.
- Programs: claude-restart runs `sh` and its `helper.sh`; link-router runs `sh` and the system
  opener; usage-limits, over9k-prompts and md-review run their own helper scripts.
- Art: `rain.png`; fonts Michroma, Share Tech Mono, VT323 (SIL OFL).

## Watch out

- Questions (the `questions` mod, its own project: herdr-questions): the QUESTIONS key after the Timeline key
  toggles its window (`mod.open {name: "questions"}`, also Ctrl+Shift+Q), lights while shared
  `questions.shown` is true and shows the count from shared `questions.open`. A root float `questions`
  with `props.host` draws nothing and keeps that count current while the window is closed. The window
  takes this layout's look from the mod's own `LOOKS` table. The `questions` option (a switch) hides the
  key and stops the host; the float names the mod, so switch it off, never remove it. It runs `sh` and
  `python3`. Nothing is captured until the person presses Set up in the window, which adds a Stop hook
  to Claude Code's `settings.json`; its auto-answer switch, off at first, makes one Haiku call per turn.
- A hidden block may name a mod that is missing; a floating one may not (it shows an error box).
  So `claude-restart` is switched off by the `claude_restart` option, never removed. The two
  Markdown blocks are swapped by an option's `set` for the same reason, and `usage-limits` starts
  hidden and the option shows it.
- The SKILLS and TIMELINE keys can't tell that their mod is gone: if you delete skillsgate or the
  Timeline mods, switch their keys off in Settings > Look.
- usage-limits here is the upstream one, so it ignores `props.look` and draws its own look.
- offworld-status's header comment is out of date (it lists SECTORS and SUBJECTS); the code shows
  PODS, REPLICANTS, ON TASK, ALERT, DECKS.
- offworld-frame and offworld-status read palette-nav's `shared("palette-nav.alive")` heartbeat to
  close it on a second press; palette-nav is not shipped here.
- Install mod folders whole: a mod folder Herdr sees before its `mod.json` gets docked into the
  shown layout (`tools/install.sh` stages them beside the home and moves each in whole).
- The window decides `terminal_padding` and `terminal_opacity`; overlay layouts ignore their own.
- The boot overlay opens once per app run (a flag in `globalThis`); replay it with
  `mod.open --name offworld-boot`.
- The alert's countdown only counts the wait, and a second blocked agent only changes the footer
  line; ANSWER goes to the first.
- On Windows with WSL, `appHome()` is a Windows path: the mods that run scripts convert it to
  `/mnt/c/...` (see claude-restart and link-router).

## Done when

- `herdr-app check` passes for every folder in `mods/`.
- Switching to Offworld shows the plate, the console, the keys column, the CRYO VAULT, the
  terminals with Esper headers, the REPLICANT CREW and the status bar with usage limits, and
  `herdr-app status` lists no errors.
- The first show per app run plays the wake-up; a click or Esc skips it.
- MD (or Ctrl+Shift+M) opens the side panel at 640 px with md-review; the key again closes it.
- With the usage-limits mod deleted, the layout still loads with no errors and its status-bar
  block stays hidden; with the `markdown` option on `markdown-panel` and md-review deleted, MD
  opens markdown-panel instead.
- With the window unfocused, the terminals and the open Markdown panel stay lit and the rest dims.
- A blocked agent turns its pod, crew row, tab and pane header red, floats the WATCH REQUEST card,
  and ANSWER focuses it.
- Ctrl+Shift+B and Ctrl+Shift+A fold the CRYO and CREW columns; STACK docks the crew screen under
  the pods.
