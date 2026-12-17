// 🚚 Pakke-sporing der bliver ved: når Fnug ser et trackingnummer i en mail, følger den pakken
// hos fragtfirmaet, indtil den er leveret – og siger til, hver gang status skifter.
// Kun officielle sporings-API'er med Lasses egen nøgle (Cloudflare Secret):
//   SHIP24_KEY  – Ship24 (gratis plan, alle danske fragtfirmaer)   eller
//   TRACK17_KEY – 17TRACK
// Uden nøgle følger Fnug pakkerne ud fra fragtmails, som før.
// KV "parcel:track" = [{ num, carrier, from, status, desc, where, at, checked, added }] – skrives kun ved ændringer.

export const TRACK_KEY = "parcel:track";
const MAX = 15;
const POLL_MS = 2 * 3600e3;   // tjek hver 2. time
const GIVE_UP = 30 * 86400e3; // stop efter 30 dage

export const TRACK_TEXT = { onway: "på vej", today: "kommer i dag", pickup: "klar til afhentning", delivered: "leveret", problem: "problem med leveringen" };

export function trackUrl(carrier, num) {
  const n = encodeURIComponent(num);
  switch (String(carrier || "").toLowerCase()) {
    case "postnord": return `https://tracking.postnord.com/dk/?id=${n}`;
    case "gls": return `https://gls-group.com/DK/da/find-pakke/?match=${n}`;
    case "dao": return `https://www.dao.as/privat/find-din-pakke?stregkode=${n}`;
    case "bring": return `https://tracking.bring.com/tracking/${n}`;
    case "dhl": return `https://www.dhl.com/dk-da/home/tracking.html?tracking-id=${n}`;
    case "ups": return `https://www.ups.com/track?tracknum=${n}`;
    default: return `https://t.17track.net/da#nums=${n}`;
  }
}

// Kun noget der ligner et rigtigt trackingnummer (bogstaver/tal, 10–30 tegn, mindst 6 cifre)
export function looksLikeTracking(s) {
  const v = String(s || "");
  return /^[A-Z0-9]{10,30}$/.test(v) && (v.match(/\d/g) || []).length >= 6;
}

export async function trackList(env) {
  try { return JSON.parse((await env.FNUG.get(TRACK_KEY)) || "[]"); } catch { return []; }
}

/** Nye pakker fra mails (eller Lasse selv) føjes til listen. Svar: { list, added } */
export function addParcels(list, parcels, now = Date.now()) {
  const out = list.slice(), added = [];
  for (const p of parcels) {
    const num = String(p.num || p.track || "").toUpperCase().replace(/\s/g, "");
    if (!looksLikeTracking(num) || out.some((x) => x.num === num)) continue;
    if (p.status === "delivered") continue;
    const it = { num, carrier: String(p.carrier || "Pakke").slice(0, 20), from: String(p.from || "").slice(0, 30), status: p.status || "onway", desc: "", where: "", at: now, checked: 0, added: now };
    out.unshift(it); added.push(it);
  }
  return { list: out.slice(0, MAX), added };
}

// ---- Fragtfirmaer ----
const S17 = { InfoReceived: "onway", InTransit: "onway", OutForDelivery: "today", AvailableForPickup: "pickup", Delivered: "delivered", DeliveryFailure: "problem", Exception: "problem" };

export function parse17(data) {
  const out = {};
  for (const a of data?.data?.accepted || []) {
    const ti = a.track_info || {};
    const st = S17[ti.latest_status?.status];
    const ev = ti.latest_event || {};
    if (!st && !ev.description) continue;
    out[String(a.number).toUpperCase()] = { status: st || null, desc: String(ev.description || "").slice(0, 120), where: String(ev.location || "").slice(0, 40), time: ev.time_iso || "" };
  }
  return out;
}

const S24 = { pending: "onway", info_received: "onway", in_transit: "onway", out_for_delivery: "today", available_for_pickup: "pickup", delivered: "delivered", failed_attempt: "problem", exception: "problem" };
export function parse24(data) {
  const t = (data?.data?.trackings || [])[0];
  if (!t) return null;
  const ev = (t.events || [])[0] || {};
  const status = S24[t.shipment?.statusMilestone] || null;
  if (!status && !ev.status) return null;
  return { status, desc: String(ev.status || "").slice(0, 120), where: String(ev.location || "").slice(0, 40), time: ev.occurrenceDatetime || "" };
}

async function fetchJson(fetchFn, url, opt) {
  const r = await fetchFn(url, { ...opt, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Sporing ${r.status}`);
  return r.json();
}

/** Spørg fragtfirmaerne. Svar: { NUM: { status, desc, where } } */
export async function lookup(env, items, fetchFn = fetch) {
  const res = {};
  if (env.SHIP24_KEY) {
    const headers = { Authorization: "Bearer " + env.SHIP24_KEY, "Content-Type": "application/json; charset=utf-8" };
    for (const it of items.slice(0, 10)) {
      try {
        // Første gang oprettes en "tracker" (tæller én pakke på planen) – derefter hentes kun resultater
        const d = it.reg
          ? await fetchJson(fetchFn, `https://api.ship24.com/public/v1/trackers/search/${encodeURIComponent(it.num)}/results`, { headers })
          : await fetchJson(fetchFn, "https://api.ship24.com/public/v1/trackers/track", { method: "POST", headers, body: JSON.stringify({ trackingNumber: it.num }) });
        it.reg = 1;
        const r = parse24(d);
        if (r) res[it.num] = r;
      } catch {}
    }
    return res;
  }
  const rest = items.filter((x) => !res[x.num]);
  if (env.TRACK17_KEY && rest.length) {
    const headers = { "17token": env.TRACK17_KEY, "Content-Type": "application/json" };
    const fresh = rest.filter((x) => !x.reg);
    if (fresh.length) {
      try { await fetchJson(fetchFn, "https://api.17track.net/track/v2.2/register", { method: "POST", headers, body: JSON.stringify(fresh.map((x) => ({ number: x.num }))) }); fresh.forEach((x) => (x.reg = 1)); } catch {}
    }
    try { Object.assign(res, parse17(await fetchJson(fetchFn, "https://api.17track.net/track/v2.2/gettrackinfo", { method: "POST", headers, body: JSON.stringify(rest.slice(0, 40).map((x) => ({ number: x.num }))) }))); } catch {}
  }
  return res;
}

export function trackLine(p) {
  return `📦 ${p.carrier}${p.from && p.from !== p.carrier ? " (" + p.from + ")" : ""}: ${TRACK_TEXT[p.status] || p.status}${p.desc ? " – " + p.desc : ""}${p.where ? ", " + p.where : ""}`;
}

/**
 * Køres fra pakke-cron. Tjekker højst hver 2. time pr. pakke. Svar: { list, msgs }
 */
export async function trackCron(env, deps = {}, now = Date.now()) {
  let list = await trackList(env);
  const before = JSON.stringify(list);
  list = list.filter((x) => now - x.added < GIVE_UP && !(x.status === "delivered" && now - x.at > 2 * 86400e3));
  const due = list.filter((x) => x.status !== "delivered" && now - (x.checked || 0) >= POLL_MS);
  const msgs = [];
  if (due.length) {
    const res = await lookup(env, due, deps.fetch || fetch);
    for (const it of due) {
      it.checked = now;
      const r = res[it.num];
      if (!r) continue;
      const changed = r.status && r.status !== it.status;
      if (r.desc) it.desc = r.desc;
      if (r.where) it.where = r.where;
      if (changed) {
        it.status = r.status; it.at = now;
        msgs.push({ title: r.status === "delivered" ? "📦 Pakken er leveret" : r.status === "pickup" ? "📦 Pakke klar til afhentning" : r.status === "today" ? "📦 Din pakke kommer i dag" : r.status === "problem" ? "📦 Problem med en pakke" : "📦 Nyt om din pakke", body: trackLine(it).slice(0, 220) + " 🐹", tag: "track-" + it.num, url: "./#w=parcel" });
      }
    }
  }
  // Gem kun når noget er ændret, eller når der er tjekket (højst hver 2. time) – så KV-skrivninger holdes lave
  if (due.length || JSON.stringify(list) !== before) await env.FNUG.put(TRACK_KEY, JSON.stringify(list), { expirationTtl: 40 * 86400 });
  return { list, msgs };
}
