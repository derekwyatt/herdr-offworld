#!/usr/bin/env bash
# Installs this layout into a Herdr home: its mods, theme, layout and keys.
#
#   tools/install.sh [--home DIR] [--skip MOD]... [--skip-file FILE] [--dry-run]
#
# --home       the Herdr home (default: $HERDR_APP_HOME, else ~/.config/herdr-app).
#              On Windows with WSL, the Windows one: /mnt/c/Users/<you>/.config/herdr-app.
# --skip MOD   leave this mod alone: don't copy it, and don't touch the copy you have.
#              Use it for mods you keep your own version of (one name per --skip).
# --skip-file  a file of mod names to skip, one per line (# comments allowed).
#
# Everything it replaces is copied first to ~/.herdr-prometheus-backups/<time>/.
# New mods are staged beside the home and moved in whole, so Herdr never sees a mod
# folder without its mod.json (it would dock that mod into the shown layout).
# keys.json: its keys are added one by one; a key you already bind to something else is kept
# as yours and reported.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
# The layout this package installs: the one layouts/*.json file.
layout="$(basename "$(ls "$here"/layouts/*.json | head -1)" .json)"
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
skips=" "
dry=0
while [ $# -gt 0 ]; do
  case "$1" in
    --home) home="$2"; shift 2 ;;
    --skip) skips="$skips$2 "; shift 2 ;;
    --skip-file)
      while IFS= read -r line || [ -n "$line" ]; do
        line="${line%%#*}"; line="$(echo "$line" | tr -d '[:space:]')"
        [ -n "$line" ] && skips="$skips$line "
      done < "$2"
      shift 2 ;;
    --dry-run) dry=1; shift ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

[ -d "$home" ] || { echo "no Herdr home at $home (give --home)" >&2; exit 1; }
skipped() { case "$skips" in *" $1 "*) return 0 ;; esac; return 1; }
run() { if [ "$dry" = 1 ]; then echo "would: $*"; else "$@"; fi; }

stamp="$(date +%Y%m%d-%H%M%S)"
backup="$HOME/.herdr-prometheus-backups/$stamp"
stage="$(dirname "$home")/.herdr-prometheus-stage-$stamp"
save() { # save PATH-relative-to-home: back it up if it exists
  if [ -e "$home/$1" ]; then run mkdir -p "$(dirname "$backup/$1")"; run cp -R "$home/$1" "$backup/$1"; fi
}

echo "Installing $layout into $home"
run mkdir -p "$stage" "$home/mods" "$home/themes" "$home/layouts"

# Mods. One you already have is updated in place (its folder never disappears, so the shown
# layout never loses it); a new one is staged whole and moved in.
sync_opts=(-a --exclude gpui-kit.d.ts --exclude jsconfig.json --exclude '*.error')
for dir in "$here"/mods/*/; do
  name="$(basename "$dir")"
  if skipped "$name"; then echo "  skip  mods/$name"; continue; fi
  if [ -e "$home/mods/$name" ]; then
    save "mods/$name"
    run rsync "${sync_opts[@]}" --delete "$dir" "$home/mods/$name/"
    echo "  mod   mods/$name (updated)"
  else
    run rsync "${sync_opts[@]}" "$dir" "$stage/$name/"
    run mv "$stage/$name" "$home/mods/$name"
    echo "  mod   mods/$name (new)"
  fi
done
run rm -rf "$stage"

# Theme and layout (and its preview): every file under themes/ and layouts/.
for f in $(cd "$here" && { ls themes/* 2>/dev/null; ls layouts/* | grep -v '\.json$'; ls layouts/*.json; }); do
  save "$f"; run cp "$here/$f" "$home/$f"; echo "  file  $f"
done

# keys.json: add each key; never replace one bound to something else.
save keys.json
if [ "$dry" = 1 ]; then echo "would: merge keys.json"; else
python3 - "$here/keys.json" "$home/keys.json" <<'EOF'
import json, os, sys
src, dst = sys.argv[1], sys.argv[2]
mine = json.load(open(src))
keys = json.load(open(dst)) if os.path.exists(dst) else {}
changed = False
for section, binds in mine.items():
    have = keys.setdefault(section, {})
    for key, action in binds.items():
        if key not in have:
            have[key] = action; changed = True; print(f"  key   {section} {key} -> {action}")
        elif have[key] != action:
            print(f"  KEPT  {section} {key} is yours ({have[key]}); this layout wanted {action}")
if changed:
    with open(dst, "w") as f:
        json.dump(keys, f, indent=2, ensure_ascii=False); f.write("\n")
EOF
fi
[ -d "$backup" ] && echo "Backed up what it replaced to $backup"
echo "Done. Switch to it in Settings > Look, or: herdr-app do layout.switch '{\"name\":\"$layout\"}'"
