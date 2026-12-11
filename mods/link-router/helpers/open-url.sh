#!/bin/sh
# Open a URL in the default browser (Linux; link.js opens it itself on Windows and macOS).
#   open-url.sh <url>
set -u
url=$1
command -v xdg-open >/dev/null 2>&1 && { ( setsid xdg-open "$url" >/dev/null 2>&1 & ); exit 0; }
echo "xdg-open not found" >&2
exit 1
