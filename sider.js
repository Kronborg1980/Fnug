/* 🧭 Fnugs sider "Huset" og "Mere" + indstillinger i seks korte dele.
   Bruger $, esc, call, toast, prefs, store, openSheet m.fl. fra index.html (samme globale rum). */
const ICO = {
  ok: "M5 12.5l4.5 4.5L19 7.5", kopi: "M9 9h11v11H9zM5 15H4V4h11v1", sol: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2", batt: "M4 8h14v8H4zM21 11v2M7 11v2M10 11v2M13 11v2", toej: "M8 4l4 2 4-2 5 4-3 3-2-1v10H8V10l-2 1-3-3z",
  dag: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4", husk: "M9 6h11M9 12h11M9 18h11M4 6l1 1 1.8-2M4 12l1 1 1.8-2M4 18l1 1 1.8-2",
  hus: "M4 11l8-7 8 7v9H4zM10 20v-5h4v5", mere: "M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z", lys: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1 1.3 1 2.1V16h5.6v-.3c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z",
  varme: "M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v8", stoev: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9.5h.01M8 15c1.2 1 2.5 1.5 4 1.5s2.8-.5 4-1.5", klip: "M3 16h13a5 5 0 0 0-5-6H6zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM20 19v-4M22 19v-2",
  kam: "M4 8h11v8H4zM15 11l5-3v8l-5-3", tv: "M4 6h16v10H4zM9 20h6", strom: "M13 3L6 13h5l-1 8 7-10h-5z", bil: "M4 16v-3l2-5h12l2 5v3zM4 13h16M7 18v-2M17 18v-2", uge: "M5 20V10M10 20V5M15 20v-8M20 20V8", kort: "M4 6h16v12H4zM8 10h3v3H8zM14 10h2M14 14h2",
  regn: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  klokke: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4", net: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", hjerne: "M12 5a3 3 0 0 0-5.5 1.5A3.5 3.5 0 0 0 5 13a3.5 3.5 0 0 0 3 5.5A3 3 0 0 0 12 18zM12 5a3 3 0 0 1 5.5 1.5A3.5 3.5 0 0 1 19 13a3.5 3.5 0 0 1-3 5.5A3 3 0 0 1 12 18z",
  koek: "M5 10h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM3 10h18M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2", hukom: "M7 3h10v18l-5-4-5 4z", ide: "M12 4l1.8 4.7L18.5 10l-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.3zM18 16l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z", mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  stik: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4", stemme: "M5 9v6h3l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11", tlf: "M8 3h8v18H8zM11 18h2", hjaelp: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5h.01",
  frem: "M9 5l7 7-7 7", play: "M8 5l11 7-11 7z", pause: "M9 5v14M15 5v14", hjem: "M4 11l8-7 8 7v9H4zM9 14l2.2 2.2L15.5 12", plus: "M12 6v12M6 12h12", minus: "M6 12h12", ur: "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3M12 9.5V12l1.5 1.5", ring: "M6 4h4l1.5 4.5L9 10a11 11 0 0 0 5 5l1.5-2.5L20 14v4a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2z",
  sms: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5", noegle: "M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9M18 12v3M15 12v2", maane: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z", vaek: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4", rutine: "M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5",
  laas: "M7.5 11V8a4.5 4.5 0 0 1 9 0v3M5.5 11h13v10h-13zM12 15v2.5", aaben: "M7.5 11V8a4.5 4.5 0 0 1 8.7-1.6M5.5 11h13v10h-13zM12 15v2.5",
};
const ico = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[n] || ICO.ide}"/></svg>`;
const HUS = { d: null, at: 0, busy: false };
const gr = (x) => (x == null ? "?" : String(Math.round(x * 10) / 10).replace(".", ","));

/* ================= HUSET ================= */
async function loadHus(force) {
  if (HUS.busy || (!force && Date.now() - HUS.at < 60e3)) return; HUS.busy = true;
  try { const [h] = await Promise.all([call("/home", {}), RT ? null : rtLoad().catch(() => null)]); HUS.d = h; HUS.at = Date.now(); store.set("fnug.hus", h); } catch (e) { if (tab === "vHuset") toast(e.message); }
  HUS.busy = false; if (tab === "vHuset") renderHus();
  if (window.FnugLys && (await FnugLys.refresh()) && tab === "vHuset") renderHus();
}
const stepBtn = (act, icon, label, warn) => `<button class="hb" data-do='${esc(JSON.stringify(act))}'${warn ? ` data-warn="${esc(warn)}"` : ""}>${ico(icon)}${label}</button>`;
function lysKort() {
  const l = window.FnugLys && FnugLys.peek(), on = todayData && todayData.tryg;
  return `<section class="lk"><button class="lkh" data-go="lys"><span class="lki">${ico("lys")}</span><span><b>Lys</b><small>${!l || !l.total ? "Tryk for at forbinde dine lamper" : l.on ? `${l.on} af ${l.total} tændt` : "Alt er slukket"}</small></span>${ico("frem")}</button>
    ${l && l.rooms.length ? `<div class="lkr">${l.rooms.map((r) => `<button data-room="${esc(r.id)}" aria-pressed="${r.on}">${esc(r.name)}</button>`).join("")}</div>` : ""}
    <button class="lkv${on ? " on" : ""}" data-go="vaek">${ico("vaek")}<span>Vi er væk</span><em>${on ? "Slået til" : "Slået fra"}</em></button></section>`;
}
/* 🚪 Hoveddør (Aqara-lås): låse = ét tryk, låse op = kun her med fingeraftryk/telefonens kode */
function doorKort(h) {
  const list = (h.door && h.door.list) || [];
  if (!list.length) return h.door && h.door.error ? `<div class="card dev"><div class="dvh"><span class="di2">${ico("laas")}</span><div><b>Hoveddør</b><small class="bad">${esc(h.door.error)}</small></div></div></div>` : "";
  return list.map((l) => {
    const st = l.state === "låst" ? "laast" : l.state === "ulåst" ? "aaben" : "ukendt";
    const line = [!l.online ? "Svarer ikke" : l.state === "låst" ? "Låst" : l.state === "ulåst" ? "Ulåst" : "Ukendt", l.door === "åben" ? "døren står åben" : l.door === "lukket" ? "døren er lukket" : l.door === "sidder fast" ? "låsen sidder fast" : ""].filter(Boolean).join(" · ");
    return `<section class="dk ${st}"><div class="dkh"><span class="dki">${ico(st === "aaben" ? "aaben" : "laas")}</span><div><b>${esc(l.name || "Hoveddør")}</b><small>${esc(line)}</small></div></div>
      <div class="dkb">${l.canLock ? `<button class="hb" data-door="lock" data-id="${esc(l.id)}"${l.state === "låst" ? " disabled" : ""}>${ico("laas")}Lås</button>` : `<button class="hb" data-door="howlock">${ico("laas")}Lås</button>`}${l.canUnlock ? `<button class="hb dko" data-door="unlock" data-id="${esc(l.id)}" data-name="${esc(l.name || "Hoveddøren")}">${ico("aaben")}Lås op</button>` : `<button class="hb" data-door="nounlock">${ico("aaben")}Lås op</button>`}</div></section>`;
  }).join("");
}
async function doorLock(id, b) {
  b.disabled = true;
  try { const r = await call("/door/lock", { id }); toast(r.message); const l = (HUS.d.door.list || []).find((x) => x.id === id); if (l) l.state = "låst"; renderHus(); setTimeout(() => { HUS.at = 0; if (tab === "vHuset") loadHus(true); }, 6000); }
  catch (e) { toast(e.message); b.disabled = false; }
}
function doorUnlockSheet(id, name) {
  openSheet(`<div class="dsh"><span class="dki big">${ico("aaben")}</span><h3>Lås ${esc(name.toLowerCase().startsWith("hoved") ? "hoveddøren" : name)} op?</h3>
    <p>Døren bliver låst op med det samme. Du får en besked på telefonen bagefter.</p>
    <button class="dhold" id="dHold"><i></i><span id="dHoldT">${WB ? "Lås op med fingeraftryk" : "Hold inde for at låse op"}</span></button>
    <button class="btn no" style="width:100%;margin-top:10px" onclick="closeSheet()">Fortryd</button></div>`);
  const btn = $("#dHold"); let t = null, busy = false;
  const go = async () => {
    if (busy) return; busy = true; btn.classList.add("busy"); $("#dHoldT").textContent = "Låser op…";
    try {
      const ch = await call("/door/challenge", {});
      const r = await call("/door/unlock", { id, challenge: ch.challenge, sure: true });
      closeSheet(); toast(r.message); const l = (HUS.d.door.list || []).find((x) => x.id === id); if (l) l.state = "ulåst"; renderHus();
      setTimeout(() => { HUS.at = 0; if (tab === "vHuset") loadHus(true); }, 6000);
    } catch (e) { toast(e.message); busy = false; btn.classList.remove("busy", "fill"); $("#dHoldT").textContent = "Prøv igen"; }
  };
  const hold = () => { // uden app: hold knappen inde i 1,5 sekund
    const start = (e) => { e.preventDefault(); if (busy) return; btn.classList.add("fill"); t = setTimeout(go, 1500); };
    const stop = () => { if (!busy) { clearTimeout(t); btn.classList.remove("fill"); } };
    btn.addEventListener("pointerdown", start); ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, stop));
    $("#dHoldT").textContent = "Hold inde for at låse op";
  };
  if (!WB) return hold();
  btn.addEventListener("click", async () => {
    if (busy) return;
    let r; try { r = await WB.confirmUser({ title: "Lås hoveddøren op", subtitle: "Bekræft at det er dig" }); } catch { r = { reason: "old" }; } // ældre app uden fingeraftryk
    if (r && r.ok) return go();
    if (r && (r.reason === "old" || r.reason === "nolock")) { toast(r.reason === "nolock" ? "Din telefon har ingen skærmlås – hold knappen inde i stedet" : "Opdater appen for fingeraftryk – hold knappen inde i stedet"); hold(); }
  }, { once: false });
}
function renderHus() {
  const v = $("#vHuset"), h = HUS.d || store.get("fnug.hus", null) || {}, top = v.scrollTop, heat = h.heat || {}, vac = h.vac || {}, mow = h.mow || {};
  const dev = (icon, name, line, body, bad) => `<div class="card dev"><div class="dvh"><span class="di2">${ico(icon)}</span><div><b>${esc(name)}</b><small${bad ? ' class="bad"' : ""}>${esc(line)}</small></div>${body.sw || ""}</div>${body.ctl || ""}</div>`;
  let s = doorKort(h) + lysKort();
  const rt = (RT && RT.list ? RT.list : []).filter((r) => r.on).slice(0, 6);
  s += `<div class="hdr2"><h2>Rutiner</h2><button data-go="rutiner">Ret</button></div><div class="rts">${rt.map((r) => `<button data-rt="${esc(r.id)}"><span>${esc(r.icon)}</span>${esc(r.name)}</button>`).join("") || `<button data-go="rutiner">${ico("plus")}Lav en rutine</button>`}</div>`;
  let d = "";
  for (const p of heat.list || []) d += dev("varme", p.name, p.offline ? "Svarer ikke" : `${gr(p.room)}° inde${p.outdoor != null ? `, ${gr(p.outdoor)}° ude` : ""}`, { sw: p.offline ? "" : `<button class="sw ${p.on ? "on" : ""}" role="switch" aria-checked="${!!p.on}" aria-label="${esc(p.name)}" data-do='${esc(JSON.stringify({ what: "heat", name: p.name, action: p.on ? "off" : "on" }))}'></button>`,
    ctl: p.offline || !p.on ? "" : `<div class="stp"><button aria-label="Koldere" data-tmp="${esc(p.name)}" data-by="-0.5">${ico("minus")}</button><div><b>${gr(p.target)}°</b><small>Ønsket varme</small></div><button aria-label="Varmere" data-tmp="${esc(p.name)}" data-by="0.5">${ico("plus")}</button></div>` }, p.offline);
  const run = (l, what, icon, home) => { for (const r of l.list || []) { const st = r.state || r.status || "", go = /gør rent|klipper/.test(st); d += dev(icon, r.name, cap(st) + (r.battery != null ? `, ${r.battery} % strøm` : "") + (r.error ? `. ${r.error}` : ""), { ctl: `<div class="hbs">${go ? stepBtn({ what, name: r.name, action: "pause" }, "pause", "Pause") : stepBtn({ what, name: r.name, action: "start" }, "play", "Start", what === "mow" ? "Er plænen fri? Tryk igen" : "")}${stepBtn({ what, name: r.name, action: home }, "hjem", "Kør hjem")}</div>` }, !!r.error); } };
  run(vac, "vac", "stoev", "home"); run(mow, "mow", "klip", "dock");
  for (const [x, icon, n] of [[heat, "varme", "Varmepumpe"], [vac, "stoev", "Robotstøvsuger"], [mow, "klip", "Plæneklipper"]]) if (x.error && !(x.list || []).length) d += dev(icon, n, x.error, {}, true);
  if (d) s += `<div class="hdr2"><h2>Styr</h2></div>${d}`;
  else if (!HUS.at) s += `<div class="card"><div class="empty">Henter huset…</div></div>`;
  const c = h.cam || {};
  s += `<div class="tl2"><button data-go="kam">${ico("kam")}<b>Kamera</b><small>${c.count ? `Set ${c.count} ting det sidste døgn` : "Intet nyt"}</small></button><button data-go="tv">${ico("tv")}<b>Tv</b><small>Fjernbetjening</small></button></div>`;
  s += energyHtml(todayData || {});
  const miss = [[heat, "Varmepumpe"], [vac, "Støvsuger"], [mow, "Plæneklipper"]].filter(([x]) => h.heat && !x.set).map(([, n]) => n);
  if (miss.length) s += `<button class="addh" data-go="forbind">${ico("plus")}<span><b>Tilføj til huset</b><small>${miss.join(", ")}</small></span></button>`;
  v.innerHTML = s; v.scrollTop = top;
}
const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
let tmpT = {};
addEventListener("DOMContentLoaded", () => document.querySelector("#vHuset").addEventListener("click", async (e) => {
  const q = (s) => e.target.closest(s); let b;
  if ((b = q("[data-ask]"))) { setTab("vChat"); return send(b.dataset.ask); }
  if ((b = q("[data-door]"))) {
    const k = b.dataset.door;
    if (k === "lock") return doorLock(b.dataset.id, b);
    if (k === "unlock") return doorUnlockSheet(b.dataset.id, b.dataset.name || "Hoveddøren");
    if (k === "howlock") return openSheet(`<h3>🔒 Lås døren fra Fnug</h3><p>Aqara lader ikke andre apps låse direkte. Lav derfor én scene i Aqara Home:</p><p><b>Aqara Home → Automatisering → Scener → +</b><br>Navn: <b>Lås hoveddøren</b><br>Handling: din lås → <b>Lås</b></p><p>Så finder Fnug den selv. Tip: slå også <b>Auto-lås</b> til i låsens indstillinger, så låser den, når døren lukkes.</p><button class="btn yes" onclick="closeSheet()">Forstået</button>`);
    if (k === "nounlock") return toast("Aqara tillader ikke, at Fnug låser denne lås op – brug Aqara Home-appen");
  }
  if ((b = q("[data-room]"))) { await FnugLys.room(b.dataset.room); return renderHus(); }
  if ((b = q("[data-rt]"))) return confirmRoutine(b.dataset.rt);
  if ((b = q("[data-tmp]"))) { // tryk flere gange – sendes én gang, når du slipper
    const p = (HUS.d.heat.list || []).find((x) => x.name === b.dataset.tmp); if (!p) return; p.target = Math.max(10, Math.min(31, (p.target ?? 21) + Number(b.dataset.by))); renderHus();
    clearTimeout(tmpT[p.name]); tmpT[p.name] = setTimeout(() => husDo({ what: "heat", name: p.name, action: "temp", value: p.target }), 900); return;
  }
  if ((b = q("[data-do]"))) {
    if (b.dataset.warn && !b.dataset.sure) { const t = b.innerHTML; b.dataset.sure = 1; b.textContent = b.dataset.warn; b.classList.add("sure"); setTimeout(() => { if (b.isConnected) { b.innerHTML = t; b.classList.remove("sure"); delete b.dataset.sure; } }, 4000); return; }
    b.disabled = true; await husDo(JSON.parse(b.dataset.do)); b.disabled = false; return;
  }
  if ((b = q("[data-go]"))) ({ lys: () => FnugLys.open("rum"), vaek: () => FnugLys.open("vaek"), rutiner: openRoutines, kam: openCam, tv: () => openRemote(), forbind: () => openSettings("forbind") })[b.dataset.go]();
}));
async function husDo(a) {
  try {
    const r = await call("/home/do", a); toast(r.message);
    const l = HUS.d && HUS.d[a.what] && HUS.d[a.what].list, x = l && l.find((y) => y.name === a.name);
    if (x) { if (a.what === "heat") { if (a.action === "on" || a.action === "off") x.on = a.action === "on"; } else x[a.what === "vac" ? "state" : "status"] = { start: a.what === "vac" ? "gør rent" : "klipper", pause: "på pause", home: "kører hjem", dock: "kører hjem" }[a.action]; }
    renderHus(); if (a.what !== "heat") setTimeout(() => { HUS.at = 0; if (tab === "vHuset") loadHus(); }, 8000);
  } catch (e) { toast(e.message); HUS.at = 0; loadHus(true); }
}

/* ================= MERE ================= */
const SECS = { konti: ["mail", "Mailkonti"], forbind: ["stik", "Forbindelser"], besked: ["klokke", "Notifikationer"], stemme: ["stemme", "Stemme og udseende"], widget: ["tlf", "Widget og vejr"], hjaelp: ["hjaelp", "Hjælp og test"] };
const TOGGLES = [
  ["Hverdag", [["mailAlerts", "Vigtige mails", "Kort opsummering. Ikke mellem 22 og 7"], ["newsAlerts", "Nyheder", "Kl. 7 og ved store nyheder, højst 4 om dagen"], ["bdays", "Fødselsdage", "5 dage før, med gaveidéer"], ["parcels", "Pakker", "Når en pakke flytter sig"], ["weekly", "Ugerapport", "Søndag kl. 19"]]],
  ["Hus og bil", [["energyAlerts", "Batteri og bil", "Når de lader eller er fulde"], ["cheap", "Billig strøm", "Når dagens billigste timer starter"], ["rain", "Regn", "Lige før det begynder, hvor du er"]]],
  ["Krop og hoved", [["move", "Rør dig", "Hvis du er bagud med skridt, højst 2 om dagen"]]],
];
function secSub(k) {
  const a = accounts.accounts || [], all = TOGGLES.flatMap((g) => g[1]), on = all.filter(([p]) => prefs[p] !== false).length;
  return { konti: a.length ? a.map((x) => x.label).join(", ") : "Ingen endnu", forbind: "Lys, varmepumpe, kamera, ur og flere", besked: `${on} af ${all.length} slået til`, stemme: `Læs højt er ${prefs.speak ? "til" : "fra"}, ${{ light: "lyst", dark: "mørkt", auto: "automatisk" }[themePref()] || "automatisk"} udseende`, widget: "Hjemmeskærmen og stedet for vejret", hjaelp: "Test alt, se fejl, skift adresse" }[k];
}
function renderMere() {
  const seen = store.get("fnug.msgSeen", 0), n = msgList().filter((m) => m.at > seen).length;
  const T = [["beskeder", "klokke", "Beskeder"], ["uge", "uge", "Ugerapport"], ["regninger", "regn", "Regninger"], ["net", "net", "På nettet"], ["hukom", "hukom", "Hukommelse"], ["ideer", "ide", "Idéer"], ["hjerne", "hjerne", "Hjerne"], ["koek", "koek", "Køkken"], ["kort", "kort", "Boardingkort"]];
  $("#vMere").innerHTML = `<div class="card gr4">${T.map(([k, i, t]) => `<button data-m="${k}">${ico(i)}${t}${k === "beskeder" && n ? `<i>${n}</i>` : ""}</button>`).join("")}</div>
    <div class="hdr2"><h2>Indstillinger</h2></div><div class="card lst cl">${Object.entries(SECS).filter(([k]) => k !== "widget" || WB).map(([k, [i, t]]) => `<button data-set="${k}">${ico(i)}<span><b>${t}</b><small>${esc(secSub(k))}</small></span>${ico("frem")}</button>`).join("")}</div>`;
}
addEventListener("DOMContentLoaded", () => document.querySelector("#vMere").addEventListener("click", (e) => {
  const s = e.target.closest("[data-set]"), m = e.target.closest("[data-m]");
  if (s) return openSettings(s.dataset.set);
  if (m) ({ beskeder: () => { store.set("fnug.msgSeen", Date.now()); openMessages(); renderMere(); }, uge: openWeekStory, regninger: () => openBills(), net: () => { setTab("vChat"); input.value = "Find på nettet: "; input.focus(); }, hjerne: () => openApp("neuromatrix://quick"), koek: () => { location.href = "kitchen.html"; }, hukom: openMemory, ideer: openIdeas, kort: () => openPasses() })[m.dataset.m]();
}));

/* ================= INDSTILLINGER ================= */
let setSec = "";
function openSettings(sec) {
  if (typeof sec === "string") setSec = sec;
  if (!setSec) { closeSheet(); setTab("vMere"); return; }
  ({ konti: setKonti, forbind: setForbind, besked: setBesked, stemme: setStemme, widget: setWidget, hjaelp: setHjaelp })[setSec]();
}
const setHead = (k, p) => `<h3>${SECS[k][1]}</h3>${p ? `<p class="sub">${p}</p>` : ""}`;
const tap = (s, f) => $("#sheet").querySelectorAll(s).forEach((b) => (b.onclick = (e) => f(b, e)));

function setKonti() {
  const rows = () => (accounts.accounts || []).map((a) => `<div class="sr">${ico("mail")}<span><b>${esc(a.label)}</b><small>${esc(a.email || "")}</small></span><button class="ibtn" data-ren="${esc(a.id)}" data-label="${esc(a.label)}" aria-label="Omdøb">✏️</button><button class="ibtn" data-off="${esc(a.id)}" aria-label="Fjern">🗑️</button></div>`).join("") || `<div class="sr"><span><b>Ingen konti endnu</b><small>Forbind din Gmail, så kan Fnug se mails og kalender</small></span></div>`;
  openSheet(`${setHead("konti")}<div class="card lst" id="sAccRows">${rows()}</div><div class="rowb"><button class="btn peach" data-on="google">Tilføj Gmail-konto</button></div>`);
  const bind = () => {
    tap("[data-on]", (b) => connect(b.dataset.on));
    tap("[data-off]", async (b) => { if (!confirm("Fjern kontoen fra Fnug?")) return; await call("/disconnect", { id: b.dataset.off }).catch(() => {}); await loadToday(true); openSettings("konti"); });
    tap("[data-ren]", async (b) => { const label = prompt("Navn på kontoen (fx Privat, PBM, Arbejde):", b.dataset.label); if (!label) return; await call("/accounts/rename", { id: b.dataset.ren, label }).catch(() => {}); await loadToday(true); openSettings("konti"); });
  };
  bind();
  call("/status", {}).then((st) => { if (st && st.accounts && $("#sAccRows")) { accounts = st; $("#sAccRows").innerHTML = rows(); bind(); } }).catch(() => {});
}

function setForbind() {
  const G = [
    ["Huset", [["lys", "lys", "Lys", "Govee, Spectrum, LDV, Nedis, eWeLink og WiZ"], ["aqara", "stik", "Aqara", "Sensorer, stik og scener"], ["mel", "varme", "Varmepumpe", "Mitsubishi (MELCloud)"], ["eco", "stoev", "Robotstøvsuger", "Ecovacs Deebot"], ["anth", "klip", "Plæneklipper", "Anthbot"], ...(WB ? [["cam", "kam", "Kamera-vagt", "Besked, når Eufy eller Aqara ser bevægelse"]] : [])]],
    ["Telefon og ur", [...(HB ? [["health", "ur", "Skridt og træning", "Fra uret via Health Connect"]] : []), ...(PB ? [["phone", "ring", "Opkald", "Så Fnug kan svare på, hvem der ringede"]] : []), ["sms", "sms", "SMS", "Nye SMS via MacroDroid"]]],
    ["Andet", [["logins", "noegle", "Gemte logins", "Når Fnug bruger hjemmesider for dig"], ["ifttt", "net", "IFTTT", "Til dine egne links"]]],
  ];
  openSheet(`${setHead("forbind")}<div class="gp"><b id="gpT">Ser efter…</b><span><i id="gpB"></i></span></div>${G.map(([t, l], gi) => `<h4 class="sg">${t}</h4><div class="card lst t${gi}">${l.map(([k, i, n, s]) => `<button data-c="${k}">${ico(i)}<span><b>${n}</b><small id="c_${k}">${s}</small></span><i class="st" id="s_${k}">Forbind</i></button>${k === "cam" ? `<div class="seg" id="sCamMode" style="display:none">${[["off", "Fra"], ["always", "Altid"], ["night", "Kun nat"]].map(([m, x]) => `<button data-m="${m}">${x}</button>`).join("")}</div>` : ""}`).join("")}</div>`).join("")}`);
  const all = G.reduce((n, g) => n + g[1].length, 0) - 1; $("#s_logins").textContent = "Se"; $("#s_logins").className = "st see";
  const count = () => { const n = $("#sheet").querySelectorAll(".st.ok").length; if ($("#gpT")) { $("#gpT").textContent = n === all ? "Alt er forbundet" : `${n} af ${all} er forbundet`; $("#gpB").style.width = (n / all) * 100 + "%"; } };
  setTimeout(count, 1200);
  const ok = (k, txt) => { const s = $("#s_" + k), c = $("#c_" + k); if (s) { s.className = "st ok"; s.innerHTML = ico("ok"); s.setAttribute("aria-label", "Forbundet"); count(); } if (c && txt) c.textContent = txt; }, bad = (k, txt) => { const s = $("#s_" + k), c = $("#c_" + k); if (s) { s.className = "st bad"; s.textContent = "Fejl"; } if (c && txt) c.textContent = txt; };
  const go = {
    lys: () => { closeSheet(); FnugLys.open("maerker"); }, aqara: openAqara, logins: openLogins, sms: openSmsSetup, health: () => connectHealth(), phone: () => phoneAccess(), cam: () => ($("#s_cam").classList.contains("ok") ? openCam() : openCamSetup()),
    ifttt: GUIDES.ifttt, mel: GUIDES.mel, eco: GUIDES.eco, anth: GUIDES.anth,
  };
  tap("[data-c]", (b) => go[b.dataset.c]());
  const l = window.FnugLys && FnugLys.peek(); if (l && l.total) ok("lys", `${l.total} lys og stik`);
  for (const [k, p] of [["mel", "/melcloud/status"], ["anth", "/anthbot/status"]]) call(p, {}).then((r) => { if (r.configured) r.error ? bad(k, r.error) : ok(k, r.text || "Ingen enheder fundet"); }).catch(() => {});
  call("/ecovacs/status", {}).then((r) => { if (r.configured) r.error ? bad("eco", r.error) : ok("eco", r.robots.map((x) => `${x.name}: ${x.state}${x.battery != null ? `, ${x.battery} %` : ""}`).join(". ") || "Ingen robotter fundet"); }).catch(() => {});
  call("/aqara/status", {}).then((r) => { if (r.connected) ok("aqara"); else if (!r.configured && $("#c_aqara")) $("#c_aqara").textContent = "Kræver Aqara-nøgler i Cloudflare først"; }).catch(() => {});
  call("/sms/status", {}).then((r) => { if (r.count) ok("sms", `${r.count} modtaget, seneste ${msgTime(r.last)}`); else if (r.setup && $("#c_sms")) $("#c_sms").textContent = "Sat op. Venter på første SMS"; }).catch(() => {});
  call("/creds", {}).then((r) => { if (r && r.services && r.services.ifttt && r.services.ifttt.set) ok("ifttt"); }).catch(() => {});
  if (PB) PB.status().then((s) => { if (s && (s.calls || s.sms)) ok("phone"); }).catch(() => {});
  if (HB) HB.status().then((s) => { if (!s || !s.available || !s.granted) return; if (s.total && s.granted < s.total) $("#c_health").textContent = "Tryk for at give mere adgang (puls og søvn)"; else ok("health"); }).catch(() => {});
  if (WB) {
    const cam = async () => { try { const r = await WB.camStatus(), m = $("#sCamMode"); if (!m) return; m.style.display = ""; m.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === r.mode)); if (r.enabled) ok("cam", r.mode === "night" ? "Besked mellem 22 og 7. Alt logges" : r.mode === "off" ? "Ingen beskeder, men bevægelse logges" : "Besked ved bevægelse"); else $("#c_cam").textContent = "Venter på første besked fra MacroDroid"; } catch { if ($("#c_cam")) $("#c_cam").textContent = "Kræver nyeste Fnug-app"; } };
    tap("#sCamMode button", async (b) => { await WB.camMode({ mode: b.dataset.m }); cam(); }); cam();
  }
}

function setBesked() {
  openSheet(`${setHead("besked", "Vælg, hvad Fnug må forstyrre dig med.")}<div class="card lst"><button id="sPush">${ico("klokke")}<span><b>Beskeder på telefonen</b><small>${prefs.push ? "Slået til. Tryk for at teste" : "Tryk for at slå til"}</small></span>${ico("frem")}</button></div>
    ${TOGGLES.map(([t, l]) => `<h4 class="sg">${t}</h4><div class="card lst">${l.map(([k, n, s]) => `<label class="sr"><span><b>${n}</b><small>${s}</small></span><button class="sw ${prefs[k] !== false ? "on" : ""}" role="switch" aria-checked="${prefs[k] !== false}" data-tgl="${k}" aria-label="${n}"></button></label>`).join("")}
      ${t === "Krop og hoved" ? `<div class="sr"><span><b>Hjernegymnastik</b><small>Gange om dagen</small></span><div class="seg" id="sBrain">${[0, 1, 2, 3].map((n) => `<button data-n="${n}" class="${(prefs.brain ?? 3) === n ? "on" : ""}">${n || "Fra"}</button>`).join("")}</div></div>` : ""}</div>`).join("")}`);
  $("#sPush").onclick = enablePush;
  tap("[data-tgl]", async (b) => { const k = b.dataset.tgl; prefs[k] = prefs[k] === false; store.set("fnug.prefs", prefs); b.classList.toggle("on", prefs[k]); b.setAttribute("aria-checked", String(prefs[k])); try { await call("/settings", { [k]: prefs[k] }); } catch (e) { toast(e.message); } });
  tap("#sBrain button", async (b) => { prefs.brain = Number(b.dataset.n); store.set("fnug.prefs", prefs); $("#sBrain").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); try { await call("/settings", { brain: prefs.brain }); } catch (e) { toast(e.message); } });
  call("/track/status", {}).then((t) => { const e = document.querySelector('[data-tgl="parcels"]'); if (e && t) e.closest(".sr").querySelector("small").textContent = t.provider ? (t.ok ? `${t.provider} forbundet, ${t.tracked} pakker` : `${t.provider}-nøglen virker ikke`) : "Kun ud fra fragtmails"; }).catch(() => {});
}

function setStemme() {
  const pick = (attr, l, cur) => `<div class="whenchips wrap">${l.map(([v, n]) => `<button class="wc ${cur === v ? "on" : ""}" data-${attr}="${v}">${n}</button>`).join("")}</div>`;
  openSheet(`${setHead("stemme")}<div class="card lst"><label class="sr">${ico("stemme")}<span><b>Læs svar højt</b><small>Fnug taler dansk</small></span><button class="sw ${prefs.speak ? "on" : ""}" role="switch" aria-checked="${!!prefs.speak}" id="sSpeak" aria-label="Læs svar højt"></button></label></div>
    <h4 class="sg">Stemme</h4><div class="card">${pick("voice", [["Leda", "Sød"], ["Puck", "Glad"], ["Laomedeia", "Frisk"], ["Achird", "Venlig"], ["Sulafat", "Varm"], ["phone", "Telefonens"]], prefs.voice || "Leda")}</div>
    <h4 class="sg">Udseende</h4><div class="card">${pick("theme-set", [["auto", "Som telefonen"], ["light", "Lyst"], ["dark", "Mørkt"]], themePref())}</div>`);
  $("#sSpeak").onclick = (e) => { prefs.speak = !prefs.speak; store.set("fnug.prefs", prefs); e.target.classList.toggle("on", prefs.speak); e.target.setAttribute("aria-checked", String(prefs.speak)); if (prefs.speak) speak(`Hej ${NAME}! Nu kan du høre mig.`); else stopSpeak(); };
  tap("[data-voice]", (b) => { prefs.voice = b.dataset.voice; store.set("fnug.prefs", prefs); $("#sheet").querySelectorAll("[data-voice]").forEach((x) => x.classList.toggle("on", x === b)); speak(`Hej ${NAME}! Sådan lyder jeg. Skal vi tage dagen sammen?`, true); });
  tap("[data-theme-set]", (b) => { setTheme(b.dataset.themeSet); setStemme(); });
}

function setWidget() {
  if (!WB) return toast("Widgetten kræver Fnug-appen");
  openSheet(`${setHead("widget")}<div class="card lst"><button id="sWidget">${ico("tlf")}<span><b>Fnug på hjemmeskærmen</b><small id="sWidgetTxt">Ur, vejr og din dag. Tryk for at tilføje</small></span>${ico("frem")}</button><button id="sWx">${ico("dag")}<span><b>Vejr</b><small id="sWxSub">Min placering</small></span>${ico("frem")}</button></div>`);
  $("#sWidget").onclick = pinWidget; $("#sWx").onclick = openWeatherSetup;
  if (WB.hasWidget) WB.hasWidget().then((r) => { if (r && r.count > 0 && $("#sWidgetTxt")) $("#sWidgetTxt").textContent = "Den er på skærmen"; }).catch(() => {});
  if (WB.getWeatherConfig) WB.getWeatherConfig().then((c) => { if ($("#sWxSub")) $("#sWxSub").textContent = c.wxMode === "city" && c.cityName ? c.cityName : "Min placering"; }).catch(() => {}); else $("#sWxSub").textContent = "Kræver ny app-version";
}

function setHjaelp() {
  openSheet(`${setHead("hjaelp")}<div class="card lst"><button id="sTest">${ico("play")}<span><b>Test alt</b><small>Ét tryk: SMS, lys, mail, browser og helbred</small></span>${ico("frem")}</button><button id="sDiag">${ico("hjaelp")}<span><b>Status og fejl</b><small>Hvad virker, og hvad har Fnug gjort</small></span>${ico("frem")}</button>${WB ? `<button id="sUpd">${ico("tlf")}<span><b>Ny app-version?</b><small>Se efter en opdatering</small></span>${ico("frem")}</button>` : ""}<button id="sSetup">${ico("net")}<span><b>Adresse og app-kode</b><small>Skift, hvor Fnug bor</small></span>${ico("frem")}</button></div>`);
  $("#sTest").onclick = openSelfTest; $("#sDiag").onclick = openDiag; $("#sSetup").onclick = openSetup; if ($("#sUpd")) $("#sUpd").onclick = () => checkAppUpdate(true);
}

/* ================= OPSÆTNING: ét trin ad gangen =================
   steps: { h, p, go:[tekst, adresse], copy:[[navn, værdi]], fields:"tjeneste", test:"/sti", ok(r), run:[tekst, fn] }
   Trinnet huskes, så man kan hoppe over i en anden app og komme tilbage til samme sted. */
const openWeb = (u) => { try { window.open(u, window.Capacitor ? "_system" : "_blank", "noopener"); } catch { toast(u); } };
const copyText = async (t) => { try { await navigator.clipboard.writeText(t); toast("Kopieret"); } catch { toast("Hold på teksten for at kopiere"); } };
async function guide(id, title, steps, at) {
  let i = Math.min(at ?? store.get("fnug.guide." + id, 0), steps.length - 1), creds = null;
  const draw = async () => {
    store.set("fnug.guide." + id, i); const x = steps[i], last = i === steps.length - 1;
    if (x.fields && !creds) { try { creds = (await call("/creds", {})).services; } catch (e) { return toast(e.message); } }
    const sv = x.fields && creds[x.fields];
    openSheet(`<h3>${title}</h3>${steps.length > 1 ? `<div class="gd" aria-label="Trin ${i + 1} af ${steps.length}">${steps.map((_, n) => `<i${n <= i ? ' class="on"' : ""}></i>`).join("")}</div>` : ""}
      <div class="gs"><h4>${x.h}</h4>${x.p ? `<p>${x.p}</p>` : ""}
      ${sv && sv.set ? `<p class="gok">${ico("ok")}Login er gemt. Skriv nyt for at skifte.</p>` : ""}
      ${(x.copy || []).map(([n, v]) => `<button class="gc" data-gc="${esc(v)}"><span><b>${esc(n)}</b><small>${esc(v)}</small></span>${ico("kopi")}</button>`).join("")}
      ${sv ? Object.entries(sv.fields).map(([k, l]) => `<label>${esc(l)}</label><input data-cf="${k}" type="${/PASSWORD|SECRET|_KEY|_AK$/.test(k) ? "password" : /AREA$/.test(k) ? "number" : /EMAIL|USER$/.test(k) ? "email" : "text"}" autocomplete="off" autocapitalize="off" spellcheck="false"${/AREA$/.test(k) ? ' value="45"' : ""}>`).join("") : ""}
      ${x.go ? `<button class="btn peach gb" data-go>${esc(x.go[0])}</button>` : ""}${x.run ? `<button class="btn peach gb" data-run>${esc(x.run[0])}</button>` : ""}<div id="gOut"></div></div>
      ${x.fields ? `<p class="gl">Krypteres med det samme. Kan ikke ses igen.</p>` : ""}
      <div class="rowb">${i ? `<button class="btn no" data-back>Tilbage</button>` : sv && sv.where === "app" ? `<button class="btn no" data-del>Slet login</button>` : ""}<button class="btn yes" data-next>${x.fields ? "Forbind" : last ? "Færdig" : x.next || "Videre"}</button></div>`);
    tap("[data-gc]", (b) => copyText(b.dataset.gc)); tap("[data-go]", () => openWeb(x.go[1])); tap("[data-run]", (b) => x.run[1](b));
    tap("[data-back]", () => { i--; draw(); });
    tap("[data-del]", async (b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Tryk igen"; return; } try { await call("/creds/delete", { service: x.fields }); toast("Login er slettet"); done(); } catch (e) { toast(e.message); } });
    tap("[data-next]", async (b) => { if (x.fields) return save(b, x, sv); if (last) return done(); i++; draw(); });
    $("#sheet").querySelectorAll("[data-cf]").forEach((n) => (n.onkeydown = (e) => { if (e.key === "Enter") $("#sheet [data-next]").click(); }));
  };
  const done = () => { store.set("fnug.guide." + id, 0); HUS.at = 0; openSettings("forbind"); };
  const save = async (b, x, sv) => {
    const f = {}; $("#sheet").querySelectorAll("[data-cf]").forEach((n) => { if (n.value.trim()) f[n.dataset.cf] = n.value.trim(); });
    if (!Object.keys(f).filter((k) => !/AREA$/.test(k)).length) { if (sv.set && x.after) return x.after(); $("#gOut").innerHTML = `<p class="gbad">Udfyld felterne først</p>`; const n = $("#sheet [data-cf]"); return n && n.focus(); }
    b.disabled = true; b.textContent = "Forbinder…";
    try {
      await call("/creds/save", { service: x.fields, fields: f });
      const r = x.test ? await call(x.test, {}).catch((e) => ({ error: e.message })) : {};
      if (r.error) { $("#gOut").innerHTML = `<p class="gbad">${esc(r.error)}</p>`; b.disabled = false; b.textContent = "Prøv igen"; return; }
      store.set("fnug.guide." + id, 0); HUS.at = 0;
      if (x.after) return x.after();
      openSheet(`<div class="gdone"><span>${ico("ok")}</span><h3>${title} er forbundet</h3><p>${esc((x.ok ? x.ok(r) : r.text) || "Alt er klar.")}</p><button class="btn yes" data-end>Færdig</button></div>`);
      tap("[data-end]", () => (x.end ? (closeSheet(), x.end()) : done()));
    } catch (e) { toast(e.message); b.disabled = false; b.textContent = "Forbind"; }
  };
  draw();
}
const play = (pkg) => "https://play.google.com/store/apps/details?id=" + pkg;
const GUIDES = {
  mel: () => guide("mel", "Varmepumpe", [{ h: "Log ind med MELCloud", p: "Brug samme mail og kode som i MELCloud-appen.", fields: "melcloud", test: "/melcloud/status" }]),
  anth: () => guide("anth", "Plæneklipper", [{ h: "Lav en ekstra konto", p: "Opret en ny konto i Anthbot-appen, og del klipperne med den. Så bliver din egen app ikke logget ud, når Fnug er på." }, { h: "Log ind med den nye konto", p: "Landekoden er den, du valgte i Anthbot-appen. Danmark er 45, Færøerne er 298.", fields: "anthbot", test: "/anthbot/status" }]),
  eco: () => guide("eco", "Robotstøvsuger", [{ h: "Hent en nøgle hos Ecovacs", p: "Log ind, og vælg <b>Service overview</b>. Lav en <b>AK</b> (Access Key), og kopiér den. Så kender Fnug aldrig dit kodeord.", go: ["Åbn Ecovacs", "https://open.ecovacs.com"] }, { h: "Sæt nøglen ind", fields: "ecovacs", test: "/ecovacs/status", ok: (r) => (r.robots || []).map((x) => x.name).join(", ") }]),
  ifttt: () => guide("ifttt", "IFTTT", [{ h: "Find din nøgle", p: "Tryk på <b>Documentation</b>. Nøglen står øverst på siden.", go: ["Åbn IFTTT", "https://ifttt.com/maker_webhooks"] }, { h: "Sæt nøglen ind", fields: "ifttt" }]),
  tuya: () => guide("tuya", "Spectrum, LDV og Nedis", [
    { h: "Flyt pærerne til Smart Life", p: "Alle tre mærker virker i den samme app. Tilføj dem der, som du gjorde første gang.", go: ["Åbn Smart Life", play("com.tuya.smartlife")], next: "Pærerne er flyttet" },
    { h: "Lav en gratis konto hos Tuya", p: "Det er firmaet bag Smart Life. Gør det helst på en computer.", go: ["Åbn Tuya", "https://platform.tuya.com"] },
    { h: "Lav et projekt", p: "Vælg <b>Cloud</b> og <b>Create Cloud Project</b>. Vælg <b>Smart Home</b> og datacenter <b>Central Europe</b>. Sig ja til de tjenester, den foreslår." },
    { h: "Kobl Smart Life på", p: "I projektet: <b>Devices</b>, <b>Link App Account</b>, <b>Add App Account</b>. Scan koden med Smart Life under <b>Mig</b>, øverst til højre." },
    { h: "Sæt nøglerne ind", p: "De står på projektets forside, <b>Overview</b>.", fields: "tuya", test: "/tuya/status", end: () => FnugLys.open("rum") }]),
  ewe: () => guide("ewe", "eWeLink", [
    { h: "Lav en udvikler-konto", p: "Det er gratis. Det kan tage 1 til 2 hverdage at få den godkendt.", go: ["Åbn eWeLink", "https://dev.ewelink.cc"], next: "Den er godkendt" },
    { h: "Lav en app", p: "Kald den Fnug. Sæt denne adresse ind som <b>Redirect URL</b>.", copy: [["Redirect URL", cfg.url.replace(/\/+$/, "") + "/auth/ewelink/callback"]] },
    { h: "Sæt nøglerne ind", p: "Bagefter logger du ind på eWeLinks egen side.", fields: "ewelink", after: () => connect("ewelink") }]),
};

/* ================= HIV NED FOR AT OPDATERE =================
   Lytter kun (passivt), så almindelig rulning er lige så glat som før. */
function pullRefresh(el, host, run) {
  const tag = document.createElement("div"); tag.className = "pull"; tag.setAttribute("role", "status"); tag.innerHTML = `<img src="fnug3d/happy_base.webp" alt=""><span></span>`; host.appendChild(tag);
  const GO = 74; let x0 = 0, y0 = 0, d = 0, on = false, busy = false;
  const put = (y, t) => { tag.style.transform = `translate(-50%, ${y - 62}px)`; tag.style.opacity = Math.min(1, y / 40); if (t !== undefined) tag.lastChild.textContent = t; };
  const home = () => { tag.classList.remove("hold", "bob"); put(0); on = false; d = 0; };
  el.addEventListener("touchstart", (e) => { on = !busy && e.touches.length === 1 && el.scrollTop <= 0; d = 0; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (!on) return; const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (el.scrollTop > 0 || dy < -4 || (!d && Math.abs(dx) > Math.max(12, dy)) || document.querySelector(".ghost,.rm.drag")) return home(); // man ruller, dæmper eller flytter noget
    if (dy < 12) return; d = Math.min(96, (dy - 12) * .5); tag.classList.add("hold"); put(d, d >= GO * .8 ? "Slip for at opdatere" : "Hiv ned");
  }, { passive: true });
  const end = async (e) => {
    if (!on) return; on = false; tag.classList.remove("hold"); if (e.type !== "touchend" || d < GO * .8) return home();
    busy = true; tag.classList.add("bob"); put(70, "Opdaterer…"); try { navigator.vibrate && navigator.vibrate(12); } catch {}
    const t = Date.now(); try { await run(); } catch (x) { toast(x.message); } await new Promise((r) => setTimeout(r, Math.max(0, 600 - (Date.now() - t)))); busy = false; home();
  };
  el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
}
addEventListener("DOMContentLoaded", () => {
  const host = document.querySelector(".views"), at = (id, run) => pullRefresh(document.querySelector("#" + id), host, run);
  at("vToday", () => loadToday()); at("vMere", async () => { await loadToday(true); renderMere(); });
  at("vHusk", () => ($("#shopPane").style.display === "none" ? loadReminders() : loadShop()));
  at("vHuset", async () => { FnugLys.stale(); await Promise.all([loadHus(true), loadToday(true)]); renderHus(); });
});
