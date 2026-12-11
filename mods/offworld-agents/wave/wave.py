#!/usr/bin/env python3
"""Draws the response-trace flipbook: wave/s<set>f<frame>.svg, 4 sets of 160 frames.

A string pinned at both ends. One cycle, and it is the same played backwards (everything about
the shape depends on s, the distance from the nearer end of the cycle):
  ring      the fundamental swings through zero
  ladder    climbs harmonic by harmonic, each crossfading into the next
  roughen   while it is still climbing, chaos modes join one at a time, lowest first, so the
            clean harmonic frays gradually; the harmonic fades as they take over
  chaos     all modes churning, plus a little jitter
then roughen, ladder and ring again in reverse. Every motion runs a whole number of times per
cycle, so the last frame meets the first.

Run: python3 wave.py   (writes beside itself)
"""
import math, os, random

W, H, FRAMES, SETS, STEP = 120, 16, 160, 4, 0.5
MODES = 24
OUT = os.path.dirname(os.path.abspath(__file__))

def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)

def make(set_no):
    rnd = random.Random(9000 + set_no)
    top = rnd.choice([5, 6, 7, 8])                    # the ladder's highest harmonic
    ring = [rnd.choice([5, 6, 7]) + 2 * k for k in range(top + 2)]   # swings per cycle, by harmonic
    modes = [dict(m=m, amp=rnd.uniform(0.5, 1.0) / m ** 0.35, rate=rnd.randint(4, 34),
                  phase=rnd.uniform(0, 2 * math.pi)) for m in range(2, 2 + MODES)]
    # s runs 0 (ring) .. 0.5 (deepest chaos)
    LADDER = (0.07, 0.30)      # climbing from harmonic 1 to `top`
    ROUGH = (0.12, 0.45)       # chaos modes joining, one at a time
    xs = [i * STEP for i in range(int(W / STEP) + 1)]
    for f in range(FRAMES):
        t = f / FRAMES
        s = t if t < 0.5 else 1 - t
        climb = 1 + (top - 1) * smooth((s - LADDER[0]) / (LADDER[1] - LADDER[0]))
        lo = int(math.floor(climb)); mix = smooth(climb - lo)
        c = min(1.0, max(0.0, (s - ROUGH[0]) / (ROUGH[1] - ROUGH[0])))   # steady, so no sudden rush
        jit = random.Random(f * 31 + set_no)
        pts = []
        for x in xs:
            u = x / W
            y = 0.0
            # the harmonic part: two neighbouring harmonics crossfading, fading under the chaos
            for k, a in ((lo, 1 - mix), (lo + 1, mix)):
                if a > 0:
                    y += a * math.sin(k * math.pi * u) * math.cos(2 * math.pi * ring[min(k, len(ring) - 1)] * t)
            y *= 1 - 0.8 * c
            # the chaos modes: mode n joins once c passes its place in the queue, and grows in
            ch = 0.0
            for n, md in enumerate(modes):
                w = smooth((c * (MODES + 8) - n) / 8)
                if w > 0:
                    ch += w * md["amp"] * math.sin(md["m"] * math.pi * u) * math.cos(2 * math.pi * md["rate"] * t + md["phase"])
            y += 0.42 * ch
            y += c * c * c * jit.uniform(-0.22, 0.22) * math.sin(math.pi * u) ** 0.5
            y = math.tanh(y * 0.9) / math.tanh(0.9)           # soft ceiling
            pts.append(f"{x:.1f},{H / 2 - y * (H / 2 - 1.2):.2f}")
        with open(os.path.join(OUT, f"s{set_no}f{f:03d}.svg"), "w") as fh:
            fh.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
                     f'<polyline points="{" ".join(pts)}" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/></svg>')

for n in range(SETS):
    make(n)
