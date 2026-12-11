#!/bin/sh
# Open a file in the Neovide-hosted Neovim, starting Neovide if needed, link.js then raises its window.
#   open-file.sh <cwd> <path> [line] [col]
# Mirrors `vr` in ~/.zshrc: config/nvim/lua/settings/server.lua parks a socket at
# $NVIM_GUI_SOCKET whenever a GUI attaches; that is what we talk to.
set -u
cwd=$1 path=$2 line=${3:-} col=${4:-1}
SOCK="${NVIM_GUI_SOCKET:-${XDG_DATA_HOME:-$HOME/.local/share}/nvim/sockets/nvim}"
NEOVIDE='/mnt/c/Program Files/Neovide/neovide.exe'

case $path in
  "~") path=$HOME ;;
  "~/"*) path="$HOME/${path#\~/}" ;;
  /*) ;;
  *) path="$cwd/$path" ;;
esac

alive() { [ -S "$SOCK" ] && nvim --headless --server "$SOCK" --remote-expr 1 >/dev/null 2>&1; }

if ! alive; then
  [ -x "$NEOVIDE" ] || { echo "no Neovide at $NEOVIDE" >&2; exit 1; }
  rm -f -- "$SOCK"
  ( "$NEOVIDE" --wsl --neovim-bin "$HOME/.local/bin/nvim" --frame none >/dev/null 2>&1 & )
  i=0
  until [ -S "$SOCK" ]; do
    i=$((i + 1)); [ $i -gt 120 ] && { echo "timed out waiting for Neovide" >&2; exit 1; }
    sleep 0.25
  done
  sleep 0.3   # serverstart lands before the config finishes loading
fi

# --headless: without it a remote client starts a TUI on our (absent) terminal.
nvim --headless --server "$SOCK" --remote "$path" >/dev/null 2>&1 || { echo "nvim --remote failed for $path" >&2; exit 1; }
case $line in
  ''|*[!0-9]*) ;;
  *) case $col in ''|*[!0-9]*) col=1 ;; esac
     nvim --headless --server "$SOCK" --remote-expr "execute('call cursor($line, $col) | normal! zz')" >/dev/null 2>&1 ;;
esac

# Raising the window is link.js's job: from WSL, Windows refuses to hand over the foreground.
exit 0
