// Smart-lys via Govee (Govee Developer API). Nøgle: env.GOVEE_API_KEY (Secret).
const BASE = "https://openapi.api.govee.com/router/api/v1";

const norm = (s) => String(s || "").toLowerCase().trim();

async function govee(env, path, init = {}) {
  if (!env.GOVEE_API_KEY) throw new Error("GOVEE_API_KEY mangler");
  const r = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", "Govee-API-Key": env.GOVEE_API_KEY },
    signal: AbortSignal.timeout(12000),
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
