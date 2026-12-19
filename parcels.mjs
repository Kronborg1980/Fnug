// 📦 Pakker: Fnug finder fragtmails i Gmail (PostNord, GLS, DAO, Bring, DHL, UPS …) og siger til,
// når en pakke kommer i dag eller kan hentes. Læser kun emne/afsender/uddrag – gemmer kun en kort status.
// KV: "parcel:now" (det widget/ur viser) og "parcel:seen" (hvad der allerede er sagt) – skrives kun ved ændringer.

import { trackList, addParcels, trackCron, TRACK_KEY } from "./track.mjs";

export const PARCEL_QUERY = 'newer_than:5d -category:promotions (from:(postnord OR gls OR dao OR bring OR dhl OR ups OR fedex OR instabox OR budbee OR airmee OR helthjem OR swipbox) OR subject:(pakke OR forsendelse OR levering OR afhentning OR "på vej" OR "out for delivery" OR "your order has shipped"))';

const CARRIERS = [["PostNord", /postnord/i], ["GLS", /\bgls\b/i], ["DAO", /\bdao\b/i], ["Bring", /\bbring\b/i], ["DHL", /\bdhl\b/i], ["UPS", /\bups\b/i], ["FedEx", /fedex/i], ["Instabox", /instabox/i], ["Budbee", /budbee/i], ["Airmee", /airmee/i]];
const RULES = [
  ["delivered", /(er (nu )?leveret|blev leveret|has been delivered|was delivered|afleveret)/i],
  ["pickup", /(klar til afhentning|kan (nu )?afhentes|ready for pick ?up|ligger klar|i (din )?pakkeboks|i pakkeshop|afhent din pakke)/i],
  ["today", /(leveres i dag|levering i dag|ude til levering|out for delivery|arriving today|kommer i dag|i dag mellem)/i],
  ["onway", /(på vej|afsendt|er sendt|undervejs|shipped|on its way|forventet levering|in transit|pakken er modtaget)/i],
];
const RANK = { onway: 1, today: 2, pickup: 3, delivered: 4 };
export const PARCEL_TEXT = { onway: "på vej", today: "kommer i dag", pickup: "klar til afhentning", delivered: "leveret" };

export function classifyMail(m) {
  const txt = `${m.subject || ""} ${m.snippet || ""}`;
  const who = `${m.from || ""} ${txt}`;
  let status = null;
  for (const [st, re] of RULES) if (re.test(txt)) { status = st; break; }
  if (!status) return null;
  const carrier = (CARRIERS.find(([, re]) => re.test(who)) || [null])[0];
  if (!carrier && !/pakke|forsendelse|levering|parcel|package|shipment/i.test(txt)) return null;
  const track = (txt.match(/\b(?=[A-Z0-9]*\d)[A-Z0-9]{10,24}\b/) || [])[0] || null;
  const shop = String(m.from || "").replace(/<.*>/, "").replace(/"/g, "").trim().slice(0, 30);
  return { id: track || m.id, track, status, carrier: carrier || shop || "Pakke", from: shop, subject: String(m.subject || "").slice(0, 80), date: m.date || "" };
}

// Én pakke kan få flere mails – behold den nyeste/mest fremskredne status pr. pakke
export function mergeParcels(mails) {
  const by = new Map();
  for (const m of mails) {
    const p = classifyMail(m);
    if (!p) continue;
    const old = by.get(p.id);
    if (!old || RANK[p.status] > RANK[old.status]) by.set(p.id, p);
  }
  return [...by.values()].sort((a, b) => RANK[b.status] - RANK[a.status]);
}

export function parcelLine(p) {
  return `📦 ${p.carrier}${p.from && p.from !== p.carrier ? " (" + p.from + ")" : ""}: ${PARCEL_TEXT[p.status]}`;
}

// Pakker Lasse har sagt er modtaget eller skal væk fra widgetten. Holdes ude i 30 dage.
export const GONE_KEY = "parcel:gone";
export async function goneList(env) {
  try { return JSON.parse((await env.FNUG.get(GONE_KEY)) || "[]"); } catch { return []; }
}
const norm = (s) => String(s || "").toLowerCase().replace(/\s/g, "");
/** Fjern pakker ud fra det Lasse siger: et trackingnummer, et fragtfirma, en butik eller "alle". */
export async function dismissParcels(env, match) {
  const want = norm(match);
  const now = await parcelsNow(env);
  const all = !want || ["alle", "all", "allepakker"].includes(want);
  const hit = now.list.filter((p) => all || [p.id, p.carrier, p.from].some((v) => v && (norm(v).includes(want) || want.includes(norm(v)))));
  if (!hit.length) return { removed: [], left: now.list };
  const gone = [...new Set([...(await goneList(env)), ...hit.map((p) => p.id)])].slice(-80);
  await env.FNUG.put(GONE_KEY, JSON.stringify(gone), { expirationTtl: 30 * 86400 });
  const left = now.list.filter((p) => !hit.includes(p));
  await env.FNUG.put("parcel:now", JSON.stringify({ list: left, at: Date.now() }), { expirationTtl: 6 * 86400 });
  // Stop også sporingen af dem hos fragtfirmaet
  const tracked = await trackList(env);
  if (tracked.some((x) => gone.includes(x.num))) await env.FNUG.put(TRACK_KEY, JSON.stringify(tracked.filter((x) => !gone.includes(x.num))), { expirationTtl: 40 * 86400 });
  return { removed: hit, left };
}

export async function parcelsNow(env) {
  try { return JSON.parse((await env.FNUG.get("parcel:now")) || "null") || { list: [], at: 0 }; } catch { return { list: [], at: 0 }; }
}

// deps.mailList() → mails fra alle Gmail-konti. Kører hvert 30. min kl. 7–21.
export async function parcelCron(env, { hm }, deps) {
  if (hm < "07:00" || hm > "21:00") return [];
  if ((await env.FNUG.get("set:parcels")) === "off") return [];
  const all = mergeParcels(await deps.mailList(PARCEL_QUERY));
  // 🚚 Trackingnumre følges videre hos fragtfirmaet, indtil pakken er leveret
  let tracked = await trackList(env);
  const add = addParcels(tracked, all.filter((p) => p.track));
  if (add.added.length) { tracked = add.list; await env.FNUG.put(TRACK_KEY, JSON.stringify(tracked), { expirationTtl: 40 * 86400 }); }
  const tr = await trackCron(env, { fetch: deps.fetch });
  tracked = tr.list;
  const live = new Map(tracked.filter((x) => x.desc).map((x) => [x.num, x])); // pakker fragtfirmaet selv svarer på
  const fromMail = all.filter((p) => p.status !== "delivered" && !live.has(p.id));
  const fromTrack = tracked.filter((x) => x.status !== "delivered").map((x) => ({ id: x.num, status: x.status === "problem" ? "onway" : x.status, carrier: x.carrier, from: x.from }));
  const gone = await goneList(env);
  const active = [...fromTrack, ...fromMail.filter((p) => !fromTrack.some((t) => t.id === p.id))].filter((p) => !gone.includes(p.id)).slice(0, 8);
  const now = { list: active.map(({ id, status, carrier, from }) => ({ id, status, carrier, from })) };
  const prev = await parcelsNow(env);
  if (JSON.stringify(prev.list) !== JSON.stringify(now.list)) await env.FNUG.put("parcel:now", JSON.stringify({ ...now, at: Date.now() }), { expirationTtl: 6 * 86400 });
  // Besked kun ved "kommer i dag" og "klar til afhentning", én gang pr. pakke og status
  const seen = JSON.parse((await env.FNUG.get("parcel:seen")) || "[]");
  const fresh = fromMail.filter((p) => (p.status === "today" || p.status === "pickup") && !seen.includes(p.id + ":" + p.status) && !gone.includes(p.id));
  if (!fresh.length) return tr.msgs;
  await env.FNUG.put("parcel:seen", JSON.stringify([...seen, ...fresh.map((p) => p.id + ":" + p.status)].slice(-60)), { expirationTtl: 14 * 86400 });
  const pick = fresh.some((p) => p.status === "pickup");
  return [...tr.msgs, {
    title: pick ? "📦 Pakke klar til afhentning" : "📦 Din pakke kommer i dag",
    body: fresh.map(parcelLine).join("\n").slice(0, 400) + " 🐹",
    tag: "parcels", url: "./#chat",
  }];
}
