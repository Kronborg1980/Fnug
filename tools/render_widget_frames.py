"""Tegner widgettens Fnug-billeder (10 pr. stemning og tøj) ud fra Fnug-figuren i index.html.
Kør: python3 tools/render_widget_frames.py   (kræver playwright + pillow)
"""
import asyncio, io, pathlib
from playwright.async_api import async_playwright
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "app/android/app/src/main/res/drawable"
MOODS = {"normal": "", "happy": "happy", "alert": "", "sleepy": "sleepy"}
OUTFITS = {"": "", "rain": "o-rain w-rain", "winter": "o-winter w-snow", "sun": "o-sun", "night": "o-night"}
VIEWBOX = "-20 -44 240 240"  # plads til paraplyen over hovedet
FRAMES, SIZE = 10, 300
BADGE = '<g><circle cx="186" cy="-24" r="17" fill="#E5566E"/><text x="186" y="-15" text-anchor="middle" font-family="Nunito,Arial,sans-serif" font-weight="900" font-size="26" fill="#fff">!</text></g>'

def combos():
    for mood in MOODS:
        for outfit in OUTFITS:
            if mood == "sleepy" and outfit not in ("", "night"):
                continue
            yield mood, outfit

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": SIZE, "height": SIZE})
        await pg.goto((ROOT / "index.html").as_uri())
        await pg.wait_for_timeout(500)
        svg = await pg.evaluate("document.getElementById('fnug').outerHTML")
        css = await pg.evaluate("[...document.querySelectorAll('style')].map(s=>s.textContent).join('\\n')")
        n = 0
        for mood, outfit in combos():
            cls = f"fnug {MOODS[mood]} {OUTFITS[outfit]}".strip()
            s = svg.replace('class="fnug"', f'class="{cls}"').replace('viewBox="0 0 200 200"', f'viewBox="{VIEWBOX}"')
            if mood == "alert":
                s = s.replace("</svg>", BADGE + "</svg>")
            if mood == "sleepy" and outfit == "":
                s = s.replace(f'class="{cls}"', f'class="{cls} o-night"')  # sover altid i nattøj
            await pg.set_content(f"<style>{css}html,body{{margin:0;background:transparent}}svg{{width:{SIZE}px;height:{SIZE}px;display:block}}</style>{s}")
            await pg.wait_for_timeout(120)
            for k in range(FRAMES):
                await pg.evaluate(f"""document.getAnimations().forEach(a=>{{a.pause();const d=a.effect.getTiming().duration;const it=a.effect.getTiming().iterations;
                  const total=(it===Infinity?1:it)*d; a.currentTime=(it===Infinity? d*{k}/{FRAMES} : total*{k}/{FRAMES});}})""")
                png = await pg.screenshot(omit_background=True)
                name = f"fnug_{mood}_{outfit + '_' if outfit else ''}{k}.webp"
                Image.open(io.BytesIO(png)).convert("RGBA").save(OUT / name, "WEBP", quality=82, method=6)
                n += 1
        await b.close()
        print(f"{n} billeder tegnet i {OUT}")

asyncio.run(main())
