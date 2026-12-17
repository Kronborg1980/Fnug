// 🎣 Phishing-vagt: vurderer om en mail ligner svindel (falsk Netflix, SKAT, PostNord, bank …).
// Ren regel-motor uden netværk, så den er hurtig, gratis og kan testes. AI'en får grundene som ekstra hjælp.

// Kendte afsendere → deres rigtige domæner (mail fra et underdomæne af dem er også ok)
export const BRANDS = [
  { name: "Netflix", words: ["netflix"], domains: ["netflix.com"] },
  { name: "SKAT", words: ["skat", "skattestyrelsen", "tax refund", "skatterefusion", "skattetilbage"], domains: ["skat.dk", "sktst.dk", "skattestyrelsen.dk"] },
  { name: "MitID", words: ["mitid", "nemid"], domains: ["mitid.dk", "nemid.nu", "digst.dk"] },
  { name: "Digital Post / borger.dk", words: ["digital post", "borger.dk", "e-boks", "eboks"], domains: ["borger.dk", "e-boks.dk", "e-boks.com", "digst.dk", "mitpost.dk"] },
  { name: "Udbetaling Danmark", words: ["udbetaling danmark"], domains: ["atp.dk", "borger.dk"] },
  { name: "Politiet", words: ["politiet", "rigspolitiet"], domains: ["politi.dk"] },
  { name: "PostNord", words: ["postnord", "post nord"], domains: ["postnord.dk", "postnord.com", "postnord.se", "postnord.no"] },
  { name: "GLS", words: ["gls"], domains: ["gls-group.eu", "gls-group.com", "gls.dk", "gls-pakkeshop.dk"] },
  { name: "DAO", words: ["dao "], domains: ["dao.as"] },
  { name: "DHL", words: ["dhl"], domains: ["dhl.com", "dhl.dk", "dhl.de"] },
  { name: "Bring", words: ["bring "], domains: ["bring.dk", "bring.com", "bring.no"] },
  { name: "UPS", words: ["ups "], domains: ["ups.com"] },
  { name: "Danske Bank", words: ["danske bank"], domains: ["danskebank.dk", "danskebank.com"] },
  { name: "Nordea", words: ["nordea"], domains: ["nordea.dk", "nordea.com"] },
  { name: "Jyske Bank", words: ["jyske bank"], domains: ["jyskebank.dk"] },
  { name: "Spar Nord", words: ["spar nord"], domains: ["sparnord.dk"] },
  { name: "Nykredit", words: ["nykredit"], domains: ["nykredit.dk"] },
  { name: "MobilePay", words: ["mobilepay"], domains: ["mobilepay.dk", "mobilepay.fi", "vippsmobilepay.com"] },
  { name: "PayPal", words: ["paypal"], domains: ["paypal.com", "paypal.dk"] },
  { name: "Apple", words: ["apple id", "icloud", "apple"], domains: ["apple.com", "icloud.com", "email.apple.com"] },
  { name: "Microsoft", words: ["microsoft", "outlook", "office 365", "onedrive"], domains: ["microsoft.com", "microsoftonline.com", "office.com", "outlook.com", "live.com"] },
  { name: "Google", words: ["google", "gmail"], domains: ["google.com", "accounts.google.com", "youtube.com"] },
  { name: "Facebook", words: ["facebook", "meta business"], domains: ["facebookmail.com", "facebook.com", "meta.com", "support.facebook.com"] },
  { name: "Instagram", words: ["instagram"], domains: ["instagram.com", "mail.instagram.com", "facebookmail.com"] },
  { name: "Amazon", words: ["amazon"], domains: ["amazon.com", "amazon.de", "amazon.co.uk", "amazon.se", "amazon.fr", "amazon.nl", "amazon.es", "amazon.it"] },
  { name: "Spotify", words: ["spotify"], domains: ["spotify.com"] },
  { name: "Disney+", words: ["disney+", "disney plus", "disneyplus"], domains: ["disneyplus.com", "disney.com", "mail.disneyplus.com"] },
  { name: "HBO Max", words: ["hbo max", "hbomax"], domains: ["max.com", "hbomax.com", "hbo.com"] },
  { name: "Viaplay", words: ["viaplay"], domains: ["viaplay.com", "viaplay.dk", "viaplaygroup.com"] },
  { name: "TV 2", words: ["tv 2 play", "tv2 play"], domains: ["tv2.dk"] },
  { name: "Tesla", words: ["tesla"], domains: ["tesla.com"] },
  { name: "DBA", words: ["dba.dk", "den blå avis"], domains: ["dba.dk"] },
  { name: "Norlys", words: ["norlys"], domains: ["norlys.dk"] },
  { name: "Smyril Line", words: ["smyril line"], domains: ["smyrilline.com", "smyrilline.fo", "smyrilline.dk"] },
];

const FREEMAIL = ["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.dk", "live.dk", "live.com", "yahoo.com", "yahoo.dk", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.net", "mail.com", "yandex.ru", "mail.ru"];
const SHORTENERS = ["bit.ly", "tinyurl.com", "t.ly", "is.gd", "cutt.ly", "rebrand.ly", "shorturl.at", "rb.gy", "tiny.cc", "ow.ly", "buff.ly", "s.id", "t.co", "goo.su", "qrco.de"];
const BAD_TLDS = ["top", "xyz", "icu", "click", "live", "shop", "ru", "cn", "zip", "mov", "monster", "rest", "cfd", "sbs", "buzz", "cyou", "quest", "bond", "lol", "tk", "ml", "ga", "cf", "gq", "work", "support", "help"];
const URGENT = [
  /suspender|spærret|blokeret|lukket ned|lukkes|deaktiver/i,
  /bekræft (din|dine|venligst)|verificer|opdater (din|dine) (oplysninger|betaling|kort)/i,
  /betaling(en)? (mislykke|fejle|afvist)|kunne ikke (trække|gennemføre)/i,
  /inden for 24 timer|inden 24 timer|inden 48 timer|straks|omgående|sidste (chance|advarsel)/i,
  /refusion|tilbagebetaling|du har penge til gode|tax refund/i,
  /toldgebyr|fragtgebyr|pakken (venter|kan ikke leveres)|leveringsgebyr/i,
  /your account (has been|will be) (suspended|locked|closed)|verify your (account|identity)|payment (failed|declined)/i,
];

/** "Netflix <info@mail.netflix.com>" → { name, addr, domain } */
export function parseFrom(from = "") {
  const s = String(from);
  const m = s.match(/<([^>]+)>/);
  const addr = (m ? m[1] : s).trim().toLowerCase().replace(/^mailto:/, "");
  const name = (m ? s.slice(0, m.index) : "").replace(/["']/g, "").trim();
  const domain = addr.includes("@") ? addr.split("@").pop().replace(/[>\s]/g, "") : "";
  return { name, addr, domain };
}

/** Registrérbart domæne – groft (dækker .co.uk o.l.) */
export function baseDomain(host = "") {
  const h = String(host).toLowerCase().replace(/\.$/, "");
  const p = h.split(".");
  if (p.length <= 2) return h;
  const two = p.slice(-2).join(".");
  if (/^(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(two)) return p.slice(-3).join(".");
  return two;
}

const isOf = (host, domains) => domains.some((d) => host === d || host.endsWith("." + d));

/** Links i HTML/tekst: [{ href, host, text }] */
export function extractLinks(html = "", text = "") {
  const out = [];
  const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 60) {
    const href = m[1].trim();
    const t = m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    out.push({ href, text: t });
  }
  const re2 = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
  while ((m = re2.exec(text)) && out.length < 80) out.push({ href: m[0], text: "" });
  return out
    .map((l) => {
      try { const u = new URL(l.href); return /^https?:$/.test(u.protocol) ? { ...l, host: u.hostname.toLowerCase() } : null; } catch { return null; }
    })
    .filter(Boolean);
}

/**
 * Vurdér en mail. Input: { from, replyTo, subject, snippet, body, html, auth }
 * auth = Authentication-Results/Received-SPF-header(e) som tekst.
 * Svar: { level: "ok"|"suspicious"|"danger", score, brand, reasons: [...] }
 */
export function phishCheck(m = {}) {
  const reasons = [];
  let score = 0;
  const add = (pts, why) => { score += pts; if (!reasons.includes(why)) reasons.push(why); };
  const f = parseFrom(m.from);
  const fromBase = baseDomain(f.domain);
  const hay = `${f.name} ${m.subject || ""} ${m.snippet || ""}`.toLowerCase();
  const bodyText = `${m.subject || ""} ${m.snippet || ""} ${String(m.body || "").slice(0, 4000)}`;

  // 1) Udgiver sig for at være et kendt firma, men mailen kommer et andet sted fra
  let brand = null;
  for (const b of BRANDS) {
    const inName = b.words.some((w) => `${f.name.toLowerCase()} `.includes(w.trim()) );
    const inText = b.words.some((w) => hay.includes(w));
    if (!(inName || inText)) continue;
    if (f.domain && isOf(f.domain, b.domains)) { brand = null; break; } // ægte afsender
    if (inName || /konto|account|betaling|payment|abonnement|subscription|pakke|parcel|refusion|login|adgangskode|password/i.test(hay)) { brand = b; break; }
  }
  if (brand && f.domain) {
    if (FREEMAIL.includes(f.domain)) add(55, `Udgiver sig for at være ${brand.name}, men er sendt fra en privat ${f.domain}-adresse`);
    else add(45, `Nævner ${brand.name}, men afsenderen er ${f.domain} – ikke ${brand.domains[0]}`);
  }
  // Domæne der ligner et brand (netflix-konto.com, skat-dk.info)
  for (const b of BRANDS) {
    const key = b.domains[0].split(".")[0];
    if (key.length >= 4 && fromBase.includes(key) && !isOf(f.domain, b.domains)) { add(40, `Afsenderdomænet ${f.domain} ligner ${b.name}, men er falsk`); brand = brand || b; break; }
  }
  if (/xn--/.test(f.domain)) add(30, `Afsenderdomænet bruger forklædte bogstaver (${f.domain})`);

  // 2) Afsender-tjek fra mailserveren (SPF/DKIM/DMARC)
  const auth = String(m.auth || "").toLowerCase();
  if (/dmarc=fail/.test(auth)) add(40, "Mailserveren kunne ikke bekræfte afsenderen (DMARC fejlede)");
  else if (/spf=(fail|softfail)/.test(auth) && /dkim=(fail|none)/.test(auth)) add(25, "Afsenderen kunne ikke bekræftes (SPF og DKIM fejlede)");

  // 3) Svar går et andet sted hen
  const rt = parseFrom(m.replyTo);
  if (rt.domain && f.domain && baseDomain(rt.domain) !== fromBase) add(15, `Svar går til ${rt.domain}, ikke til afsenderen`);

  // 4) Links
  const links = extractLinks(m.html || "", m.body || "");
  let bad = 0;
  for (const l of links) {
    if (bad >= 3) break;
    const lb = baseDomain(l.host);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(l.host)) { add(30, `Link går til en IP-adresse (${l.host})`); bad++; continue; }
    if (/xn--/.test(l.host)) { add(30, `Link med forklædte bogstaver (${l.host})`); bad++; continue; }
    if (SHORTENERS.includes(l.host)) { add(15, `Skjult link via ${l.host}`); bad++; continue; }
    const shown = (l.text.match(/\b([a-z0-9-]+\.)+[a-z]{2,}\b/i) || [])[0];
    if (shown && !/@/.test(l.text) && baseDomain(shown.toLowerCase()) !== lb) { add(25, `Link viser "${shown}" men går til ${l.host}`); bad++; continue; }
    if (brand && !isOf(l.host, brand.domains) && new RegExp(brand.domains[0].split(".")[0], "i").test(l.host)) { add(30, `Link til falsk ${brand.name}-side (${l.host})`); bad++; continue; }
    const tld = l.host.split(".").pop();
    if (brand && BAD_TLDS.includes(tld)) { add(15, `Link til et usædvanligt domæne (${l.host})`); bad++; }
  }
  if (BAD_TLDS.includes(f.domain.split(".").pop()) && brand) add(15, `Afsenderen bruger et usædvanligt domæne (.${f.domain.split(".").pop()})`);

  // 5) Pres og hast (tæller kun lidt alene)
  const hits = URGENT.filter((r) => r.test(bodyText)).length;
  if (hits) add(Math.min(20, hits * 10), "Skynder på dig eller truer med at lukke noget");

  score = Math.min(100, score);
  const level = score >= 60 ? "danger" : score >= 30 ? "suspicious" : "ok";
  return { level, score, brand: brand ? brand.name : null, reasons: reasons.slice(0, 4) };
}

/** Kort dansk advarsel til push/chat */
export function phishMessage(r, m = {}) {
  const who = r.brand ? `falsk ${r.brand}` : "svindel";
  const subj = String(m.subject || "").slice(0, 60);
  return {
    title: r.level === "danger" ? `⚠️ Falsk mail` : `🤔 Mistænkelig mail`,
    body: `${r.level === "danger" ? "Ligner" : "Kan være"} ${who}${subj ? `: "${subj}"` : ""}. ${r.reasons[0] || ""}. Tryk ikke på links.`.replace(/\.\./g, ".").slice(0, 220),
  };
}
