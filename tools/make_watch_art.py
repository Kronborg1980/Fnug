"""Laver al grafik til Fnug på uret ud fra 3D-modellen i tools/fnug3d.c.

  python3 tools/make_watch_art.py        (kræver gcc og Pillow)

Laver:
  wear/src/main/res/raw/fnug_hop.webp            – besked: Fnug hopper frem og tilbage og vinker
  watchface/.../fnug_idle.webp                   – urskiven: trækker vejret, kigger rundt, blinker, hopper, vinker
  watchface/.../fnug_sleep.png                   – dvaletilstand: Fnug sover
  watchface/.../fnug_bg.png, stars.png, ...      – baggrund, stjerner (parallakse), glød, prik
"""
import math, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
AND = os.path.join(ROOT, "app/android")
BIN = "/tmp/fnug3d"
WF = os.path.join(AND, "watchface/src/main/res/drawable-nodpi")
subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-o", BIN, os.path.join(ROOT, "tools/fnug3d.c"), "-lm"], check=True)

def render(W, H, yaw=0, x=0, y=0, sq=0, lean=0, blink=0, aL=0, aR=0, zoom=0.78, camY=1.08, ss=3, outfit=0, eyes=0):
    raw = subprocess.run([BIN, str(W), str(H)] + [f"{v:.4f}" for v in (yaw, x, y, sq, lean, blink, aL, aR, zoom, camY)] + [str(ss), str(outfit), str(eyes)],
                         capture_output=True, check=True).stdout
    return Image.frombytes("RGBA", (W, H), raw)

def ease(t): return t * t * (3 - 2 * t)
def bump(t, a, b):  # 0→1→0 mellem a og b
    if t <= a or t >= b: return 0.0
    u = (t - a) / (b - a); return math.sin(math.pi * u)
def blink_at(t, c, w=0.035):
    d = abs(t - c)
    return max(0.0, 1 - d / w) if d < w else 0.0

def hop_curve(u):
    """Et hop: u 0..1 → (højde, squash). Sats ned, op, stræk i luften, land blødt."""
    if u < 0.18: return 0.0, ease(u / 0.18) * 0.9               # sats
    if u < 0.82:
        v = (u - 0.18) / 0.64
        return 4 * v * (1 - v), -0.55 * math.sin(math.pi * v)     # i luften: stræk
    v = (u - 0.82) / 0.18
    return 0.0, 0.9 * math.sin(math.pi * (1 - v) * 0.5) * (1 - v) ** 0.5  # landing

# ---------- Urskiven: 84 billeder ----------
def idle_pose(t):
    p = dict(sq=0.06 * math.sin(2 * math.pi * t * 2))                   # trækker vejret
    p["yaw"] = -0.45 * bump(t, 0.12, 0.42) + 0.25 * bump(t, 0.42, 0.55)    # kigger til siden og tilbage
    p["blink"] = blink_at(t, 0.3) + blink_at(t, 0.62)
    if 0.56 < t < 0.8:                                                  # lille hop
        h, s = hop_curve((t - 0.56) / 0.24)
        p["y"], p["sq"] = 0.32 * h, s
    w = bump(t, 0.8, 1.0)                                               # vinker
    p["aL"] = 1.9 * w + 0.35 * w * math.sin(2 * math.pi * (t - 0.8) / 0.2 * 3)
    p["lean"] = 0.06 * w
    return p

# ---------- Besked: 108 billeder (hop, hop → vink → hop, hop ← vink) ----------
def notif_pose(t):
    X = 0.7
    seg = [(0.0, 0.17, -X, 0.0), (0.17, 0.34, 0.0, X)]   # to hop til højre
    seg2 = [(0.5, 0.67, X, 0.0), (0.67, 0.84, 0.0, -X)]  # to hop til venstre
    for a, b, x0, x1 in seg + seg2:
        if a <= t < b:
            u = (t - a) / (b - a)
            h, s = hop_curve(u)
            right = x1 > x0
            xu = 0 if u < 0.18 else (1 if u > 0.82 else ease((u - 0.18) / 0.64))
            return dict(x=x0 + (x1 - x0) * xu, y=0.55 * h, sq=s, yaw=(0.75 if right else -0.75) * min(1, bump(u, -0.2, 1.2) * 1.4),
                        lean=(-0.14 if right else 0.14) * bump(u, 0.18, 0.82), aR=0.3 * bump(u, 0.2, 0.8), aL=0.4 * bump(u, 0.2, 0.8))
    # vink i yderpositionen (vender sig mod os)
    if 0.34 <= t < 0.5: x, u = X, (t - 0.34) / 0.16
    else: x, u = -X, (t - 0.84) / 0.16
    w = bump(u, 0, 1)
    return dict(x=x, yaw=0.3 * (1 if x > 0 else -1) * (1 - w), aL=1.9 * w + 0.4 * w * math.sin(2 * math.pi * u * 3),
                blink=blink_at(u, 0.5, 0.08), sq=0.05 * math.sin(2 * math.pi * u))

def make_anim(n, posefn, W, H, zoom, camY, ss=3, outfit=0):
    def one(i):
        p = posefn(i / n)
        o = p.pop("outfit", outfit)
        return render(W, H, zoom=zoom, camY=camY, ss=ss, outfit=o, **p)
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
        return list(ex.map(one, range(n)))

def sleepy_pose(t):
    return dict(sq=0.1 + 0.07 * math.sin(2 * math.pi * t), lean=0.07 + 0.02 * math.sin(2 * math.pi * t), eyes=2)

def happy_pose(t):  # jubler: hop og vinker med begge arme
    u = (t * 2) % 1
    h = math.sin(math.pi * min(1, max(0, (u - 0.15) / 0.7)))
    sq = 0.6 * (1 - u / 0.15) if u < 0.15 else (0.4 * (u - 0.85) / 0.15 if u > 0.85 else -0.35 * h)
    return dict(y=0.3 * h, sq=sq, aL=1.8 + 0.5 * math.sin(6 * math.pi * t), aR=0.8 + 0.3 * math.sin(6 * math.pi * t + 1), eyes=1)

def outfit_anims(ss):
    """Urskiven (Fnug v2): én animation pr. vejr/tøj + nat + mål nået"""
    for name, o in (("base", 0), ("winter", 1), ("rain", 2), ("sun", 3)):
        zoom, camY = (0.92, 1.42) if o == 2 else (0.7, 1.24)
        save_webp(make_anim(60, idle_pose, 160, 160, zoom, camY, ss, outfit=o), os.path.join(WF, f"fnug_o_{name}.webp"), 45)
    save_webp(make_anim(40, sleepy_pose, 160, 160, 0.7, 1.24, ss, outfit=4), os.path.join(WF, "fnug_o_night.webp"), 80)
    save_webp(make_anim(36, happy_pose, 160, 160, 0.7, 1.3, ss, outfit=0), os.path.join(WF, "fnug_o_happy.webp"), 40)

def save_webp(frames, path, ms):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=ms, loop=0, lossless=False, quality=90, method=6)

if __name__ == "__main__":
    quick = "--quick" in sys.argv
    ss = 2 if quick else 3
    only = next((a.split("=")[1] for a in sys.argv if a.startswith("--only=")), "")
    if only in ("", "idle"):
        idle = make_anim(84, idle_pose, 180, 180, 0.7, 1.24, ss)
        save_webp(idle, os.path.join(WF, "fnug_idle.webp"), 36)
    if only in ("", "hop"):
        hop = make_anim(108, notif_pose, 420, 300, 0.66, 1.45, ss)
        save_webp(hop, os.path.join(AND, "wear/src/main/res/raw/fnug_hop.webp"), 30)
    if only == "outfits":
        outfit_anims(ss)
    if only:
        print("ok", only); sys.exit(0)

    # Sover (dvaletilstand): lukkede øjne, lidt sammensunket + "z z"
    sleep = render(180, 180, blink=1, sq=0.15, lean=0.08, zoom=0.7, camY=1.24, ss=ss)
    d = ImageDraw.Draw(sleep)
    from PIL import ImageFont
    try: f = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", 20)
    except Exception: f = None
    d.text((136, 18), "z", fill=(255, 200, 170, 230), font=f)
    d.text((152, 2), "z", fill=(255, 200, 170, 160), font=f)
    sleep.save(os.path.join(WF, "fnug_sleep.png"))

    # Baggrund: dyb lilla med "nordlys" og varm glød bag Fnug
    S = 450
    bg = Image.new("RGB", (S, S))
    px = bg.load()
    for yy in range(S):
        for xx in range(S):
            d0 = math.hypot(xx - S / 2, yy - S / 2) / (S / 2)
            r, g, b = 16 - 10 * d0, 12 - 8 * d0, 30 - 18 * d0
            g1 = max(0, 1 - math.hypot(xx - 362, yy - 196) / 150) ** 2   # varm glød bag Fnug
            g2 = max(0, 1 - math.hypot(xx - 120, yy - 60) / 260) ** 2    # mint-nordlys oppe til venstre
            g3 = max(0, 1 - math.hypot(xx - 225, yy - 520) / 300) ** 2   # lilla forneden
            px[xx, yy] = (int(min(255, r + 85 * g1 + 8 * g2 + 30 * g3)), int(min(255, g + 45 * g1 + 34 * g2 + 10 * g3)), int(min(255, b + 45 * g1 + 32 * g2 + 52 * g3)))
    bg.save(os.path.join(WF, "fnug_bg.png"))

    # Stjerner (flytter sig lidt med håndleddet – parallakse)
    import random
    random.seed(7)
    st = Image.new("RGBA", (470, 470), (0, 0, 0, 0))
    sd = ImageDraw.Draw(st)
    for _ in range(70):
        x, y, r = random.uniform(0, 470), random.uniform(0, 470), random.choice([0.8, 1.0, 1.3, 1.8])
        if math.hypot(x - 235, y - 235) > 225: continue
        a = random.randint(60, 170)
        sd.ellipse((x - r, y - r, x + r, y + r), fill=(255, 236, 220, a))
    st.save(os.path.join(WF, "stars.png"))

    # Glødende prik til sekunderne
    dot = Image.new("RGBA", (28, 28), (0, 0, 0, 0))
    ImageDraw.Draw(dot).ellipse((8, 8, 20, 20), fill=(255, 190, 150, 255))
    glow = dot.filter(ImageFilter.GaussianBlur(4))
    glow.alpha_composite(dot)
    glow.save(os.path.join(WF, "sec_dot.png"))

    # Glas-felter
    c = Image.new("RGBA", (96, 96), (0, 0, 0, 0)); dc = ImageDraw.Draw(c)
    dc.ellipse((2, 2, 94, 94), fill=(255, 255, 255, 24), outline=(255, 255, 255, 44), width=2)
    c.save(os.path.join(WF, "slot_bg.png"))
    p = Image.new("RGBA", (300, 44), (0, 0, 0, 0)); dp = ImageDraw.Draw(p)
    dp.rounded_rectangle((1, 1, 299, 43), radius=22, fill=(255, 255, 255, 22), outline=(255, 255, 255, 40), width=2)
    p.save(os.path.join(WF, "pill_bg.png"))
    a = Image.new("RGBA", (4, 40), (0, 0, 0, 0)); ImageDraw.Draw(a).rounded_rectangle((0, 0, 3, 39), radius=2, fill=(255, 170, 130, 255))
    a.save(os.path.join(WF, "accent.png"))

    # Forhåndsvisning (vises når man vælger urskive)
    pv = bg.convert("RGBA"); pv.alpha_composite(st.crop((10, 10, 460, 460)))
    pv.alpha_composite(idle[0].resize((160, 160)), (285, 112))
    pv.save(os.path.join(WF, "preview.png"))
    print("ok")
