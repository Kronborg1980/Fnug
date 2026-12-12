"""3D-Fnug til hjemmeskærms-widgetten: 10 billeder pr. stemning og tøj (samme filnavne som før).

  python3 tools/make_widget_art.py         (kræver gcc og Pillow, tager ca. 15 min)
"""
import math, os, random, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "app/android/app/src/main/res/drawable")
BIN = "/tmp/fnug3d"
subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-o", BIN, os.path.join(ROOT, "tools/fnug3d.c"), "-lm"], check=True)
S = 300
OUTFIT = {"": 0, "winter": 1, "rain": 2, "sun": 3, "night": 4}

def render(yaw=0, x=0, y=0, sq=0, lean=0, blink=0, aL=0, aR=0, outfit=0, eyes=0, ss=3):
    # tæt beskåret, så Fnug fylder widgetten – lidt mere luft med paraply
    zoom, camY = (0.8, 1.4) if outfit == 2 else (0.66, 1.2)
    args = [BIN, str(S), str(S)] + [f"{v:.4f}" for v in (yaw, x, y, sq, lean, blink, aL, aR, zoom, camY)] + [str(ss), str(outfit), str(eyes)]
    return Image.frombytes("RGBA", (S, S), subprocess.run(args, capture_output=True, check=True).stdout)

def pose(mood, k):
    t = k / 10
    s2 = math.sin(2 * math.pi * t)
    if mood == "happy":   # små glade hop og vink
        u = (t * 2) % 1
        h = max(0, math.sin(math.pi * u))
        return dict(y=0.12 * h, sq=-0.2 * h + (0.25 if u < 0.1 or u > 0.9 else 0), aL=0.9 + 0.5 * math.sin(4 * math.pi * t), eyes=1)
    if mood == "alert":   # kigger hurtigt fra side til side
        return dict(yaw=0.32 * s2, sq=0.05 * math.sin(4 * math.pi * t), aR=0.15)
    if mood == "sleepy":  # trækker vejret langsomt
        return dict(sq=0.1 + 0.07 * s2, lean=0.07 + 0.02 * s2, eyes=2)
    return dict(yaw=0.1 * s2, sq=0.05 * math.sin(4 * math.pi * t), blink=1.0 if k == 6 else 0.0)

FONT = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"

def overlay(img, mood, outfit, k):
    """Små 2D-detaljer, der bevæger sig: sne, regn, sol, måne, z og !"""
    t = k / 10
    d = ImageDraw.Draw(img)
    rnd = random.Random(11)
    if outfit == "winter":
        for _ in range(9):
            x0, y0, r = rnd.uniform(20, 280), rnd.uniform(0, 300), rnd.choice([3, 4, 5])
            y = (y0 + t * 60) % 300
            if 70 < x0 < 230 and 40 < y < 280: continue
            d.ellipse((x0 - r, y - r, x0 + r, y + r), fill=(235, 238, 255, 190))
    if outfit == "rain":
        for _ in range(12):
            x0, y0 = rnd.uniform(10, 290), rnd.uniform(0, 300)
            y = (y0 + t * 300) % 300
            if 30 < x0 < 270 and y < 110: continue  # under paraplyen
            if 60 < x0 < 245 and y > 90: continue   # ikke hen over Fnug
            d.line((x0, y, x0 - 4, y + 14), fill=(120, 170, 235, 200), width=3)
    if outfit == "sun":
        cx, cy = 252, 46
        for i in range(8):
            a = i * math.pi / 4 + t * math.pi / 4
            d.line((cx + 22 * math.cos(a), cy + 22 * math.sin(a), cx + 32 * math.cos(a), cy + 32 * math.sin(a)), fill=(255, 205, 60, 255), width=5)
        d.ellipse((cx - 16, cy - 16, cx + 16, cy + 16), fill=(255, 214, 80, 255))
    if outfit == "night" or mood == "sleepy":
        cx, cy = 252, 44
        d.ellipse((cx - 18, cy - 18, cx + 18, cy + 18), fill=(255, 224, 130, 255))
        d.ellipse((cx - 9, cy - 24, cx + 25, cy + 10), fill=(0, 0, 0, 0))
        for (sx, sy, ph) in ((222, 28, 0), (276, 80, 0.5)):
            a = 0.5 + 0.5 * math.sin(2 * math.pi * (t + ph))
            r = 2 + 2 * a
            d.ellipse((sx - r, sy - r, sx + r, sy + r), fill=(255, 236, 170, int(150 + 100 * a)))
    if mood == "sleepy":
        f = ImageFont.truetype(FONT, 26)
        for i, base in enumerate((0, 0.5)):
            u = (t + base) % 1
            d.text((210 + 18 * u + 10 * i, 110 - 60 * u), "z", font=f, fill=(255, 220, 190, int(255 * math.sin(math.pi * u))))
    if mood == "alert":
        p = 1 + 0.12 * math.sin(2 * math.pi * t * 2)
        r = 20 * p
        cx, cy = 252, 46
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(236, 72, 96, 255))
        f = ImageFont.truetype(FONT, int(28 * p))
        w = d.textlength("!", font=f)
        d.text((cx - w / 2, cy - 17 * p), "!", font=f, fill=(255, 255, 255, 255))
    return img

SETS = [(m, o) for m in ("normal", "happy", "alert") for o in ("", "night", "rain", "sun", "winter")] + [("sleepy", ""), ("sleepy", "night")]

def job(args):
    mood, outfit, k = args
    p = pose(mood, k)
    of = "night" if mood == "sleepy" else outfit
    img = render(outfit=OUTFIT[of], **p)
    img = overlay(img, mood, of, k)
    name = f"fnug_{mood}{'_' + outfit if outfit else ''}_{k}.webp"
    img.save(os.path.join(OUT, name), quality=88, method=6)
    return name

if __name__ == "__main__":
    only = sys.argv[1:] or None
    jobs = [(m, o, k) for m, o in SETS for k in range(10) if not only or f"{m}{'_' + o if o else ''}" in only]
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
        for i, n in enumerate(ex.map(job, jobs)):
            if i % 20 == 0: print(i, "/", len(jobs), n, flush=True)
    print("ok", len(jobs))
