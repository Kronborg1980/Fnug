"""3D-Fnug til web-appen (browser + PWA): animationer, favicon og app-ikoner.

  python3 tools/make_web_art.py        (kræver gcc og Pillow, ca. 6 min)

Laver fnug3d/idle_<tøj>.webp, fnug3d/happy_<tøj>.webp, fnug3d/sleepy.webp
og favicon-32.png, favicon.svg, apple-touch-icon.png, icon-192/512.png, icon-maskable-512.png, fnug-preview.png
"""
import base64, io, math, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BIN = "/tmp/fnug3d"
subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-o", BIN, os.path.join(ROOT, "tools/fnug3d.c"), "-lm"], check=True)
OUTFIT = {"": 0, "winter": 1, "rain": 2, "sun": 3, "night": 4}

def render(W, H, yaw=0, x=0, y=0, sq=0, lean=0, blink=0, aL=0, aR=0, outfit=0, eyes=0, ss=2, zoom=None, camY=None):
    if zoom is None: zoom, camY = (0.8, 1.4) if outfit == 2 else (0.66, 1.2)
    args = [BIN, str(W), str(H)] + [f"{v:.4f}" for v in (yaw, x, y, sq, lean, blink, aL, aR, zoom, camY)] + [str(ss), str(outfit), str(eyes)]
    return Image.frombytes("RGBA", (W, H), subprocess.run(args, capture_output=True, check=True).stdout)

def bump(t, a, b):
    if t <= a or t >= b: return 0.0
    return math.sin(math.pi * (t - a) / (b - a))
def blink_at(t, c, w=0.03):
    return max(0.0, 1 - abs(t - c) / w)

def idle(t):  # 3 sek: trækker vejret, kigger til siderne, blinker
    return dict(sq=0.05 * math.sin(4 * math.pi * t), yaw=-0.35 * bump(t, 0.1, 0.45) + 0.35 * bump(t, 0.55, 0.9),
                blink=blink_at(t, 0.5) + blink_at(t, 0.95, 0.025))
def happy(t):  # 1,2 sek: to små hop og vink
    u = (t * 2) % 1
    h = math.sin(math.pi * min(1, max(0, (u - 0.15) / 0.7)))
    sq = 0.6 * (1 - u / 0.15) if u < 0.15 else (0.4 * (u - 0.85) / 0.15 if u > 0.85 else -0.35 * h)
    return dict(y=0.28 * h, sq=sq, aL=1.6 + 0.5 * math.sin(6 * math.pi * t), eyes=1)
def sleepy(t):
    return dict(sq=0.1 + 0.07 * math.sin(2 * math.pi * t), lean=0.07 + 0.02 * math.sin(2 * math.pi * t), eyes=2)

def anim(name, fn, n, ms, outfit, S=240):
    def one(i):
        return render(S, S, outfit=OUTFIT[outfit], **fn(i / n))
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
        frames = list(ex.map(one, range(n)))
    os.makedirs(os.path.join(ROOT, "fnug3d"), exist_ok=True)
    frames[0].save(os.path.join(ROOT, "fnug3d", name + ".webp"), save_all=True, append_images=frames[1:], duration=ms, loop=0, quality=85, method=6)
    return frames

def peach_bg(S):
    bg = Image.new("RGB", (S, S))
    px = bg.load()
    for yy in range(S):
        for xx in range(S):
            d = math.hypot(xx - S * 0.4, yy - S * 0.3) / S
            k = min(1, d / 1.0)
            px[xx, yy] = (255, int(244 - 22 * k), int(234 - 32 * k))
    return bg

if __name__ == "__main__":
    only = sys.argv[1:]
    if not only or "anim" in only:
        for o in ["", "winter", "rain", "sun", "night"]:
            tag = o or "base"
            anim(f"idle_{tag}", idle, 60, 50, o)
            anim(f"happy_{tag}", happy, 24, 50, o)
        anim("sleepy", sleepy, 40, 75, "night")
    if not only or "icons" in only:
        # hoved tæt på (til små ikoner): kasket + ansigt fylder det meste
        # tæt på hovedet – Fnug "kigger op" fra bunden af ikonet
        head = render(1024, 1024, zoom=0.5, camY=1.5, ss=3)
        full = render(1024, 1024, ss=3)
        def icon(S, img, scale=1.0, bg=True, dy=0):
            base = peach_bg(S).convert("RGBA") if bg else Image.new("RGBA", (S, S), (0, 0, 0, 0))
            w = int(S * scale)
            f = img.resize((w, w), Image.LANCZOS)
            base.alpha_composite(f, ((S - w) // 2, S - w if dy == "bund" else (S - w) // 2 + dy))
            return base
        icon(32, head, 1.0, bg=False, dy="bund").save(os.path.join(ROOT, "favicon-32.png"))
        fav = icon(128, head, 1.0, bg=False, dy="bund")
        buf = io.BytesIO(); fav.save(buf, "PNG")
        b64 = base64.b64encode(buf.getvalue()).decode()
        open(os.path.join(ROOT, "favicon.svg"), "w").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 128 128"><image width="128" height="128" href="data:image/png;base64,{b64}"/></svg>\n')
        icon(180, head, 0.96, dy="bund").convert("RGB").save(os.path.join(ROOT, "apple-touch-icon.png"))
        icon(192, head, 0.96, dy="bund").convert("RGB").save(os.path.join(ROOT, "icon-192.png"))
        icon(512, head, 0.96, dy="bund").convert("RGB").save(os.path.join(ROOT, "icon-512.png"))
        icon(512, head, 0.8, dy="bund").convert("RGB").save(os.path.join(ROOT, "icon-maskable-512.png"))
        icon(720, full, 1.0).convert("RGB").save(os.path.join(ROOT, "fnug-preview.png"))
    print("ok")
