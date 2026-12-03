#!/usr/bin/env python3
"""Generate the Orfeo piano-keyboard app icon (orfeo-piano.png).

A violet gradient app tile with a glossy piano keyboard on it. Renders at high
resolution and lets the desktop scale it down. Requires Pillow.

    python3 make-icon.py            # writes orfeo-piano.png (1024x1024)
"""
from PIL import Image, ImageDraw, ImageFilter

S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# ---------- rounded app tile with vertical gradient ----------
m = 60
tile = Image.new("RGBA", (S, S), (0, 0, 0, 0))
td = ImageDraw.Draw(tile)
c_top = (129, 98, 255)   # violet
c_bot = (56, 38, 170)    # deep indigo
for y in range(S):
    t = y / (S - 1)
    td.line([(0, y), (S, y)], fill=tuple(
        int(c_top[i] + (c_bot[i] - c_top[i]) * t) for i in range(3)) + (255,))

tile_mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(tile_mask).rounded_rectangle([m, m, S - m, S - m], radius=210, fill=255)

gloss = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(gloss).ellipse([m - 100, m - 260, S - m + 100, 430], fill=(255, 255, 255, 46))
gloss = gloss.filter(ImageFilter.GaussianBlur(40))

base = Image.new("RGBA", (S, S), (0, 0, 0, 0))
base.alpha_composite(tile)
base.alpha_composite(gloss)
out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
out.paste(base, (0, 0), tile_mask)
d = ImageDraw.Draw(out)

# ---------- keyboard ----------
kx0, kx1 = 196, 828
ky0, ky1 = 372, 664
shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(shadow).rounded_rectangle([kx0, ky0 + 14, kx1, ky1 + 14], radius=40, fill=(10, 6, 40, 120))
out.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(22)))
d.rounded_rectangle([kx0 - 16, ky0 - 16, kx1 + 16, ky1 + 16], radius=30, fill=(20, 14, 50, 255))

n_white = 8
gap = 6
kw = (kx1 - kx0 - (n_white - 1) * gap) / n_white
w_top, w_bot = (255, 255, 255), (214, 210, 232)
for i in range(n_white):
    xa = kx0 + i * (kw + gap)
    kx = Image.new("RGBA", (int(kw), ky1 - ky0), (0, 0, 0, 0))
    kd = ImageDraw.Draw(kx)
    H = ky1 - ky0
    for y in range(H):
        t = y / (H - 1)
        kd.line([(0, y), (kw, y)], fill=tuple(
            int(w_top[j] + (w_bot[j] - w_top[j]) * t) for j in range(3)) + (255,))
    km = Image.new("L", (int(kw), H), 0)
    ImageDraw.Draw(km).rounded_rectangle([0, 0, int(kw) - 1, H - 1], radius=14, fill=255)
    out.paste(kx, (int(xa), ky0), km)

bk_h = int((ky1 - ky0) * 0.60)
bk_w = kw * 0.60
g_top, g_bot = (66, 66, 82), (14, 14, 22)
for w in (0, 1, 3, 4, 5):  # C# D# F# G# A# of the first octave
    cx = kx0 + (w + 1) * (kw + gap) - gap / 2.0
    xa = cx - bk_w / 2.0
    bk = Image.new("RGBA", (int(bk_w), bk_h), (0, 0, 0, 0))
    bkd = ImageDraw.Draw(bk)
    for y in range(bk_h):
        t = y / (bk_h - 1)
        bkd.line([(0, y), (bk_w, y)], fill=tuple(
            int(g_top[j] + (g_bot[j] - g_top[j]) * t) for j in range(3)) + (255,))
    bm = Image.new("L", (int(bk_w), bk_h), 0)
    ImageDraw.Draw(bm).rounded_rectangle([0, 0, int(bk_w) - 1, bk_h - 1], radius=10, fill=255)
    out.paste(bk, (int(xa), ky0), bm)

out.save("orfeo-piano.png")
print("wrote orfeo-piano.png", out.size)
