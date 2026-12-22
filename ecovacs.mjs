// 🧹 Ecovacs Deebot via Ecovacs' officielle Open Platform (open.ecovacs.com).
// Kræver kun en Access Key (ECOVACS_AK som Secret i Cloudflare) – aldrig Lasses kodeord.
export const ecoConfigured = (env) => !!env.ECOVACS_AK;
const base = (env) => (env.ECOVACS_URL || "https://open.ecovacs.com").replace(/\/$/, "");

async function req(env, path, { method = "GET", body } = {}, fetchImpl = fetch) {
  if (!env.ECOVACS_AK) throw new Error("Ecovacs er ikke sat op endnu (ECOVACS_AK mangler i Cloudflare)");
  const url = base(env) + path + (method === "GET" ? (path.includes("?") ? "&" : "?") + "ak=" + encodeURIComponent(env.ECOVACS_AK) : "");
  const r = await fetchImpl(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify({ ak: env.ECOVACS_AK, ...body }) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error("Ecovacs svarede " + r.status);
  const j = await r.json().catch(() => ({}));
  if (j.code !== undefined && Number(j.code) !== 0) {
    const msg = String(j.msg || "").slice(0, 120);
    if (Number(j.code) === 3000 || /\bak\b/i.test(msg)) throw new Error("Ecovacs-nøglen virker ikke – lav en ny på open.ecovacs.com");
    // Ecovacs' egen server kunne ikke nå din konto (sker typisk, når man har logget ud/ind eller skiftet kodeord i Ecovacs Home)
    if (/status code 4\d\d/i.test(msg)) throw new Error("Ecovacs' server afviste kaldet. Åbn Ecovacs Home-appen og tjek at du er logget ind – virker det stadig ikke, så lav en ny nøgle på open.ecovacs.com");
    throw new Error("Ecovacs: " + (msg || "fejl " + j.code));
  }
  return j;
}

export async function ecoList(env, fetchImpl) {
  let j;
  try { j = await req(env, "/robot/skill/deviceList", {}, fetchImpl); }
  catch (e) { if (/svarede 404/.test(e.message)) j = await req(env, "/robot/deviceList", {}, fetchImpl); else throw e; }
  const list = Array.isArray(j.data) ? j.data : (j.data && (j.data.list || j.data.devices)) || [];
  return list.map((d) => ({ name: String(d.nick || d.nickName || d.name || d.deviceName || "Robot").slice(0, 40), model: String(d.deviceName || d.name || "").slice(0, 40), online: d.status === undefined ? undefined : Number(d.status) === 1 }));
}

async function ctl(env, nick, cmd, act, fetchImpl) {
  try { return await req(env, "/robot/skill/ctl", { method: "POST", body: { nickName: nick || "", ctl: { cmd, data: act === undefined ? {} : { act } } } }, fetchImpl); }
  catch (e) {
    if (!/svarede 404/.test(e.message)) throw e;
    return req(env, "/robot/ctl", { method: "POST", body: { nickName: nick || "", cmd, act: act ?? "" } }, fetchImpl);
  }
}

// Oversæt tilstand til dansk – svaret varierer mellem modeller, så vi leder efter de kendte felter
export function stateText(data) {
  const s = JSON.stringify(data || {}).toLowerCase();
  if (/"(clean|cleaning|working)"|"state":"clean|"st":"s"|"motionstate":"working/.test(s)) return "gør rent";
  if (/pause|"st":"p"/.test(s)) return "på pause";
  if (/goingcharg|"returning|go-?charg|"state":"goch/.test(s)) return "kører hjem";
  if (/slotcharg|"charging"|"ischarging":1|"charge":1/.test(s)) return "lader";
  if (/idle|"st":"h"|standby/.test(s)) return "holder pause / venter";
  return "ukendt";
}

export async function ecoStatus(env, nick, fetchImpl) {
  const robots = await ecoList(env, fetchImpl);
  const pick = nick ? robots.filter((r) => r.name.toLowerCase().includes(String(nick).toLowerCase())) : robots;
  const out = [];
  for (const r of pick.slice(0, 4)) {
    const st = await ctl(env, r.name, "GetWorkState", undefined, fetchImpl).catch((e) => ({ error: e.message }));
    const bat = await ctl(env, r.name, "GetBatteryInfo", undefined, fetchImpl).catch(() => null);
    const pct = bat && JSON.stringify(bat).match(/"(?:value|battery|power)"\s*:\s*(\d{1,3})/);
    out.push({ ...r, state: st.error ? "kunne ikke læses" : stateText(st.data), battery: pct ? Number(pct[1]) : undefined, error: st.error, raw: st.error ? undefined : st.data });
  }
  return { robots: out };
}

const ACTS = {
  start: ["Clean", "s", "starter rengøring"],
  pause: ["Clean", "p", "holder pause"],
  resume: ["Clean", "r", "fortsætter"],
  stop: ["Clean", "h", "stopper"],
  home: ["Charge", "go-start", "kører hjem til laderen"],
};
export async function ecoControl(env, { action, robot } = {}, fetchImpl) {
  const a = ACTS[action];
  if (!a) throw new Error("Ukendt handling – brug start, pause, resume, stop eller home");
  let nick = robot || "";
  if (!nick) { const list = await ecoList(env, fetchImpl); if (list.length === 1) nick = list[0].name; }
  let r = await ctl(env, nick, a[0], a[1], fetchImpl).catch((e) => e);
  // Nyere modeller vil have "go" i stedet for "go-start"
  if (r instanceof Error && action === "home") r = await ctl(env, nick, "Charge", "go", fetchImpl);
  if (r instanceof Error) throw r;
  return { ok: true, robot: nick || "robotten", did: a[2] };
}
