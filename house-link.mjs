// 🏠 Husets puls: svarer huset overhovedet?
// To uafhængige kilder: Growatt-målingen (inverteren sender ca. hvert 5. min) og Aqara-enhederne.
// Er Growatt-målingen gammel OG ingen Aqara-enheder er online, er strøm eller internet i huset nok nede.
// Er kun den ene kilde nede, er det den tjeneste, der driller – ikke huset.

export const STALE_MIN = 20;

// "2026-12-27 21:05:00" i husets vægur (dansk tid) → millisekunder (UTC)
export function wallToMs(s, tz = "Europe/Copenhagen") {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || ""));
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  const offsetAt = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(t)).filter((x) => x.type !== "literal").map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  };
  const first = guess - offsetAt(guess);
  return guess - offsetAt(first);
}

export function growattAgeMin(energy, now = Date.now(), houseTz) {
  const t = energy && energy.measured ? wallToMs(energy.measured, houseTz) : null;
  return t ? Math.max(0, Math.round((now - t) / 60000)) : null;
}

// aqara: async () => liste af enheder med .online (kaldes kun, når Growatt ser død ud)
export async function houseLink({ energy, aqara, now = Date.now(), houseTz } = {}) {
  const age = energy && !energy.error ? growattAgeMin(energy, now, houseTz) : null;
  const gDown = age == null ? null : age > STALE_MIN;
  const out = { down: false, since: null, growatt_age_min: age, aqara_online: null, aqara_total: null, reason: "" };
  if (gDown === false) return out;
  let aDown = null;
  if (aqara) {
    try {
      const list = (await aqara()) || [];
      out.aqara_total = list.length;
      out.aqara_online = list.filter((d) => d.online).length;
      if (list.length) aDown = out.aqara_online === 0;
    } catch (_) { /* Aqara svarer ikke – så ved vi ikke mere */ }
  }
  if (gDown === true && aDown !== false) {
    out.down = true;
    out.since = wallToMs(energy.measured, houseTz);
    out.reason = aDown ? "Hverken Growatt eller Aqara har kontakt til huset" : "Growatt har ikke fået data fra huset";
  } else if (gDown === null && aDown === true) {
    out.down = true;
    out.reason = "Ingen Aqara-enheder er online";
  } else if (gDown === true) {
    out.reason = "Growatt har ikke fået data, men Aqara svarer – det er Growatt, der driller";
  }
  return out;
}

export const hhmm = (ms, tz) => new Intl.DateTimeFormat("da-DK", { timeZone: tz || "Europe/Copenhagen", hour: "2-digit", minute: "2-digit" }).format(new Date(ms)).replace(".", ":");
export function durationText(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return h < 24 ? `${h} t${r ? ` ${r} min` : ""}` : `${Math.floor(h / 24)} døgn ${h % 24} t`;
}

// Cron (hvert 5. min): besked, når kontakten forsvinder, og når den kommer igen. KV-skrivning kun ved ændring.
export async function houseLinkCron(env, deps) {
  const link = await houseLink(deps);
  const was = JSON.parse((await env.FNUG.get("house:link")) || "null") || { down: false };
  if (!!was.down === link.down) return { link, msgs: [] };
  const now = deps.now || Date.now();
  const since = link.down ? (link.since || now) : null;
  await env.FNUG.put("house:link", JSON.stringify({ down: link.down, since, at: now }), { expirationTtl: 60 * 86400 });
  if (link.down) {
    return { link, msgs: [{ title: "⚠️ Ingen kontakt til huset", body: `Huset har ikke svaret siden kl. ${hhmm(since, deps.tz)}. ${link.reason}. Strøm eller internet er nok nede – kameraer, lås og lys kan ikke styres imens.`, tag: "fnug-house", url: "./#huset" }] };
  }
  const gone = was.since ? ` efter ${durationText(now - was.since)}` : "";
  return { link, msgs: [{ title: "✅ Huset er tilbage", body: `Kontakten til huset kom igen${gone}.`, tag: "fnug-house", url: "./#huset" }] };
}
