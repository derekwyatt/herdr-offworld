#!/bin/sh
# claude-restart helper. Runs on the machine where the agents live (WSL here), with
# ~/.local/bin on PATH (the mod's exec wrapper puts it there).
#
#   helper.sh scan         JSON: the installed Claude Code version and every terminal running
#                          Claude Code, with the version each one is running.
#   helper.sh restart <t>  Restarts the Claude Code in terminal <t> on its own session, in the
#                          same terminal: stops it, then types `cd <folder> && claude --resume <id>`
#                          (plus the flags it was started with) at the shell prompt it leaves.
#                          Refuses (ok: false, with a reason) unless it is idle with an empty prompt.
#                          Waits for the shell to hold the terminal again before typing, checks that
#                          Claude started, and logs each attempt to ~/.cache/claude-restart/log.jsonl.
#   helper.sh resume <t> <command>   Types a failed restart's command again and checks it took.
#   helper.sh relaunch <t> After a reboot: resumes the session terminal <t> ran before it, with
#                          Remote Control on (--remote-control), once its shell is at the prompt.
#   helper.sh forget       Drops the list of sessions from before the reboot.
#
# Claude Code writes ~/.claude/sessions/<pid>.json for each running instance: its session id,
# folder and version. hc gives the pid of the program in a terminal's foreground.
#
# Every scan records which terminal runs which session (~/.cache/claude-restart/running.json,
# with the boot it saw them in). The first scan after a reboot moves that record to
# before-reboot.json: what `relaunch` brings back. A reboot keeps Herdr's terminals (new shells,
# same addresses) but not their history, so this record is the only map of what ran where.
set -eu
exec python3 - "$@" <<'PY'
import glob, json, os, re, shlex, shutil, signal, subprocess, sys, time

HOME = os.path.expanduser("~")

def out(obj):
    print(json.dumps(obj))
    sys.exit(0)

# Called from inside a terminal, hc tags what it types as a message from that terminal
# (<hc from="t1d">...</hc>): the shell must get the bare command.
HC_ENV = {k: v for k, v in os.environ.items() if k not in ("HC_TERMINAL_ID", "HC_SCOPE", "HC_TERMINAL_SOCKET")}

def hc(*args):
    return subprocess.run(["hc", *args], capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL, env=HC_ENV)

def hc_get(t):
    r = hc("get", t, "--json")
    return json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else None

def session(pid):
    try:
        with open(f"{HOME}/.claude/sessions/{pid}.json", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None

def installed():
    path = os.path.realpath(shutil.which("claude") or f"{HOME}/.local/bin/claude")
    m = re.fullmatch(r"(\d+\.\d+\.\d+)", os.path.basename(path))
    if m:
        return m.group(1)
    try:  # not the native installer's versions/<x.y.z> layout: ask it
        r = subprocess.run(["claude", "--version"], capture_output=True, text=True, timeout=20)
        m = re.search(r"\d+\.\d+\.\d+", r.stdout)
        return m.group(0) if m else None
    except Exception:
        return None

def claude_fg(info):
    fg = (info or {}).get("foreground") or {}
    return fg if fg.get("name") == "claude" and fg.get("pid") else None

def model(t):
    """The model Claude Code last gave the statusline in this terminal ("Opus 5.5"), or None."""
    try:
        with open(f"{HOME}/.cache/herdr-statusline/{t}.json", encoding="utf-8") as f:
            return json.load(f).get("model")
    except Exception:
        return None

def scan():
    r = hc("ls", "--json")
    terms = json.loads(r.stdout).get("terminals", []) if r.returncode == 0 else []
    found, running = [], []
    for t in terms:
        if t.get("agent") != "claude-code" or t.get("state") != "live":
            continue
        fg = claude_fg(hc_get(t["address"]))
        s = session(fg["pid"]) if fg else None
        if not s:
            continue
        found.append({"t": t["address"], "pid": fg["pid"], "version": s.get("version"), "cwd": s.get("cwd"),
                      "model": model(t["address"])})
        if s.get("sessionId"):
            running.append({"t": t["address"], "session": s["sessionId"], "cwd": s.get("cwd") or fg.get("cwd"),
                            "args": relaunch_args(fg.get("argv") or ["claude"])})
    remember(running)
    live = {t["address"] for t in terms if t.get("state") == "live"}
    out({"installed": installed(), "instances": found, "relaunch": relaunchable(running, live)})

# --- After a reboot -------------------------------------------------------------------------

CACHE = f"{HOME}/.cache/claude-restart"
RUNNING = f"{CACHE}/running.json"
BEFORE = f"{CACHE}/before-reboot.json"

def boot_id():
    try:
        with open("/proc/sys/kernel/random/boot_id", encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        pass
    try:  # macOS
        return subprocess.run(["sysctl", "-n", "kern.boottime"], capture_output=True, text=True, timeout=5).stdout.strip() or None
    except Exception:
        return None

def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None

def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f)
    os.replace(tmp, path)

def remember(running):
    """Record what runs where now. A record from an earlier boot is what the reboot ended:
    keep it as before-reboot.json first."""
    boot = boot_id()
    if not boot:
        return
    rec = read_json(RUNNING)
    if rec and rec.get("boot") != boot and rec.get("instances"):
        write_json(BEFORE, {"boot": rec["boot"], "at": rec.get("at"), "instances": rec["instances"]})
    write_json(RUNNING, {"boot": boot, "at": time.strftime("%Y-%m-%d %H:%M:%S"), "instances": running})

def relaunchable(running, live):
    """The sessions from before the reboot that can come back now: their terminal is live with
    its shell at the prompt, and the session isn't running anywhere. Entries that can never
    come back (terminal gone, session running again) are dropped from the record."""
    before = read_json(BEFORE)
    if not before or not before.get("instances"):
        return []
    now = {i["session"] for i in running}
    busy = {i["t"] for i in running}
    keep, ready = [], []
    for i in before["instances"]:
        if i.get("t") not in live or i.get("session") in now:
            continue
        keep.append(i)
        if i["t"] in busy:
            continue  # another Claude Code runs there now
        info = hc_get(i["t"]) or {}
        if shell_holds(i["t"], info.get("pid"), info):
            ready.append({"t": i["t"], "session": i["session"], "cwd": i.get("cwd")})
    if len(keep) != len(before["instances"]):
        if keep:
            write_json(BEFORE, {**before, "instances": keep})
        else:
            forget(quiet=True)
    return ready

def forget(quiet=False):
    try:
        os.remove(BEFORE)
    except FileNotFoundError:
        pass
    if not quiet:
        out({"ok": True})

def relaunch(t):
    before = read_json(BEFORE) or {}
    entry = next((i for i in before.get("instances", []) if i.get("t") == t), None)
    if not entry:
        out({"ok": False, "reason": "unknown"})
    info = hc_get(t)
    if not info:
        finish(t, ok=False, reason="gone", relaunch=True)
    if claude_fg(info):
        out({"ok": False, "reason": "running"})
    if not shell_holds(t, info.get("pid"), info):
        out({"ok": False, "reason": "no-prompt"})
    sid = entry["session"]
    args = list(entry.get("args") or [])
    if "--remote-control" not in args and not any(a.startswith("--remote-control=") for a in args):
        args.append("--remote-control")
    cmd = command(entry.get("cwd") or HOME, sid, args)
    r = hc("send", t, cmd)
    if r.returncode != 0:
        finish(t, ok=False, reason="send-failed", detail=(r.stderr or r.stdout).strip()[:200], command=cmd, session=sid, relaunch=True)
    if wait_for_claude(t, None, 30):
        finish(t, ok=True, session=sid, relaunch=True)
    finish(t, ok=False, reason="resume-failed", command=cmd, session=sid, relaunch=True)

# Flags that pick a session: dropped, since the restart resumes this one by id.
DROP = {"-c", "--continue", "--fork-session"}
DROP_WITH_VALUE = {"--session-id"}
DROP_OPTIONAL_VALUE = {"-r", "--resume"}

def relaunch_args(argv):
    args, i = [], 1
    while i < len(argv):
        a = argv[i]
        if a in DROP:
            i += 1
        elif a in DROP_WITH_VALUE:
            i += 2
        elif a in DROP_OPTIONAL_VALUE:
            i += 2 if i + 1 < len(argv) and not argv[i + 1].startswith("-") else 1
        elif a.startswith(("--resume=", "--session-id=")):
            i += 1
        else:
            args.append(a)
            i += 1
    return args

# A rule may carry a label at its right end: the session's name, or "◉ xhigh · /effort".
RULE = re.compile(r"^─{10,}( \S.* ─+)?$")

def prompt(t):
    """(text after ❯ in the prompt box, whole screen), or (None, screen) when no prompt box
    is on screen (a dialog, a menu, a permission question: not a safe moment)."""
    r = hc("read", t)
    screen = r.stdout
    lines = [l.rstrip() for l in screen.splitlines()]
    rules = [i for i, l in enumerate(lines) if RULE.match(l.strip())]
    if len(rules) < 2:
        return None, screen
    body = "\n".join(lines[rules[-2] + 1:rules[-1]]).strip()
    if not body.startswith("❯"):
        return None, screen
    return body[1:].strip(), screen

def vim_mode():
    try:
        with open(f"{HOME}/.claude/settings.json", encoding="utf-8") as f:
            return json.load(f).get("editorMode") == "vim"
    except Exception:
        return False

def has_draft(t):
    """True: something typed in the prompt box (keep it, wait). False: empty. None: can't tell.
    Plain text can't tell a draft from grey ghost text (Claude's suggested next prompt, or a
    placeholder), so when the box shows text, type "x": ghost text vanishes and the box shows
    just "x"; a draft keeps its text, and the x is deleted again."""
    text, screen = prompt(t)
    if text is None:
        return None
    if not text:
        return False
    if "\n" in text:
        return True  # ghost text is one line
    # Vim NORMAL mode shows no marker, and there "x" deletes a character: only probe in INSERT.
    if vim_mode() and "-- INSERT --" not in screen:
        return None
    hc("keys", t, "x")
    after = None
    for _ in range(8):
        time.sleep(0.25)
        after, _screen = prompt(t)
        if after is not None and after != text:
            break
    if after == "x":
        return False
    if after is not None and after != text:
        hc("keys", t, "backspace")  # a draft: take the x back out
    return True

LOG = f"{HOME}/.cache/claude-restart/log.jsonl"

def log(**fields):
    """One line per restart attempt, for tracing a failure afterwards."""
    try:
        os.makedirs(os.path.dirname(LOG), exist_ok=True)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps({"at": time.strftime("%Y-%m-%d %H:%M:%S"), **fields}) + "\n")
    except Exception:
        pass

def finish(t, **result):
    log(t=t, **result)
    out(result)

def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        pass
    return True

def shell_holds(t, shell_pid, info=None):
    """The terminal's own shell is its foreground program again: it will read what's typed."""
    fg = ((info or hc_get(t) or {}).get("foreground")) or {}
    return bool(shell_pid) and fg.get("pid") == shell_pid

def command(cwd, sid, args):
    """`cd <folder> && claude --resume <session> <args>`: a session with no messages has no
    transcript to resume, so that one starts fresh."""
    if glob.glob(f"{HOME}/.claude/projects/*/{glob.escape(sid)}.jsonl"):
        args = ["--resume", sid, *args]
    return "cd -- " + shlex.quote(cwd) + " && " + " ".join(shlex.quote(a) for a in ["claude", *args])

def wait_for_shell(t, pid, shell_pid, seconds, settle=1.0):
    """Claude's process has ended and the shell has held the terminal for `settle` seconds
    (long enough to draw its prompt and start reading). True once that holds."""
    end, since = time.time() + seconds, None
    while time.time() < end:
        if not alive(pid) and shell_holds(t, shell_pid):
            since = since or time.time()
            if time.time() - since >= settle:
                return True
        else:
            since = None
        time.sleep(0.25)
    return False

def wait_for_claude(t, old_pid, seconds):
    end = time.time() + seconds
    while time.time() < end:
        fg = claude_fg(hc_get(t))
        if fg and fg["pid"] != old_pid:
            return True
        time.sleep(0.5)
    return False

def restart(t, any_version=False):
    info = hc_get(t)
    fg = claude_fg(info)
    if not fg:
        out({"ok": False, "reason": "not-running"})
    # Claude must run under a shell that stays when it exits: a terminal whose own program is
    # Claude would close with it.
    shell_pid = info.get("pid")
    if not shell_pid or shell_pid == fg["pid"]:
        finish(t, ok=False, reason="no-shell")
    # The mod waits for Herdr to call it idle (done and seen); here only refuse a busy one.
    if ((info.get("status") or {}).get("state")) not in ("idle", "done"):
        out({"ok": False, "reason": "busy"})
    s = session(fg["pid"])
    if not s or not s.get("sessionId"):
        out({"ok": False, "reason": "no-session"})
    if not any_version and installed() and s.get("version") == installed():
        out({"ok": False, "reason": "current"})
    d = has_draft(t)
    if d is None:
        out({"ok": False, "reason": "no-prompt"})
    if d:
        out({"ok": False, "reason": "draft"})

    sid, cwd = s["sessionId"], s.get("cwd") or fg.get("cwd") or HOME
    cmd = command(cwd, sid, relaunch_args(fg.get("argv") or ["claude"]))

    pid = fg["pid"]
    started = time.time()
    os.kill(pid, signal.SIGTERM)
    if not wait_for_shell(t, pid, shell_pid, 20):
        if alive(pid):
            os.kill(pid, signal.SIGKILL)
        if not wait_for_shell(t, pid, shell_pid, 8):
            finish(t, ok=False, reason="would-not-stop", command=cmd, session=sid)
    stopped = round(time.time() - started, 1)

    # Type the command; if Claude hasn't started and the command isn't waiting at the prompt
    # (typed too early and lost), type it once more.
    for attempt in (1, 2):
        r = hc("send", t, cmd)
        if r.returncode != 0:
            finish(t, ok=False, reason="send-failed", detail=(r.stderr or r.stdout).strip()[:200], command=cmd, session=sid)
        if wait_for_claude(t, pid, 20):
            finish(t, ok=True, session=sid, stopped_s=stopped, attempts=attempt)
        # Claude's own exit message names the session too ("claude --resume <id>"): look for
        # the typed command line itself, with its cd.
        tail = hc("read", t).stdout.rstrip().splitlines()[-4:]
        if any("cd -- " in line and sid in line for line in tail):
            break  # it's at the prompt (or starting slowly): typing again would double it
    finish(t, ok=False, reason="resume-failed", command=cmd, session=sid, stopped_s=stopped)

def resume(t, cmd):
    """Type a failed restart's command again, once the shell holds the terminal and Claude isn't
    running there; then check that Claude started."""
    info = hc_get(t)
    if not info:
        finish(t, ok=False, reason="gone")
    if claude_fg(info):
        finish(t, ok=True, already=True)
    if not shell_holds(t, info.get("pid")):
        finish(t, ok=False, reason="no-shell", command=cmd)
    r = hc("send", t, cmd)
    if r.returncode != 0:
        finish(t, ok=False, reason="send-failed", detail=(r.stderr or r.stdout).strip()[:200], command=cmd)
    if wait_for_claude(t, None, 20):
        finish(t, ok=True, retried=True)
    finish(t, ok=False, reason="resume-failed", command=cmd)

if len(sys.argv) >= 2 and sys.argv[1] == "scan":
    scan()
elif len(sys.argv) >= 3 and sys.argv[1] == "restart":
    restart(sys.argv[2], "--any" in sys.argv[3:])
elif len(sys.argv) >= 4 and sys.argv[1] == "resume":
    resume(sys.argv[2], sys.argv[3])
elif len(sys.argv) >= 3 and sys.argv[1] == "relaunch":
    relaunch(sys.argv[2])
elif len(sys.argv) >= 2 and sys.argv[1] == "forget":
    forget()
else:
    print("usage: helper.sh scan | restart <terminal> [--any] | resume <terminal> <command> | relaunch <terminal> | forget", file=sys.stderr)
    sys.exit(2)
PY
