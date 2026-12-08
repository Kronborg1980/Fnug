// Opkald og SMS fra telefonen – kommer med den enkelte chat-besked og gemmes ALDRIG på serveren.
const CODE = /(kode|code|mitid|nemid|otp|engangs|verif|bekræft|confirm|password|adgangs|\bpin\b|login|2fa|sikkerhed|security)/i;
const clip = (s, n) => String(s ?? "").slice(0, n);

// Ekstra værn på serveren: skjul koder igen, begræns størrelse
export function cleanDevice(d) {
  if (!d || typeof d !== "object") return null;
  const calls = Array.isArray(d.calls) ? d.calls.slice(0, 40).map((c) => ({ name: clip(c.name, 40), number: clip(c.number, 20), type: clip(c.type, 12), at: Number(c.at) || 0, sec: Number(c.sec) || 0, new: !!c.new })) : null;
  const sms = Array.isArray(d.sms) ? d.sms.slice(0, 40).map((m) => {
    const text = clip(m.text, 240);
    return { from: clip(m.from, 40), to: clip(m.to, 40), text: CODE.test(text) ? "[kode/sikkerhedsbesked skjult]" : text.replace(/\b\d[\d -]{3,}\d\b/g, "•••"), at: Number(m.at) || 0, read: m.read !== false };
  }) : null;
  return calls || sms ? { calls, sms } : null;
}

const when = (ms, tz) => new Intl.DateTimeFormat("da-DK", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
const has = (s, q) => String(s || "").toLowerCase().includes(String(q || "").toLowerCase());

export function getCalls(device, { missed_only, name, hours = 72 } = {}, tz = "Europe/Copenhagen") {
  if (!device || !device.calls) return { error: "Ingen adgang til opkald. Åbn Fnug på telefonen → ⚙️ → 📞 Opkald → Giv adgang." };
  const since = Date.now() - Math.min(Number(hours) || 72, 168) * 3600e3;
  const list = device.calls.filter((c) => c.at >= since && (!missed_only || c.type === "ubesvaret") && (!name || has(c.name, name) || has(c.number, name)));
  return { count: list.length, calls: list.slice(0, 20).map((c) => ({ hvem: c.name || c.number, type: c.type, tid: when(c.at, tz), varighed_min: Math.round(c.sec / 60), ny: c.new })) };
}

export function getSms(device, { query, from, hours = 72, unread_only } = {}, tz = "Europe/Copenhagen") {
  if (!device || !device.sms) return { error: "Fnug kan ikke læse SMS – Google Play Protect blokerer det for apps uden for Play Butik. Sig det kort og venligt." };
  const since = Date.now() - Math.min(Number(hours) || 72, 168) * 3600e3;
  const list = device.sms.filter((m) => m.at >= since && (!from || has(m.from, from) || has(m.to, from)) && (!query || has(m.text, query)) && (!unread_only || !m.read));
  return { count: list.length, sms: list.slice(0, 15).map((m) => ({ fra: m.from, til: m.to, tid: when(m.at, tz), tekst: m.text, læst: m.read })) };
}
