// 🩺 Selvtest: ét tryk → hvad virker lige nu? Læser kun – skriver intet til KV og tænder intet.
import { aqaraStatus, aqaraSwitches } from "./aqara.mjs";
import { lightsPanel } from "./lights.mjs";
import { shopArea, searchOffers } from "./shop.mjs";
import { smsStored } from "./phone.mjs";
import { ecoConfigured, ecoList } from "./ecovacs.mjs";
import { melConfigured, melList } from "./melcloud.mjs";
import { anthConfigured, anthStatus } from "./anthbot.mjs";
import { tuyaConfigured, tuyaDevices } from "./tuya.mjs";
import { eweConnected, eweConfigured, eweDevices } from "./ewelink.mjs";
import { wizLamps, wizBoxInfo, boxAlive } from "./wiz.mjs";
import { fetchFullPrices } from "./extras.mjs";

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("svarede ikke inden " + ms / 1000 + " sek")), ms))]);
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${m} min siden` : m < 48 * 60 ? `${Math.round(m / 60)} t siden` : `${Math.round(m / 1440)} dage siden`;
};

export async function selfTest(env, deps = {}) {
  const tests = [
    ["🤖", "AI (Gemini)", async () => {
      if (!env.GEMINI_API_KEY) return { ok: false, msg: "GEMINI_API_KEY mangler i Cloudflare" };
      const r = await (deps.fetch || fetch)("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": env.GEMINI_API_KEY } });
      return r.ok ? { ok: true, msg: "Svarer" } : { ok: false, msg: "Fejl " + r.status };
    }],
    ["⚡", "Fulde elpriser (Growatt-appen)", async () => {
      if (!env.GROWATT_APP_KEY) return { ok: null, msg: "GROWATT_APP_KEY mangler – så viser Fnug kun spotprisen" };
      const t0 = Date.now();
      try {
        const pts = await (deps.fetchFullPrices || fetchFullPrices)(env, { timeoutMs: 20000 });
        const s = Math.round((Date.now() - t0) / 100) / 10;
        return { ok: true, msg: `${pts.length} priser · svarede på ${s} sek${s > 10 ? " (langsomt – Fnug giver op efter 12)" : ""}` };
      } catch (e) { return { ok: false, msg: e.message }; }
    }],
    ["💬", "SMS fra MacroDroid", async () => {
      if (!(await env.FNUG.get("smshook:key"))) return { ok: null, msg: "Ikke sat op endnu (⚙️ → SMS til Fnug)" };
      const list = await smsStored(env, deps);
      if (!list.length) return { ok: null, msg: "Ingen SMS modtaget endnu – send dig selv en test" };
      return { ok: true, msg: `${list.length} besked${list.length > 1 ? "er" : ""} · seneste ${ago(list[0].at)}` };
    }],
    ["🏠", "Aqara", async () => {
      const s = await aqaraStatus(env);
      if (!s.configured) return { ok: null, msg: "Nøgler mangler" };
      if (!s.connected) return { ok: false, msg: "Ikke forbundet – log ind igen under ⚙️" };
      const r = await (deps.aqaraSwitches || aqaraSwitches)(env);
      if (r.error) return { ok: false, msg: r.error };
      const on = r.items.filter((x) => x.on).length;
      return { ok: true, msg: `${r.items.length} kan styres (${on} tændt)${r.hidden && r.hidden.length ? ` · ${r.hidden.length} vises ikke` : ""}` };
    }],
    ["💡", "Govee", async () => {
      if (!env.GOVEE_API_KEY) return { ok: null, msg: "Ikke sat op" };
      const r = await (deps.lightsPanel || lightsPanel)(env);
      return { ok: true, msg: `${r.items.length} lys · ${r.items.filter((x) => x.on).length} tændt` };
    }],
    ["🧹", "Robotstøvsuger (Ecovacs)", async () => {
      if (!ecoConfigured(env)) return { ok: null, msg: "Ikke sat op (ECOVACS_AK)" };
      const list = await (deps.ecoList || ecoList)(env, deps.fetch);
      return list.length ? { ok: true, msg: list.map((r) => r.name).join(", ") } : { ok: false, msg: "Ingen robotter på kontoen" };
    }],
    ["🌡️", "Varmepumpe (MELCloud)", async () => {
      if (!melConfigured(env)) return { ok: null, msg: "Ikke sat op (⚙️ → Varmepumpe)" };
      const l = await (deps.melList || melList)(env, deps.fetch);
      return l.length ? { ok: !l.every((d) => d.offline), msg: l.map((d) => `${d.name}${d.offline ? " (offline)" : ""}`).join(", ") } : { ok: false, msg: "Ingen varmepumper på kontoen" };
    }],
    ["🌱", "Plæneklipper (Anthbot)", async () => {
      if (!anthConfigured(env)) return { ok: null, msg: "Ikke sat op (⚙️ → Plæneklipper)" };
      const r = await (deps.anthStatus || anthStatus)(env, deps.fetch);
      const m = (r && (r.mowers || r.devices || r.list)) || (Array.isArray(r) ? r : []);
      return m.length ? { ok: true, msg: m.map((x) => `${x.name}${x.status ? " · " + x.status : ""}`).join(", ").slice(0, 120) } : { ok: false, msg: "Ingen klippere på kontoen" };
    }],
    ["🔌", "Tuya (Spectrum, LDV, Nedis)", async () => {
      if (!tuyaConfigured(env)) return { ok: null, msg: "Ikke sat op" };
      const l = await (deps.tuyaDevices || tuyaDevices)(env);
      const items = Array.isArray(l) ? l : (l && l.items) || [];
      return { ok: true, msg: `${items.length} enheder` };
    }],
    ["🔘", "eWeLink (Sonoff)", async () => {
      if (!eweConfigured(env)) return { ok: null, msg: "Ikke sat op" };
      if (!(await eweConnected(env))) return { ok: false, msg: "Ikke forbundet – log ind igen under ⚙️" };
      const r = await (deps.eweDevices || eweDevices)(env);
      return { ok: true, msg: `${((r && r.items) || []).length} enheder` };
    }],
    ["💡", "WiZ-lys", async () => {
      const lamps = await wizLamps(env);
      if (!lamps.length) return { ok: null, msg: "Ingen WiZ-lys sat op" };
      const box = await wizBoxInfo(env);
      return boxAlive(box) ? { ok: true, msg: `${lamps.length} lys · hjemme-boksen svarer` } : { ok: false, msg: `${lamps.length} lys · hjemme-boksen har ikke meldt sig${box ? " siden " + ago(box.seen) : ""}` };
    }],
    ["🛒", "Tilbud (eTilbudsavis)", async () => {
      const area = await shopArea(env);
      if (!area) return { ok: false, msg: "Intet område – vælg et i Indkøb" };
      const offers = await (deps.searchOffers || searchOffers)(area, "mælk", deps.fetch);
      return offers.length ? { ok: true, msg: `${offers.length} tilbud på mælk omkring ${area.name || "dig"}` } : { ok: false, msg: `Ingen tilbud omkring ${area.name || "dig"} – eTilbudsavis dækker kun Danmark (vælg område i Indkøb)` };
    }],
    ["🌐", "Browser", async () => {
      if (!env.BROWSER) return { ok: false, msg: "Browser-binding mangler (kræver Workers Paid)" };
      const pp = deps.puppeteer || (await import("@cloudflare/puppeteer")).default;
      const b = await pp.launch(env.BROWSER);
      try {
        const page = await b.newPage();
        await page.goto("https://example.com", { waitUntil: "domcontentloaded", timeout: 15000 });
        const t = await page.title();
        return { ok: true, msg: `Kan åbne sider ("${t}")` };
      } finally { await b.close().catch(() => {}); }
    }],
    ["❤️", "Helbred (telefon)", async () => {
      const day = new Intl.DateTimeFormat("sv-SE", { timeZone: env.TZ || "Europe/Copenhagen" }).format(new Date());
      const rec = JSON.parse((await env.FNUG.get("health:" + day)) || "null");
      if (!rec) return { ok: null, msg: "Intet fra telefonen i dag endnu" };
      const bits = [rec.steps != null && `${rec.steps} skridt`, rec.hr && `puls ${rec.hr.avg || rec.hr}`, rec.sleep && "søvn"].filter(Boolean);
      return { ok: true, msg: bits.join(" · ") || "Modtaget" };
    }],
  ];
  const results = await Promise.all(tests.map(async ([icon, name, fn]) => {
    const t0 = Date.now();
    try { return { icon, name, ...(await withTimeout(fn(), 25000)), ms: Date.now() - t0 }; }
    catch (e) { return { icon, name, ok: false, msg: String((e && e.message) || e).slice(0, 140), ms: Date.now() - t0 }; }
  }));
  return { at: Date.now(), results, ok: results.filter((r) => r.ok).length, fail: results.filter((r) => r.ok === false).length };
}
