import { test } from "node:test";
import assert from "node:assert/strict";
import { findRoutine, describeRoutine, runRoutine, DEFAULT_ROUTINES, cleanRoutine, saveRoutines, routineCron, routineHook, hookKey, fireEvent, eventsCron, inWindow } from "../routines.mjs";
import { evTick, evLogSummary, evLastNight, weeklyReport, dayRecordCron } from "../extras.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init)); let w = 0;
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { w++; m.set(k, v); }, delete: async (k) => m.delete(k), writes: () => w, m };
}

const LIST = DEFAULT_ROUTINES;
const R = (id) => LIST.find((r) => r.id === id);

test("rutiner: navne og ord findes", () => {
  assert.equal(findRoutine(LIST, "godnat").id, "godnat");
  assert.equal(findRoutine(LIST, "jeg går i seng").id, "godnat");
  assert.equal(findRoutine(LIST, "Jeg tager hjemmefra nu").id, "hjemmefra");
  assert.equal(findRoutine(LIST, "jeg er på vej hjem").id, "kommerhjem");
  assert.equal(findRoutine(LIST, "dans"), null);
});

test("rutiner: kortet viser kun trin der er sat op", () => {
  const c = describeRoutine(R("hjemmefra"), {});
  assert.equal(c.lines.length, 1);
  assert.match(c.lines[0], /Sluk alle lys/);
  assert.equal(describeRoutine(R("hjemmefra"), { ECOVACS_AK: "x" }).lines.length, 2);
});

test("rutine godnat: slukker det tændte, sætter bilen til billig strøm, viser i morgen", async () => {
  const off = [];
  const msg = await runRoutine({ GROWATT_APP_KEY: "k" }, R("godnat"), {
    allDevices: async () => ({ items: [{ name: "Stue", on: true }, { name: "Køkken", on: false }, { name: "Gang", on: true }] }),
    setDevice: async (_e, d) => off.push(d.name),
    carStatus: async () => ({ linked: true, mode: "off", charging: false }),
    carCommand: async (_e, a) => (assert.equal(a.mode, "cheap"), "Lader 02–05"),
    carUntilMs: () => 1, tz: "Europe/Copenhagen",
    listEvents: async () => [{ start: "2026-12-12T08:30", title: "Tandlæge" }],
  });
  assert.deepEqual(off, ["Stue", "Gang"]);
  assert.match(msg, /Slukkede 2 af 2/);
  assert.match(msg, /Lader 02–05/);
  assert.match(msg, /08:30 Tandlæge/);
});

test("rutine: en fejl stopper ikke resten", async () => {
  const msg = await runRoutine({}, R("godnat"), {
    allDevices: async () => { throw new Error("Govee nede"); },
    listEvents: async () => [],
  });
  assert.match(msg, /⚠️.*Govee nede/);
  assert.match(msg, /Ingen aftaler i morgen/);
});

test("rutine: egne trin – gruppe, IFTTT, besked og indkøbsliste", async () => {
  const calls = [];
  const r = cleanRoutine({ name: "Kommer hjem", icon: "🏡", steps: [
    { t: "group", group: "Stuen", on: true }, { t: "ifttt", event: "fnug hjem!" }, { t: "notify", text: "Velkommen hjem" }, { t: "shop" }, { t: "hack" },
  ] });
  assert.equal(r.steps.length, 4);
  assert.equal(r.steps[1].event, "fnughjem");
  const msg = await runRoutine({ IFTTT_KEY: "abc" }, r, {
    findGroup: async (_e, n) => ({ name: n, members: [] }),
    groupSet: async (_e, g, on) => `💡 ${g.name}: ${on ? "tændt" : "slukket"}`,
    fetch: async (u) => (calls.push(u), { ok: true }),
    shopGet: async () => [{ text: "mælk" }, { text: "brød", done: true }],
  });
  assert.match(msg, /Stuen: tændt/);
  assert.equal(calls[0], "https://maker.ifttt.com/trigger/fnughjem/with/key/abc");
  assert.match(msg, /Velkommen hjem/);
  assert.match(msg, /Mangler: mælk$/m);
});

test("rutine: ugyldige rutiner gemmes ikke", async () => {
  const FNUG = kv();
  const out = await saveRoutines({ FNUG }, [{ name: "", steps: [{ t: "shop" }] }, { name: "Tom", steps: [] }, { name: "OK", steps: [{ t: "shop" }], when: { type: "time", at: "25:00" } }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].when.type, "manual");
});

test("rutine på klokkeslæt: spørg-rutine giver én besked med link, auto kører selv", async () => {
  const FNUG = kv();
  const env = { FNUG, GROWATT_APP_KEY: "k" };
  const deps = { carStatus: async () => ({ linked: true, mode: "off" }), carCommand: async () => "Lader 02–05", carUntilMs: () => 1, listEvents: async () => [] };
  const a = await routineCron(env, { day: "2026-12-12", hm: "22:05", weekday: 6 }, deps);
  assert.equal(a.length, 1);
  assert.match(a[0].url, /#rutine=godnat/);
  assert.equal((await routineCron(env, { day: "2026-12-12", hm: "22:05", weekday: 6 }, deps)).length, 0);
  const b = await routineCron(env, { day: "2026-12-12", hm: "21:30", weekday: 6 }, deps);
  assert.equal(b.length, 1);
  assert.match(b[0].body, /Lader 02–05/);
  assert.equal((await routineCron(env, { day: "2026-12-12", hm: "21:20", weekday: 6 }, deps)).length, 0);
});

test("rutine via link: kræver nøgle, højst én gang i minuttet", async () => {
  const FNUG = kv();
  const env = { FNUG };
  const k = await hookKey(env);
  assert.equal((await routineHook(env, "kommerhjem", "forkert", {})).status, 403);
  assert.equal((await routineHook(env, "findesikke", k, {})).status, 404);
  const ok = await routineHook(env, "kommerhjem", k, { shopGet: async () => [] });
  assert.equal(ok.status, 200);
  assert.match(ok.msg.url, /#rutine=kommerhjem/);
  assert.equal((await routineHook(env, "kommerhjem", k, {})).status, 429);
});

test("ladelog: lægger kWh og pris sammen og gemmer når bilen stopper", async () => {
  const FNUG = kv();
  const env = { FNUG, TIMEZONE: "Europe/Copenhagen" };
  let t = Date.now() - 3 * 3600e3;
  await evTick(env, { charging: true, carKw: 11 }, { now: t, ore: async () => 100 });
  for (let i = 0; i < 6; i++) { t += 10 * 60e3; await evTick(env, { charging: true, carKw: 11 }, { now: t, ore: async () => 100 }); }
  const mid = await evLogSummary(env);
  assert.equal(mid.charging_now.kwh_so_far, 11);
  const r = await evTick(env, { charging: false }, { now: t + 600e3 });
  assert.equal(r.saved.kwh, 11);
  assert.equal(r.saved.kr, 11);
  const night = await evLastNight(env);
  assert.equal(night.kwh, 11);
  assert.equal(night.ore, 100);
  assert.equal((await evLogSummary(env)).sessions.length, 1);
});

test("ladelog: et kort blip gemmes ikke", async () => {
  const FNUG = kv();
  const env = { FNUG };
  const t = Date.now();
  await evTick(env, { charging: true, carKw: 11 }, { now: t, ore: async () => 100 });
  await evTick(env, { charging: true, carKw: 11 }, { now: t + 60e3, ore: async () => 100 });
  const r = await evTick(env, { charging: false }, { now: t + 120e3 });
  assert.equal(r.saved, undefined);
});

test("ugerapport: samler sol, bil, skridt og søvn", async () => {
  const day = "2026-12-13";
  const FNUG = kv({
    "week:log": JSON.stringify([{ day: "2026-12-13", solar: 3.2, evKwh: 20, evKr: 30, cam: 4 }, { day: "2026-12-12", solar: 5.1, evKwh: 0, evKr: 0, cam: 2 }]),
    "health:2026-12-13": JSON.stringify({ steps: 8000, sleepMin: 420 }),
    "health:2026-12-12": JSON.stringify({ steps: 4000, sleepMin: 480 }),
  });
  const r = await weeklyReport({ FNUG }, day);
  assert.match(r.body, /Solceller: 8 kWh/);
  assert.match(r.body, /Bilen: 20 kWh for ca. 30 kr/);
  assert.match(r.body, /Skridt: 12\.000 \(6\.000 om dagen\)/);
  assert.match(r.body, /Søvn: 7 t 30 min/);
  assert.match(r.body, /Kameraer: 6/);
});

test("dagslog: én skrivning pr. dag, kun om aftenen", async () => {
  const FNUG = kv();
  const env = { FNUG };
  await dayRecordCron(env, { day: "2026-12-11", hm: "12:00" }, { houseEnergy: async () => ({ solar_today_kwh: 2 }), fetchHourlyPrices: async () => [] });
  assert.equal(FNUG.writes(), 0);
  await dayRecordCron(env, { day: "2026-12-11", hm: "23:05" }, { houseEnergy: async () => ({ solar_today_kwh: 2 }), fetchHourlyPrices: async () => [] });
  await dayRecordCron(env, { day: "2026-12-11", hm: "23:15" }, { houseEnergy: async () => ({ solar_today_kwh: 2 }), fetchHourlyPrices: async () => [] });
  assert.equal(FNUG.writes(), 1);
});

test("ugerapport: spareråd når de billige timer er tydeligt billigere end kl. 17–20", async () => {
  const days = ["2026-12-13", "2026-12-12", "2026-12-11", "2026-12-10"];
  const FNUG = kv({ "week:log": JSON.stringify(days.map((day) => ({ day, cheapOre: 80, peakOre: 230, cheapAt: 3 }))) });
  const r = await weeklyReport({ FNUG }, "2026-12-13");
  const tip = r.items.find((i) => /Spar ca/.test(i.line));
  assert.ok(tip);
  assert.match(tip.line, /1,8 kr/);
  assert.match(tip.sum, /kl\. 03/);
});

test("ugerapport: beskeden åbner ugens story", async () => {
  const r = await weeklyReport({ FNUG: kv() }, "2026-12-13");
  assert.equal(r.url, "./#uge");
});

const rule = (when, extra = {}) => ({ id: "r1", icon: "✨", name: "Regel", mode: "auto", on: true, when, steps: [{ t: "notify", text: "Hej" }], ...extra });
const at = { day: "2026-12-12", hm: "23:30", weekday: 6 };

test("hvis → så: kamera om natten kører reglen, ikke om dagen, og højst hvert 15. min", async () => {
  const FNUG = kv({ routines: JSON.stringify([rule({ type: "event", event: "cam", from: "23:00", to: "06:00", days: [] })]) });
  const env = { FNUG };
  const now = Date.now();
  const a = await fireEvent(env, "cam", { ...at, now }, {});
  assert.equal(a.length, 1);
  assert.match(a[0].body, /Hej/);
  assert.equal((await fireEvent(env, "cam", { ...at, now: now + 60e3 }, {})).length, 0);
  assert.equal((await fireEvent(env, "cam", { ...at, now: now + 16 * 60e3 }, {})).length, 1);
  assert.equal((await fireEvent({ FNUG: kv({ routines: FNUG.m.get("routines") }) }, "cam", { ...at, hm: "14:00" }, {})).length, 0);
});

test("hvis → så: tidsrum hen over midnat og ugedage", () => {
  const w = { from: "22:00", to: "06:00", days: [1, 2] };
  assert.equal(inWindow(w, "23:00", 1), true);
  assert.equal(inWindow(w, "05:59", 2), true);
  assert.equal(inWindow(w, "12:00", 1), false);
  assert.equal(inWindow(w, "23:00", 6), false);
});

test("hvis → så: batteri under grænse og sol over grænse – én gang om dagen", async () => {
  const FNUG = kv({ routines: JSON.stringify([
    rule({ type: "event", event: "battery_low", value: 25 }, { id: "lav" }),
    rule({ type: "event", event: "solar_high", value: 2 }, { id: "sol" }),
  ]) });
  const deps = { houseEnergy: async () => ({ battery_pct: 18, solar_kw: 3.4 }) };
  const a = await eventsCron({ FNUG, GROWATT_API_TOKEN: "x" }, at, deps);
  assert.equal(a.length, 2);
  assert.equal((await eventsCron({ FNUG, GROWATT_API_TOKEN: "x" }, at, deps)).length, 0);
  const b = await eventsCron({ FNUG: kv({ routines: FNUG.m.get("routines") }), GROWATT_API_TOKEN: "x" }, at, { houseEnergy: async () => ({ battery_pct: 60, solar_kw: 1 }) });
  assert.equal(b.length, 0);
});

test("hvis → så: bilen starter og stopper", async () => {
  const FNUG = kv({ routines: JSON.stringify([rule({ type: "event", event: "car_start" }, { id: "s" }), rule({ type: "event", event: "car_stop" }, { id: "e" })]) });
  assert.equal((await eventsCron({ FNUG }, at, {})).length, 0);
  FNUG.m.set("ev:session", "{}");
  const a = await eventsCron({ FNUG }, at, {});
  assert.equal(a.length, 1);
  FNUG.m.delete("ev:session");
  assert.equal((await eventsCron({ FNUG }, at, {})).length, 1);
});

test("hvis → så: solnedgang hentes én gang og kører inden for 10 min", async () => {
  const FNUG = kv({ routines: JSON.stringify([rule({ type: "event", event: "sunset" })]), "loc:last": JSON.stringify({ lat: 57, lon: 9 }) });
  let calls = 0;
  const deps = { fetch: async () => (calls++, { json: async () => ({ daily: { sunrise: ["2026-12-12T08:50"], sunset: ["2026-12-12T15:41"] } }) }) };
  assert.equal((await eventsCron({ FNUG }, { ...at, hm: "15:00" }, deps)).length, 0);
  assert.equal((await eventsCron({ FNUG }, { ...at, hm: "15:45" }, deps)).length, 1);
  assert.equal(calls, 1);
});

test("hvis → så: ingen regler → ingen kald", async () => {
  const FNUG = kv({ routines: JSON.stringify([rule({ type: "manual" })]) });
  assert.deepEqual(await eventsCron({ FNUG, GROWATT_API_TOKEN: "x" }, at, { houseEnergy: async () => { throw new Error("må ikke kaldes"); } }), []);
});

test("hvis → så: gemmer grænser og tidsrum pænt", () => {
  const r = cleanRoutine({ name: "X", steps: [{ t: "shop" }], when: { type: "event", event: "battery_low", value: 500, from: "22:00", to: "06:00" } });
  assert.equal(r.when.value, 100);
  assert.equal(r.when.from, "22:00");
  assert.equal(cleanRoutine({ name: "X", steps: [{ t: "shop" }], when: { type: "event", event: "hack" } }).when.type, "manual");
});
