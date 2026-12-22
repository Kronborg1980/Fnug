// 💡 WiZ: pærer og stik, der kun kan styres på husets eget wi-fi (UDP 38899). WiZ har ingen åben server-adgang.
// Hjemme sender Fnug-appen direkte til pæren. Når ingen er hjemme, gør "hjemme-boksen" det: en gammel Android-telefon
// i opladeren, der spørger /wiz/box hvert 45. sekund, om noget skal skiftes (app/…/HomeBox.java).
// Nyere pærer kræver signerede beskeder. Nøglen (WIZ_KEY, fra WiZ-appens "Local integrations") bliver på serveren:
// appen og boksen får kun den færdige, signerede besked, som pæren afviser efter 30 sekunder.
// KV: "wiz:lamps" [{id,name,dim}] · "wiz:w:<mac>" {on,bri,t} (ønsket tilstand, én nøgle pr. pære) · "wiz:box" {seen,st,warned}
const MAC = /^[0-9a-f]{12}$/;
export const BOX_ALIVE = 35 * 60e3, BOX_SAVE = 15 * 60e3, WANT_TTL = 6 * 3600;
const read = async (env, k, d) => { try { return JSON.parse((await env.FNUG.get(k)) || "null") ?? d; } catch { return d; } };
export const wizLamps = (env) => read(env, "wiz:lamps", []);
export const wizBoxInfo = (env) => read(env, "wiz:box", null);
export const boxAlive = (box, now = Date.now()) => !!box && now - box.seen < BOX_ALIVE;

export async function wizSave(env, list) {
  if (!Array.isArray(list)) throw new Error("Forkert format");
  const seen = new Set(), clean = [];
  for (const x of list.slice(0, 40)) {
    const id = String((x && x.id) || "").toLowerCase().replace(/[^0-9a-f]/g, "");
    if (!MAC.test(id) || seen.has(id)) continue;
    seen.add(id); clean.push({ id, name: String(x.name || "").trim().slice(0, 40) || "WiZ " + id.slice(-4), dim: x.dim !== false });
  }
  await env.FNUG.put("wiz:lamps", JSON.stringify(clean));
  return clean;
}

/** Besked til pæren. params bygges ét sted, for signaturen dækker præcis de tegn, der sendes. */
export async function wizMessage(env, { on, bri }, { sign = false, now = Date.now() } = {}) {
  const p = {};
  if (on !== undefined || bri !== undefined) p.state = on !== undefined ? !!on : true;
  if (bri !== undefined && p.state) { const b = Math.round(Number(bri)); if (!(b >= 1 && b <= 100)) throw new Error("Lysstyrke skal være 1-100"); p.dimming = Math.max(10, b); } // WiZ går ikke under 10 %
  if (p.state === undefined) throw new Error("Vælg tænd, sluk eller styrke");
  if (!sign) return JSON.stringify({ method: "setPilot", params: p });
  const hex = String(env.WIZ_KEY || "").trim();
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error("WiZ mangler hjemmets nøgle. Hent den på lys-siden under WiZ.");
  p.sigTs = Math.floor(now / 1000);
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(JSON.stringify(p)));
  return JSON.stringify({ method: "setPilot", env: "pro", params: p, hmac: btoa(String.fromCharCode(...new Uint8Array(mac))) });
}

/** Til lys-listen. Uden en levende hjemme-boks er de "kun hjemme" (local) – appen på wi-fi'et udfylder selv resten. */
export async function wizDevices(env, now = Date.now()) {
  const lamps = await wizLamps(env);
  if (!lamps.length) return { items: [], hidden: [], total: 0, box: false };
  const box = await wizBoxInfo(env), alive = boxAlive(box, now), st = (box && box.st) || {};
  const items = lamps.map((l) => {
    const s = st[l.id];
    return { kind: "wiz", id: l.id, res: "", name: l.name, dim: l.dim, plug: !l.dim, on: alive && s ? !!s.on : false, bri: s && s.bri ? s.bri : null, online: alive && !!s, ...(alive || env.IFTTT_KEY ? {} : { local: true }), ...(!alive && env.IFTTT_KEY ? { ifttt: [wizEvent(l.name, true), wizEvent(l.name, false)] } : {}) };
  });
  return { items, hidden: [], total: items.length, box: alive };
}

/** IFTTT-hændelse for en WiZ-pære, fx "Stue lampe" + tænd → "wiz_stue_lampe_on". */
export const wizEvent = (name, on) => "wiz_" + String(name || "lys").toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) + (on ? "_on" : "_off");

export async function wizSet(env, { id, on, bri } = {}, now = Date.now(), f = fetch) {
  if (!MAC.test(String(id))) throw new Error("Mangler enhed");
  if (!boxAlive(await wizBoxInfo(env), now)) {
    // 🌍 Ude: WiZ' egen sky via IFTTT (WiZ har en officiel IFTTT-tjeneste). Kræver et applet pr. hændelse.
    if (!env.IFTTT_KEY) throw new Error("WiZ kan kun styres hjemmefra via IFTTT – læg din IFTTT-nøgle under ⚙️ → IFTTT");
    const lamp = (await wizLamps(env)).find((l) => l.id === String(id).toLowerCase());
    const ev = wizEvent(lamp ? lamp.name : id, on !== false);
    const r = await f(`https://maker.ifttt.com/trigger/${ev}/with/key/${encodeURIComponent(env.IFTTT_KEY)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value1: bri || "" }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("IFTTT svarede " + r.status);
    return { ok: true, via: "ifttt", event: ev };
  }
  const w = JSON.parse(await wizMessage(env, { on, bri })).params;
  await env.FNUG.put("wiz:w:" + id, JSON.stringify({ on: w.state, ...(w.dimming ? { bri: w.dimming } : {}), t: now }), { expirationTtl: WANT_TTL });
  return { ok: true };
}

/** Hjemme-boksen melder pærernes tilstand og får det, der skal sendes nu. KV skrives kun ved ændring eller hvert kvarter. */
export async function wizBox(env, body = {}, now = Date.now()) {
  const lamps = await wizLamps(env), known = new Set(lamps.map((l) => l.id)), st = {};
  for (const [id, x] of Object.entries((body && body.states) || {})) if (known.has(id) && x) { const b = Math.round(Number(x.bri)); st[id] = { on: !!x.on, ...(b >= 1 && b <= 100 ? { bri: b } : {}) }; }
  const old = await wizBoxInfo(env), same = old && !old.warned && JSON.stringify(old.st || {}) === JSON.stringify(st);
  if (!same || now - old.seen > BOX_SAVE) await env.FNUG.put("wiz:box", JSON.stringify({ seen: now, st }));
  const wants = [];
  await Promise.all(lamps.map(async (l) => {
    const w = await read(env, "wiz:w:" + l.id, null);
    if (!w || now - w.t > WANT_TTL * 1000) return;
    const p = { on: w.on, ...(w.bri && w.on ? { bri: w.bri } : {}) };
    wants.push({ id: l.id, t: w.t, msg: await wizMessage(env, p, { now }), ...(env.WIZ_KEY ? { signed: await wizMessage(env, p, { sign: true, now }).catch(() => null) } : {}) });
  }));
  return { lamps: lamps.map((l) => l.id), wants, wait: 45 };
}
export async function wizBoxStop(env) { await env.FNUG.delete("wiz:box"); return { ok: true }; }

/** Boksen er gået i stå? Én besked – ikke en hvert 5. minut. */
export async function wizBoxCheck(env, now = Date.now()) {
  const box = await wizBoxInfo(env);
  if (!box || box.warned || boxAlive(box, now)) return [];
  await env.FNUG.put("wiz:box", JSON.stringify({ ...box, warned: true }));
  return [{ title: "💡 Hjemme-boksen svarer ikke", body: "WiZ-lyset kan ikke styres udefra lige nu. Tjek, at telefonen derhjemme har strøm og wi-fi.", tag: "wiz-box", url: "./#lys" }];
}
