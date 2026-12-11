#!/bin/sh
# Copy an image where Herdr's image() can load it (under the app home) and print
# "<staged file name> <width> <height>" (0 0 when the size can't be read).
#   stage-image.sh <cwd> <path> <preview dir>
set -u
cwd=$1 path=$2 dir=$3
case $path in
  "~/"*) path="$HOME/${path#\~/}" ;;
  /*) ;;
  *) path="$cwd/$path" ;;
esac
[ -f "$path" ] || { echo "no such image: $path" >&2; exit 1; }
mkdir -p "$dir" || exit 1
# Keep the folder small: drop all but the newest 10 previews.
ls -1t "$dir" 2>/dev/null | tail -n +11 | while IFS= read -r f; do rm -f -- "$dir/$f"; done
ext=$(printf %s "${path##*.}" | tr 'A-Z' 'a-z')
name="$(date +%s%N).$ext"
cp -- "$path" "$dir/$name" || exit 1
size=$(python3 -I - "$path" <<'PY' 2>/dev/null
import struct, sys, re
p = sys.argv[1]
with open(p, "rb") as f: b = f.read(65536)
w = h = 0
if b[:8] == b"\x89PNG\r\n\x1a\n": w, h = struct.unpack(">II", b[16:24])
elif b[:6] in (b"GIF87a", b"GIF89a"): w, h = struct.unpack("<HH", b[6:10])
elif b[:2] == b"BM": w, h = struct.unpack("<ii", b[18:26]); h = abs(h)
elif b[:4] == b"RIFF" and b[8:12] == b"WEBP":
    c = b[12:16]
    if c == b"VP8 ": w, h = (struct.unpack("<HH", b[26:30])[0] & 0x3fff, struct.unpack("<HH", b[26:30])[1] & 0x3fff)
    elif c == b"VP8L": v = int.from_bytes(b[21:25], "little"); w, h = (v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1
    elif c == b"VP8X": w, h = int.from_bytes(b[24:27], "little") + 1, int.from_bytes(b[27:30], "little") + 1
elif b[:2] == b"\xff\xd8":
    i = 2
    while i < len(b) - 9:
        if b[i] != 0xff: i += 1; continue
        m = b[i + 1]
        if m in (0xc0, 0xc1, 0xc2): h, w = struct.unpack(">HH", b[i + 5:i + 9]); break
        i += 2 + struct.unpack(">H", b[i + 2:i + 4])[0]
else:
    t = b.decode("utf-8", "ignore")
    m = re.search(r'viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)', t)
    if m: w, h = int(float(m.group(1))), int(float(m.group(2)))
print(w, h)
PY
)
echo "$name ${size:-0 0}"
