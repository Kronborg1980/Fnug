"""Tegner de tre runde "målere" på Fnug-urskiven: glasknap + levende ikoner (animeret WebP).

  pod_bg.png       – glasknap med glød og kant
  ic_bolt.webp     – strøm: lyn der gnistrer
  ic_batt.webp     – batteri: væske der skvulper
  ic_shoe.webp     – skridt: sko der tripper
  ic_charge.webp   – lille pulserende lyn, når uret lader

Kør:  python3 tools/make_pod_art.py
"""
import io
import math
import os

import cairocffi as cairo
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
WF = os.path.join(HERE, "..", "app", "android", "watchface", "src", "main", "res", "drawable-nodpi")
S = 2  # tegn i dobbelt størrelse, skaler ned → bløde kanter


def surface(w, h):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, w * S, h * S)
    c = cairo.Context(s)
    c.scale(S, S)
    return s, c


def to_pil(s, w, h):
    buf = io.BytesIO()
    s.write_to_png(buf)
    return Image.open(io.BytesIO(buf.getvalue())).convert("RGBA").resize((w, h), Image.LANCZOS)


def save_webp(frames, path, ms):
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=ms, loop=0, lossless=False, quality=92, method=6)


def rgba(hexs, a=1.0):
    h = hexs.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)) + (a,)


# ---------- Glasknap ----------
def pod_bg():
    W = 96
    s, c = surface(W, W)
    cx = cy = W / 2
    # mørk glaskugle
    g = cairo.RadialGradient(cx, cy - 18, 4, cx, cy, 46)
    g.add_color_stop_rgba(0, *rgba("#3a3358", 0.95))
    g.add_color_stop_rgba(0.7, *rgba("#1b1730", 0.95))
    g.add_color_stop_rgba(1, *rgba("#100d1d", 0.95))
    c.arc(cx, cy, 45, 0, 2 * math.pi)
    c.set_source(g)
    c.fill()
    # blank top-glans
    c.save()
    c.arc(cx, cy, 45, 0, 2 * math.pi)
    c.clip()
    hg = cairo.LinearGradient(0, 4, 0, 40)
    hg.add_color_stop_rgba(0, 1, 1, 1, 0.16)
    hg.add_color_stop_rgba(1, 1, 1, 1, 0)
    c.save()
    c.translate(cx, 22)
    c.scale(1.0, 0.55)
    c.arc(0, 0, 34, 0, 2 * math.pi)
    c.restore()
    c.set_source(hg)
    c.fill()
    c.restore()
    # tynd kant
    c.arc(cx, cy, 44.5, 0, 2 * math.pi)
    c.set_line_width(1.2)
    c.set_source_rgba(1, 1, 1, 0.14)
    c.stroke()
    to_pil(s, W, W).save(os.path.join(WF, "pod_bg.png"))


# ---------- Ikoner ----------
IW = 40  # ikon-størrelse i px


def glow(c, color, r, a):
    cx = cy = IW / 2
    g = cairo.RadialGradient(cx, cy, 0, cx, cy, r)
    g.add_color_stop_rgba(0, *rgba(color, a))
    g.add_color_stop_rgba(1, *rgba(color, 0))
    c.arc(cx, cy, r, 0, 2 * math.pi)
    c.set_source(g)
    c.fill()


def bolt_path(c, cx, cy, k):
    pts = [(2, -13), (-7, 2), (-1, 2), (-3, 13), (7, -3), (1, -3), (3, -13)]
    c.move_to(cx + pts[0][0] * k, cy + pts[0][1] * k)
    for x, y in pts[1:]:
        c.line_to(cx + x * k, cy + y * k)
    c.close_path()


def bolt_frames(n=24, color_a="#ffd36b", color_b="#ff9a3d", k=1.05, sparks=True):
    out = []
    for i in range(n):
        t = i / n
        s, c = surface(IW, IW)
        pulse = 0.5 + 0.5 * math.sin(t * 2 * math.pi)
        flick = 1.0 if (i % 12) not in (5, 6) else 0.55  # lille "gnist-blink"
        glow(c, color_a, 18, 0.25 + 0.35 * pulse * flick)
        bolt_path(c, IW / 2, IW / 2, k)
        g = cairo.LinearGradient(0, 6, 0, 34)
        g.add_color_stop_rgba(0, *rgba("#fff2b8"))
        g.add_color_stop_rgba(0.5, *rgba(color_a))
        g.add_color_stop_rgba(1, *rgba(color_b))
        c.set_source(g)
        c.fill_preserve()
        c.set_line_width(0.8)
        c.set_source_rgba(1, 1, 1, 0.5)
        c.stroke()
        if sparks:
            for j in range(3):
                ph = (t + j / 3) % 1
                ang = j * 2.1 + 0.6
                d = 8 + ph * 10
                a = max(0, 1 - ph) * 0.9
                c.arc(IW / 2 + math.cos(ang) * d, IW / 2 + math.sin(ang) * d, 1.3 * (1 - ph) + 0.4, 0, 2 * math.pi)
                c.set_source_rgba(1, 0.92, 0.6, a)
                c.fill()
        out.append(to_pil(s, IW, IW))
    return out


def batt_frames(n=30):
    out = []
    for i in range(n):
        t = i / n
        s, c = surface(IW, IW)
        x0, y0, w, h = 12, 7, 16, 27
        glow(c, "#6ff0b0", 17, 0.22)
        # krop
        c.new_path()
        rr(c, x0, y0, w, h, 4)
        c.set_source_rgba(1, 1, 1, 0.12)
        c.fill_preserve()
        c.set_line_width(2)
        c.set_source_rgba(1, 1, 1, 0.85)
        c.stroke()
        rr(c, x0 + 5, y0 - 3.5, 6, 4, 1.5)
        c.set_source_rgba(1, 1, 1, 0.85)
        c.fill()
        # væske med bølge
        c.save()
        rr(c, x0 + 2.2, y0 + 2.2, w - 4.4, h - 4.4, 2.2)
        c.clip()
        level = y0 + h * 0.38
        c.move_to(x0, y0 + h)
        for xx in range(0, w + 1):
            yy = level + 1.6 * math.sin((xx / w) * 2 * math.pi + t * 2 * math.pi)
            c.line_to(x0 + xx, yy)
        c.line_to(x0 + w, y0 + h)
        c.close_path()
        g = cairo.LinearGradient(0, level, 0, y0 + h)
        g.add_color_stop_rgba(0, *rgba("#a8ffd2"))
        g.add_color_stop_rgba(1, *rgba("#2fc98a"))
        c.set_source(g)
        c.fill()
        # bobler
        for j in range(2):
            ph = (t * 1.0 + j * 0.5) % 1
            by = y0 + h - 4 - ph * (h * 0.5)
            c.arc(x0 + 6 + j * 4, by, 1.1, 0, 2 * math.pi)
            c.set_source_rgba(1, 1, 1, 0.7 * (1 - ph))
            c.fill()
        c.restore()
        out.append(to_pil(s, IW, IW))
    return out


def rr(c, x, y, w, h, r):
    c.new_sub_path()
    c.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    c.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    c.close_path()


def shoe(c, x, y, rot):
    c.save()
    c.translate(x, y)
    c.rotate(rot)
    # sål
    rr(c, -11, 3, 23, 4.5, 2.2)
    c.set_source_rgba(1, 1, 1, 0.95)
    c.fill()
    # overdel
    c.move_to(-10, 3)
    c.curve_to(-10, -6, -6, -9, -2, -9)
    c.line_to(0, -3)
    c.curve_to(4, -2, 10, -1, 12, 3)
    c.close_path()
    g = cairo.LinearGradient(0, -9, 0, 3)
    g.add_color_stop_rgba(0, *rgba("#9ff5e0"))
    g.add_color_stop_rgba(1, *rgba("#3fcfae"))
    c.set_source(g)
    c.fill()
    # snørebånd
    c.set_source_rgba(1, 1, 1, 0.9)
    c.set_line_width(1.1)
    for k in range(2):
        c.move_to(-3 + k * 3, -4 + k * 1.2)
        c.line_to(0 + k * 3, -2.5 + k * 1.2)
        c.stroke()
    c.restore()


def shoe_frames(n=24):
    out = []
    for i in range(n):
        t = i / n
        s, c = surface(IW, IW)
        glow(c, "#7fe8d0", 17, 0.2)
        lift = max(0, math.sin(t * 2 * math.pi))  # hop
        rot = -0.18 * lift
        shoe(c, IW / 2, IW / 2 + 3 - 5 * lift, rot)
        # støvskyer ved landing
        land = max(0, math.sin(t * 2 * math.pi + math.pi))
        for side in (-1, 1):
            c.arc(IW / 2 + side * (9 + 5 * land), IW / 2 + 11, 1.2 + 1.2 * land, 0, 2 * math.pi)
            c.set_source_rgba(1, 1, 1, 0.45 * land)
            c.fill()
        out.append(to_pil(s, IW, IW))
    return out


if __name__ == "__main__":
    os.makedirs(WF, exist_ok=True)
    pod_bg()
    save_webp(bolt_frames(), os.path.join(WF, "ic_bolt.webp"), 70)
    save_webp(batt_frames(), os.path.join(WF, "ic_batt.webp"), 70)
    save_webp(shoe_frames(), os.path.join(WF, "ic_shoe.webp"), 55)
    save_webp(bolt_frames(16, "#fff6a0", "#ffc23d", 0.7, sparks=False), os.path.join(WF, "ic_charge.webp"), 80)
    print("ok")
