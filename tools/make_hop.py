"""Laver Fnugs hoppe-animation til uret ud fra de eksisterende 3D-billeder.
Kør: python3 tools/make_hop.py   (kræver Pillow)"""
import math, os, sys
from PIL import Image, ImageDraw, ImageFilter

SRC = os.path.join(os.path.dirname(__file__), "..", "app/android/app/src/main/res/drawable")

def load(mood, i):
    im = Image.open(os.path.join(SRC, f"fnug_{mood}_{i}.webp")).convert("RGBA")
    px = im.load()
    w, h = im.size
    # Fjern den indbyggede skygge under fødderne (mørk og halvgennemsigtig) – vi tegner vores egen
    for y in range(int(h * 0.88), h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 235 and (r + g + b) < 330:
                px[x, y] = (0, 0, 0, 0)
    return im.crop(im.getbbox())

def ease(t):  # 0..1 → hop-højde (parabel)
    return 4 * t * (1 - t)

def frame(body, W, H, x, lift, squash, tilt, ground):
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # skygge: mindre og lysere når han er højt oppe
    sw = int(body.width * (0.78 - 0.32 * lift))
    sh = max(6, int(sw * 0.16))
    sa = int(110 * (1 - 0.65 * lift))
    sh_img = Image.new("RGBA", (sw + 20, sh + 20), (0, 0, 0, 0))
    ImageDraw.Draw(sh_img).ellipse((10, 10, 10 + sw, 10 + sh), fill=(255, 170, 130, sa))
    sh_img = sh_img.filter(ImageFilter.GaussianBlur(6))
    out.alpha_composite(sh_img, (int(x - sh_img.width / 2), int(ground - sh_img.height / 2)))
    # krop: squash/stretch + hældning
    bw = int(body.width * (1 + 0.12 * squash))
    bh = int(body.height * (1 - 0.14 * squash))
    b = body.resize((bw, bh), Image.LANCZOS).rotate(tilt, resample=Image.BICUBIC, expand=True)
    jump = int(lift * H * 0.22)
    out.alpha_composite(b, (int(x - b.width / 2), int(ground - b.height + 6 - jump)))
    return out

def make(name, W, H, scale, travel, frames=48, mood="happy"):
    bodies = [load(mood, i) for i in range(10)]
    bodies = [b.resize((int(b.width * scale), int(b.height * scale)), Image.LANCZOS) for b in bodies]
    ground = H - 18
    imgs = []
    for f in range(frames):
        p = f / frames                 # hele cyklus: hop højre (2 hop) og tilbage (2 hop)
        leg = (p * 4) % 1              # hvor langt i det enkelte hop
        dirn = 1 if p < 0.5 else -1
        seg = p * 2 % 1                # 0..1 hen over én retning
        x = W / 2 + dirn * travel * (seg - 0.5) if travel else W / 2
        if dirn < 0: x = W / 2 + travel * (0.5 - seg)
        lift = ease(leg)
        # squash ved landing/afsæt, stretch midt i luften
        squash = 1 - min(1, leg / 0.12) if leg < 0.12 else (1 - min(1, (1 - leg) / 0.12) if leg > 0.88 else -0.5 * lift)
        tilt = -dirn * 7 * math.sin(math.pi * leg) if travel else 4 * math.sin(2 * math.pi * p)
        imgs.append(frame(bodies[f % 10], W, H, x, lift, squash, tilt, ground))
    return imgs

def save(imgs, path, ms=33):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    imgs[0].save(path, save_all=True, append_images=imgs[1:], duration=ms, loop=0, lossless=False, quality=88, method=6)

if __name__ == "__main__":
    root = os.path.join(os.path.dirname(__file__), "..", "app/android")
    # Til ur-appen: hopper frem og tilbage
    hop = make("hop", 360, 260, 0.62, 150)
    save(hop, os.path.join(root, "wear/src/main/res/raw/fnug_hop.webp"))
    # Til urskiven: hopper på stedet (lille, sparer batteri)
    idle = make("idle", 150, 150, 0.40, 0, frames=36, mood="normal")
    save(idle, os.path.join(root, "watchface/src/main/res/drawable-nodpi/fnug_idle.webp"), ms=40)
    hop[0].save("/tmp/hop0.png"); hop[12].save("/tmp/hop12.png"); hop[6].save("/tmp/hop6.png")
    print("ok", len(hop), len(idle))
