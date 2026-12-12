import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// IR-koderne ligger i index.html – hent dem ud og tjek mod producenternes kendte koder
const h = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = h.match(/const IR = \{[\s\S]*?\n\};\nconst TV_BRANDS = \{[\s\S]*?\n\};/)[0];
const { IR, TV_BRANDS } = new Function(src + "; return { IR, TV_BRANDS };")();
const code = (b, k) => { const x = TV_BRANDS[b]; return IR[x.p](x.a, x.k[k]).pattern; };
const hex32 = (p) => { let s = ""; for (let i = 0; i < 32; i++) s += p[3 + 2 * i] > 1000 ? "1" : "0"; return parseInt(s, 2).toString(16).toUpperCase(); };

test("tv: LG (NEC) og Samsung giver de kendte koder", () => {
  assert.equal(hex32(code("lg", "power")), "20DF10EF");
  assert.equal(hex32(code("lg", "mute")), "20DF906F");
  assert.equal(hex32(code("samsung", "power")), "E0E040BF");
  assert.equal(hex32(code("samsung", "vol_up")), "E0E0E01F");
});

test("tv: Sony sendes 3 gange med den kendte kode", () => {
  const p = code("sony", "power");
  assert.equal(p.length, 78);
  let b = ""; for (let i = 0; i < 12; i++) b += p[2 + 2 * i] > 900 ? "1" : "0";
  assert.equal(parseInt(b, 2).toString(16), "a90");
});

test("tv: Philips RC6 skifter toggle-bit og har rigtig kommando", () => {
  const dec = (p) => { const lv = []; p.forEach((d, i) => { for (let j = 0; j < Math.round(d / 444); j++) lv.push(i % 2 ? 0 : 1); }); let i = 8; const bit = () => { const a = lv[i++], b = lv[i++]; return a > b ? 1 : 0; }; bit(); bit(); bit(); bit(); const tg = lv[i]; i += 4; let v = 0; for (let k = 0; k < 16; k++) v = v * 2 + bit(); return { tg, v }; };
  const a = dec(code("philips", "power")), b = dec(code("philips", "power"));
  assert.equal(a.v, 0x0c);
  assert.notEqual(a.tg, b.tg);
});
