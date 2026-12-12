// Smart-lys via Govee (Govee Developer API). Nøgle: env.GOVEE_API_KEY (Secret).
const BASE = "https://openapi.api.govee.com/router/api/v1";

const norm = (s) => String(s || "").toLowerCase().trim();

async function govee(env, path, init = {}, ms = 12000) {
  if (!env.GOVEE_API_KEY) throw new Error("GOVEE_API_KEY mangler");
  const r = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", "Govee-API-Key": env.GOVEE_API_KEY },
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw new Error("Govee svarede " + r.status);
  return r.json();
}

// Kun enheder der kan tændes/slukkes (lys, strips, pærer)
export async function listLights(env) {
  const j = await govee(env, "/user/devices");
  return (j.data || []).filter((d) => (d.capabilities || []).some((c) => c.instance === "powerSwitch"));
}

// "alt"/tom = alle lys. Ellers match på ord i enhedens navn (fx "Stue lampe" for rum "stuen"/"stue").
export function pickLights(devices, room) {
  const q = norm(room);
  if (!q || ["alt", "alle", "all", "hele huset"].includes(q)) return devices;
  const stems = [q, q.replace(/(en|et|n)$/, "")].filter((s) => s.length >= 2);
  return devices.filter((d) => stems.some((s) => norm(d.deviceName).includes(s)));
}

export function normalizeLightInput({ action, room, brightness } = {}) {
  const a = norm(action);
  if (!["on", "off", "dim"].includes(a)) throw new Error("Ukendt valg");
  const out = { action: a, room: String(room || "").slice(0, 60) };
  if (a === "dim") {
    const b = Math.round(Number(brightness));
    if (!Number.isFinite(b) || b < 1 || b > 100) throw new Error("Lysstyrke skal være 1-100");
    out.brightness = b;
  }
  return out;
}

export async function controlLights(env, input) {
  const { action, room, brightness } = normalizeLightInput(input);
  const targets = pickLights(await listLights(env), room);
  if (!targets.length) throw new Error(room ? `Fandt ingen lys der matcher "${room}"` : "Fandt ingen lys");
  const caps = action === "dim"
    ? [{ type: "devices.capabilities.on_off", instance: "powerSwitch", value: 1 }, { type: "devices.capabilities.range", instance: "brightness", value: brightness }]
    : [{ type: "devices.capabilities.on_off", instance: "powerSwitch", value: action === "on" ? 1 : 0 }];
  let ok = 0;
  for (const d of targets) {
    for (const capability of caps) {
      const j = await govee(env, "/device/control", {
        method: "POST",
        body: JSON.stringify({ requestId: crypto.randomUUID(), payload: { sku: d.sku, device: d.device, capability } }),
      });
      if (j.code && j.code !== 200) throw new Error("Govee: " + (j.msg || j.code));
    }
    ok++;
  }
  const where = room && !["alt", "alle"].includes(norm(room)) ? ` i ${room}` : "";
  const what = action === "on" ? "tændt" : action === "off" ? "slukket" : `dæmpet til ${brightness}%`;
  return `💡 ${ok} lys${where} ${what}`;
}

// ---- Panel: alle lys med nuværende tilstand (til kortet hvor Lasse selv trykker) ----
async function stateOf(env, d) {
  try {
    // Status må højst tage 4 sek. pr. lys – et offline lys skal ikke holde hele listen hen
    const j = await govee(env, "/device/state", { method: "POST", body: JSON.stringify({ requestId: crypto.randomUUID(), payload: { sku: d.sku, device: d.device } }) }, 4000);
    const caps = (j.payload && j.payload.capabilities) || [];
    const get = (inst) => (caps.find((c) => c.instance === inst) || {}).state?.value;
    return { on: get("powerSwitch") === 1, bri: get("brightness") ?? null, online: get("online") !== false };
  } catch { return { on: null, bri: null, online: true }; }
}
export async function lightsPanel(env) {
  const all = (await govee(env, "/user/devices")).data || [];
  const list = all.filter((d) => (d.capabilities || []).some((c) => c.instance === "powerSwitch"));
  const hidden = all.filter((d) => !list.includes(d)).map((d) => ({ name: d.deviceName || d.sku, why: "kan ikke tændes/slukkes via Govee" }));
  // Højst 5 ad gangen – Govee bremser (og giver timeouts), hvis vi spørger om alle lys på én gang
  const todo = list.slice(0, 30), states = new Array(todo.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(5, todo.length) }, async () => {
    while (next < todo.length) { const i = next++; states[i] = await stateOf(env, todo[i]); }
  }));
  const items = list.slice(0, 30).map((d, i) => ({
    kind: "govee", id: d.device, sku: d.sku, name: d.deviceName || d.sku,
    dim: (d.capabilities || []).some((c) => c.instance === "brightness"), ...states[i],
  }));
  return { items, hidden, total: all.length };
}
export async function setLight(env, { id, sku, on, bri } = {}) {
  if (!id || !sku) throw new Error("Mangler enhed");
  const caps = [];
  if (on !== undefined) caps.push({ type: "devices.capabilities.on_off", instance: "powerSwitch", value: on ? 1 : 0 });
  if (bri !== undefined) {
    const b = Math.round(Number(bri));
    if (!Number.isFinite(b) || b < 1 || b > 100) throw new Error("Lysstyrke skal være 1-100");
    caps.push({ type: "devices.capabilities.range", instance: "brightness", value: b });
  }
  for (const capability of caps) {
    const j = await govee(env, "/device/control", { method: "POST", body: JSON.stringify({ requestId: crypto.randomUUID(), payload: { sku, device: id, capability } }) });
    if (j.code && j.code !== 200) throw new Error("Govee: " + (j.msg || j.code));
  }
  return { ok: true };
}
