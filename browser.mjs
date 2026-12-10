// 🌐 Fnugs browser: Cloudflare Browser Rendering (binding BROWSER) styret af Gemini, ét trin ad gangen.
// Sikkerhed:
//  - Alt der sender/køber/booker/sletter (risky) stopper og venter på Lasses Ja i appen (med skærmbillede).
//  - Adgangskoder ligger krypteret i KV (login:<domæne>) og sendes ALDRIG til AI'en – Fnug skriver dem direkte i feltet.
//  - Det Lasse selv skriver (kortnummer, koder) sendes kun til siden – aldrig til AI'en, aldrig gemt.
//  - Kun http(s) til offentlige adresser.
import { seal, unseal } from "./core.mjs";

export const MAX_STEPS = 8;
const BUDGET_MS = 70000;
const KEEP_ALIVE = 600000; // 10 min – så Lasse kan nå at svare
export const RISKY_WORDS = /(køb|betal|bestil|book|reserv|bekræft|gennemfør|indsend|tilmeld|opret konto|afmeld|slet|place order|buy|pay|checkout|order now|confirm|submit|reserve|sign up|subscribe|delete|accept)/i;

export function safeUrl(u) {
  let x;
  const raw = String(u || "").trim();
  if (/^[a-z][\w+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return null; // file:, javascript:, data: osv.
  try { x = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw); } catch { return null; }
  if (!/^https?:$/.test(x.protocol)) return null;
  const h = x.hostname.toLowerCase();
  if (h === "localhost" || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.endsWith(".internal") || h.endsWith(".local")) return null;
  return x.toString();
}
export const domainOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

// Kører inde på siden: mærk synlige knapper/links/felter med et nummer og saml teksten
export function snapshotScript() {
  const out = [];
  let i = 0;
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.visibility !== "hidden" && s.display !== "none"; };
  document.querySelectorAll("[data-fnug]").forEach((e) => e.removeAttribute("data-fnug"));
  const els = document.querySelectorAll("a[href],button,input,select,textarea,[role=button],[role=link],[role=checkbox],[role=tab],[role=option],[onclick],label[for]");
  for (const el of els) {
    if (i >= 90 || !vis(el)) continue;
    if (el.tagName === "INPUT" && el.type === "hidden") continue;
    el.setAttribute("data-fnug", String(i));
    const label = (el.getAttribute("aria-label") || el.innerText || el.value || el.placeholder || el.name || el.title || el.getAttribute("alt") || "").replace(/\s+/g, " ").trim().slice(0, 70);
    const lab = el.id && document.querySelector(`label[for="${el.id}"]`);
    out.push({
      i, tag: el.tagName.toLowerCase(), type: el.type || el.getAttribute("role") || "",
      label: (lab ? lab.innerText.trim().slice(0, 40) + ": " : "") + (el.type === "password" ? "(adgangskode)" : label),
      ...(el.tagName === "A" ? { href: (el.getAttribute("href") || "").slice(0, 80) } : {}),
      ...(el.tagName === "SELECT" ? { options: [...el.options].slice(0, 15).map((o) => o.text.trim().slice(0, 30)) } : {}),
      ...(el.type === "checkbox" || el.type === "radio" ? { checked: el.checked } : {}),
      ...(/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.type !== "password" && el.value ? { value: el.value.slice(0, 40) } : {}),
      ...(/cc-|card|kort/i.test((el.autocomplete || "") + el.name + el.id + label) ? { payment: true } : {}),
    });
    i++;
  }
  return { url: location.href, title: document.title, text: (document.body ? document.body.innerText : "").replace(/\n{3,}/g, "\n\n").slice(0, 5000), els: out };
}

function prompt(state, snap) {
  const els = snap.els.map((e) => `[${e.i}] ${e.tag}${e.type ? "/" + e.type : ""} "${e.label}"${e.href ? " → " + e.href : ""}${e.options ? " valg: " + e.options.join(" | ") : ""}${e.checked != null ? (e.checked ? " ✓" : " ☐") : ""}${e.value ? ` = "${e.value}"` : ""}${e.payment ? " (BETALING)" : ""}`).join("\n");
  const hist = state.history.slice(-10).map((h, n) => `${n + 1}. ${h}`).join("\n") || "(ingen endnu)";
  return `Du styrer en rigtig webbrowser for ${state.owner || "Lasse"} og løser hans opgave trin for trin. Svar altid på dansk.
OPGAVE: ${state.task}
${state.answers ? "Lasse har svaret: " + state.answers + "\n" : ""}Gemte logins findes for: ${(state.logins || []).join(", ") || "ingen"}
HVAD DU HAR GJORT:
${hist}

SIDEN NU: ${snap.url}
TITEL: ${snap.title}
TEKST (forkortet):
${snap.text.slice(0, 4000)}

ELEMENTER DU KAN BRUGE:
${els || "(ingen)"}

Vælg ÉT næste trin. Regler:
- "goto" (url) for at åbne en side – brug gerne en søgemaskine som https://duckduckgo.com/html/?q=... hvis du ikke kender adressen.
- "click" (id), "type" (id + text; feltet ryddes først), "select" (id + text = valgmuligheden), "press" (text = "Enter"), "scroll", "back", "wait".
- risky=true på ALT der sender en formular, køber, betaler, booker, reserverer, sender beskeder, opretter konto, sletter, afmelder eller accepterer vilkår. Så stopper Fnug og spørger Lasse først.
- "login": når siden beder om login, og der er et gemt login for domænet. Skriv ALDRIG selv adgangskoder.
- "need_login": når siden kræver login, men der ikke er et gemt login (sæt domain).
- "ask": når du mangler oplysninger fra Lasse, eller der skal skrives kortnummer/koder (sæt "fields": [id'er] som Lasse selv udfylder, og "question").
- "done": når opgaven er løst eller ikke kan løses – "answer" er et kort, konkret svar til Lasse (priser, tider, links osv.).
- Accepter kun nødvendige cookies ("Kun nødvendige"/"Afvis") hvis en cookie-boks er i vejen.
- Brug ikke mere end nødvendigt; gentag ikke det samme trin.
Svar KUN med JSON: {"action":"...","id":0,"text":"","url":"","domain":"","risky":false,"fields":[],"question":"","say":"kort status til Lasse (højst 80 tegn)","answer":""}`;
}

async function decide(env, state, snap, shot, fetchImpl = fetch) {
  const parts = [{ text: prompt(state, snap) }];
  if (shot) parts.push({ inlineData: { mimeType: "image/jpeg", data: shot } });
  const models = [...new Set([env.BROWSER_MODEL || env.MODEL || "gemini-3.5-flash", "gemini-2.5-flash"])];
  let lastErr;
  for (const m of models) {
    try {
      const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 800, thinkingConfig: m.startsWith("gemini-3") ? { thinkingLevel: "low" } : { thinkingBudget: 256 } } }),
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) { lastErr = new Error("AI HTTP " + r.status); continue; }
      const d = await r.json();
      const t = (d.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
      return JSON.parse(t.replace(/^```json|```$/g, "").trim());
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("AI svarede ikke");
}

// Er dette trin "farligt"? AI'ens vurdering ELLER knappens tekst ELLER Enter i en formular
export function isRisky(action, snap) {
  if (!action) return false;
  if (action.risky) return true;
  const el = snap && snap.els.find((e) => e.i === Number(action.id));
  if (action.action === "click" && el && (RISKY_WORDS.test(el.label) || el.type === "submit")) return true;
  if (action.action === "press" && /enter/i.test(action.text || "") && snap && snap.els.some((e) => e.payment)) return true;
  return false;
}

async function savedLogin(env, domain) {
  const raw = await env.FNUG.get("login:" + domain);
  if (!raw) return null;
  try { return JSON.parse(await unseal(env, raw)); } catch { return null; }
}
export async function saveLogin(env, domain, user, pass) {
  const d = domainOf(safeUrl(domain) || "");
  if (!d || !user || !pass) throw new Error("Skriv side, brugernavn og adgangskode");
  await env.FNUG.put("login:" + d, await seal(env, JSON.stringify({ user: String(user).slice(0, 200), pass: String(pass).slice(0, 200) })));
  const list = new Set(await loginList(env)); list.add(d);
  await env.FNUG.put("logins", JSON.stringify([...list].slice(0, 50)));
  return { ok: true, domain: d };
}
export async function loginList(env) { try { return JSON.parse((await env.FNUG.get("logins")) || "[]"); } catch { return []; } }
export async function deleteLogin(env, domain) {
  await env.FNUG.delete("login:" + domain);
  await env.FNUG.put("logins", JSON.stringify((await loginList(env)).filter((d) => d !== domain)));
  return { ok: true };
}
const loginFor = (list, domain) => list.find((d) => domain === d || domain.endsWith("." + d)) || null;

// Udfør ét trin på siden
async function perform(page, a, env, snap) {
  const sel = (id) => `[data-fnug="${Number(id)}"]`;
  switch (a.action) {
    case "goto": {
      const u = safeUrl(a.url);
      if (!u) throw new Error("Ugyldig adresse");
      await page.goto(u, { waitUntil: "domcontentloaded", timeout: 25000 });
      break;
    }
    case "click": await page.click(sel(a.id)); break;
    case "type": await page.click(sel(a.id), { clickCount: 3 }).catch(() => {}); await page.type(sel(a.id), String(a.text || ""), { delay: 15 }); break;
    case "select": {
      const el = snap.els.find((e) => e.i === Number(a.id));
      const want = String(a.text || "").toLowerCase();
      await page.evaluate((s, w) => { const x = document.querySelector(s); const o = [...x.options].find((o) => o.text.toLowerCase().includes(w) || o.value.toLowerCase() === w); if (o) { x.value = o.value; x.dispatchEvent(new Event("change", { bubbles: true })); } }, sel(a.id), want);
      if (!el) throw new Error("Fandt ikke listen");
      break;
    }
    case "press": await page.keyboard.press(/enter/i.test(a.text || "") ? "Enter" : String(a.text || "Enter")); break;
    case "scroll": await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.8)); break;
    case "back": await page.goBack({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {}); break;
    case "wait": break;
    case "login": {
      const domain = domainOf(page.url());
      const key = loginFor(await loginList(env), domain);
      const cred = key && (await savedLogin(env, key));
      if (!cred) throw new Error("NEED_LOGIN:" + domain);
      const ok = await page.evaluate((u) => {
        const pw = document.querySelector('input[type="password"]');
        const user = [...document.querySelectorAll('input[type="email"],input[type="text"],input[autocomplete="username"],input[name*="user" i],input[name*="mail" i]')].find((x) => x.offsetParent);
        if (pw) pw.setAttribute("data-fnug-pw", "1");
        if (user) user.setAttribute("data-fnug-user", "1");
        return { pw: !!pw, user: !!user };
      });
      if (ok.user) { await page.click("[data-fnug-user]", { clickCount: 3 }).catch(() => {}); await page.type("[data-fnug-user]", cred.user, { delay: 10 }); }
      if (ok.pw) { await page.type("[data-fnug-pw]", cred.pass, { delay: 10 }); }
      if (!ok.pw && ok.user) { await page.keyboard.press("Enter"); } // to-trins login: først brugernavn
      break;
    }
    default: throw new Error("Ukendt trin: " + a.action);
  }
  await page.waitForNetworkIdle({ idleTime: 500, timeout: 6000 }).catch(() => {});
}

const describe = (a, snap) => {
  const el = snap && snap.els.find((e) => e.i === Number(a.id));
  return ({ goto: `Åbnede ${domainOf(a.url) || a.url}`, click: `Klikkede "${el ? el.label : a.id}"`, type: `Skrev i "${el ? el.label : a.id}"`, select: `Valgte "${a.text}"`, press: "Trykkede Enter", scroll: "Scrollede", back: "Gik tilbage", wait: "Ventede", login: "Loggede ind med gemt login" })[a.action] || a.action;
};

async function openBrowser(env, sessionId, deps) {
  const pp = deps.puppeteer || (await import("@cloudflare/puppeteer")).default;
  if (!env.BROWSER) throw new Error("Browseren er ikke slået til (mangler BROWSER i wrangler.toml)");
  let browser;
  if (sessionId) browser = await pp.connect(env.BROWSER, sessionId).catch(() => null);
  if (!browser) browser = await pp.launch(env.BROWSER, { keep_alive: KEEP_ALIVE });
  const pages = await browser.pages();
  const page = pages[0] || (await browser.newPage());
  await page.setViewport({ width: 1100, height: 900 }).catch(() => {});
  return { browser, page };
}

// Én omgang: kør trin indtil opgaven er løst, eller Fnug skal spørge Lasse
export async function browseRun(env, sid, opts = {}, deps = {}) {
  const raw = await env.FNUG.get("browse:" + sid);
  if (!raw) throw new Error("Browser-opgaven er udløbet – start forfra");
  const state = JSON.parse(raw);
  state.logins = await loginList(env);
  const t0 = Date.now();
  const { browser, page } = await openBrowser(env, state.sessionId, deps);
  state.sessionId = browser.sessionId ? browser.sessionId() : state.sessionId;
  const finish = async (status, extra = {}) => {
    const shot = await page.screenshot({ type: "jpeg", quality: 45, encoding: "base64" }).catch(() => "");
    let url = ""; try { url = page.url(); } catch {}
    Object.assign(state, { status, ...extra, url });
    const ended = ["done", "error", "stopped"].includes(status);
    if (ended) { await browser.close().catch(() => {}); state.sessionId = null; }
    else await browser.disconnect().catch(() => {});
    await env.FNUG.put("browse:" + sid, JSON.stringify(state), { expirationTtl: 1800 });
    return card(sid, state, shot);
  };
  try {
    // Lasse har sagt ja/nej til et ventende trin, eller udfyldt felter
    if (opts.approve !== undefined && state.pending) {
      const a = state.pending; state.pending = null;
      if (!opts.approve) { state.history.push("❌ Lasse sagde nej til: " + state.pendingText); return await finish("done", { answer: "Ok, jeg stoppede før det trin. Intet er sendt." }); }
      const snap0 = await page.evaluate(snapshotScript);
      await perform(page, a, env, snap0);
      state.history.push("✅ (godkendt) " + state.pendingText);
    }
    if (opts.fields && state.askFields) {
      const snap0 = await page.evaluate(snapshotScript);
      for (const [id, value] of Object.entries(opts.fields)) {
        if (!state.askFields.includes(Number(id)) || !snap0.els.some((e) => e.i === Number(id))) continue;
        await page.click(`[data-fnug="${Number(id)}"]`, { clickCount: 3 }).catch(() => {});
        await page.type(`[data-fnug="${Number(id)}"]`, String(value).slice(0, 200), { delay: 10 });
      }
      state.history.push("✍️ Lasse udfyldte selv " + Object.keys(opts.fields).length + " felt(er)"); // værdierne gemmes ikke
      state.askFields = null;
    }
    if (opts.answer) { state.answers = ((state.answers || "") + " " + String(opts.answer).slice(0, 300)).trim(); state.history.push("💬 Lasse svarede: " + String(opts.answer).slice(0, 120)); }
    if (state.history.length === 0 && state.startUrl) { await perform(page, { action: "goto", url: state.startUrl }, env, null); state.history.push(`Åbnede ${domainOf(state.startUrl)}`); }

    for (let step = 0; step < MAX_STEPS && Date.now() - t0 < BUDGET_MS; step++) {
      const snap = await page.evaluate(snapshotScript);
      const shot = await page.screenshot({ type: "jpeg", quality: 40, encoding: "base64" }).catch(() => null);
      const a = await (deps.decide || decide)(env, state, snap, shot);
      state.say = String(a.say || "").slice(0, 100);
      if (a.action === "done") return await finish("done", { answer: String(a.answer || a.say || "Færdig").slice(0, 1500) });
      if (a.action === "need_login") return await finish("login", { domain: domainOf(safeUrl(a.domain) || snap.url) || domainOf(snap.url) });
      if (a.action === "ask") {
        const fields = (a.fields || []).map(Number).filter((n) => snap.els.some((e) => e.i === n));
        return await finish("ask", { question: String(a.question || a.say || "Jeg mangler en oplysning").slice(0, 300), askFields: fields, askLabels: fields.map((n) => { const e = snap.els.find((x) => x.i === n); return { id: n, label: e.label, secret: !!e.payment || /kode|code|cvc|cvv|pin/i.test(e.label) }; }) });
      }
      if (isRisky(a, snap)) {
        state.pending = a; state.pendingText = describe(a, snap);
        const el = snap.els.find((e) => e.i === Number(a.id));
        state.confirmLabel = a.action === "click" ? `Trykke på "${el ? el.label : "knappen"}"` : a.action === "press" ? "Sende formularen (Enter)" : a.action === "type" ? `Skrive i "${el ? el.label : "feltet"}"` : describe(a, snap);
        return await finish("confirm", { confirmText: state.confirmLabel, reason: String(a.say || "").slice(0, 160) });
      }
      try { await perform(page, a, env, snap); }
      catch (e) {
        if (String(e.message).startsWith("NEED_LOGIN:")) return await finish("login", { domain: e.message.slice(11) });
        state.history.push(`⚠️ ${describe(a, snap)} mislykkedes: ${String(e.message).slice(0, 80)}`);
        continue;
      }
      state.history.push(describe(a, snap) + (a.say ? ` – ${a.say}` : ""));
    }
    return await finish("paused", { say: "Jeg er ikke færdig endnu – tryk Fortsæt" });
  } catch (e) {
    return await finish("error", { answer: "Browseren fejlede: " + String(e.message || e).slice(0, 200) });
  }
}

export async function browseStart(env, { task, url } = {}, deps = {}) {
  const t = String(task || "").trim().slice(0, 600);
  if (!t) throw new Error("Hvad skal jeg gøre på nettet?");
  const sid = crypto.randomUUID().slice(0, 12);
  const startUrl = url ? safeUrl(url) : null;
  await env.FNUG.put("browse:" + sid, JSON.stringify({ task: t, startUrl, history: [], owner: env.OWNER_NAME || "Lasse", at: Date.now() }), { expirationTtl: 1800 });
  return browseRun(env, sid, {}, deps);
}

export async function browseStop(env, sid, deps = {}) {
  const raw = await env.FNUG.get("browse:" + sid);
  if (!raw) return { ok: true };
  const s = JSON.parse(raw);
  if (s.sessionId) {
    try { const pp = deps.puppeteer || (await import("@cloudflare/puppeteer")).default; const b = await pp.connect(env.BROWSER, s.sessionId); await b.close(); } catch {}
  }
  await env.FNUG.delete("browse:" + sid);
  return { ok: true };
}

export function card(sid, s, shot) {
  return {
    type: "browser", sid, status: s.status, task: s.task, say: s.say || "", answer: s.answer || "",
    url: s.url || "", domain: s.domain || "", question: s.question || "", fields: s.askLabels || [],
    confirmText: s.confirmText || "", reason: s.reason || "", steps: (s.history || []).slice(-8), shot: shot || "",
  };
}
