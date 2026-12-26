// 🎫 Boardingkort: Lasse gemmer et billede af QR-koden, og Fnug viser den stor igen ved check-in.
// Billedet gemmes krypteret i KV "passes" (via sealedKV) og bliver kun i appen – aldrig i chatten.

export const MAX_PASSES = 10;
export const MAX_PASS_B64 = 240 * 1024;

const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);

export async function passList(env) {
  try { const l = JSON.parse((await env.FNUG.get("passes")) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}

/** Kort liste uden billeder (til chatten) */
export const passSummary = (list) => list.map((p) => ({ id: p.id, label: p.label, date: p.date || "", added: p.added }));

export async function passAdd(env, { image, mime = "image/png", label = "", date = "" } = {}, now = Date.now()) {
  const img = String(image || "").replace(/^data:[^,]+,/, "");
  if (!img || img.length > MAX_PASS_B64 || !/^[A-Za-z0-9+/=]+$/.test(img)) throw new Error("Billedet er for stort eller ugyldigt");
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error("Kun billeder (jpg/png/webp)");
  const d = String(date || "").slice(0, 10);
  const list = await passList(env);
  if (list.length >= MAX_PASSES) throw new Error(`Du kan gemme ${MAX_PASSES} boardingkort – slet et gammelt først`);
  const p = { id: now.toString(36) + Math.random().toString(36).slice(2, 5), label: clean(label, 60) || "Boardingkort", date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "", mime, image: img, added: now };
  list.push(p);
  await env.FNUG.put("passes", JSON.stringify(list));
  return p;
}

export async function passDel(env, match) {
  const list = await passList(env);
  const m = String(match || "").trim().toLowerCase();
  if (!m) return { removed: 0 };
  const keep = list.filter((p) => !(p.id === match || (m !== "alle" ? p.label.toLowerCase().includes(m) : true)));
  await env.FNUG.put("passes", JSON.stringify(keep));
  return { removed: list.length - keep.length };
}
