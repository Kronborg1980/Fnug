import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { homeClock, offsetMin, toHm } from "../sol.mjs";
import { cleanPlan, savePlans, planCron, planActive, resolveTime, validTime } from "../lysplan.mjs";
import { parseKey, setMany, saveGroups, withTypes, resolveKeys, applyNames, saveName, getNames } from "../groups.mjs";
import { guessRole } from "../tryghed.mjs";
import { getRoutines, renameGroups, saveRoutines, eventsCron, cleanRoutine } from "../routines.mjs";
import { tuyaSign, tuyaBri, tuyaDevices, tuyaSet } from "../tuya.mjs";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm; afterEach(() => { fm && fm.restore(); fm = null; });
const sunReply = { timezone: "Europe/Copenhagen", utc_offset_seconds: 3600, daily: { sunrise: ["2026-12-22T08:52"], sunset: ["2026-12-22T15:37"] } };
const NOW = Date.parse("2026-12-22T15:00:00Z");
const clk = (day, min, sun = { rise: "08:50", set: "15:40" }) => ({ day, min, hm: toHm(min), weekday: new Date(day + "T12:00:00Z").getUTCDay(), sun });

const post = async (env, path, body) => { const r = await worker.fetch(req(path, { body }), env, {}); return { status: r.status, j: await r.json() }; };

/* ---- Husets klokke ---- */
test("huset i Danmark, Fnug på færøsk tid: klokken og solen er husets", async () => {
  const env = makeEnv(); let n = 0;
  await env.FNUG.put("home:loc", JSON.stringify({ lat: 57.5, lon: 10 }));
  const fetch = async () => (n++, { json: async () => sunReply });
  const c = await homeClock(env, { now: NOW, fetch });
  assert.equal(c.tz, "Europe/Copenhagen"); assert.equal(c.hm, "16:00"); assert.equal(c.sun.set, "15:37"); assert.equal(c.known, true);
  await homeClock(env, { now: NOW + 3600e3, fetch });
  assert.equal(n, 1, "solen hentes én gang om dagen");
});
test("uden hjem eller net: Fnugs egen tid og cirka-sol", async () => {
  const env = makeEnv();
  const c = await homeClock(env, { now: NOW, fetch: async () => { throw new Error("intet net"); } });
  assert.equal(c.hm, "15:00"); assert.match(c.sun.set, /^\d\d:\d\d$/); assert.equal(c.known, false);
  assert.equal(offsetMin(Date.parse("2026-07-01T12:00:00Z"), "Europe/Copenhagen"), 120);
});
test("regel ved solnedgang rammer husets solnedgang, selv om Fnug kører færøsk tid", async () => {
  const env = makeEnv();
  await env.FNUG.put("home:loc", JSON.stringify({ lat: 57.5, lon: 10 }));
  await saveRoutines(env, [{ id: "a", name: "Aften", mode: "auto", when: { type: "event", event: "sunset" }, steps: [{ t: "notify", text: "hej" }] }]);
  const deps = { tz: "Atlantic/Faroe", fetch: async () => ({ json: async () => ({ ...sunReply, utc_offset_seconds: offsetMin(Date.now(), "Atlantic/Faroe") * 60 + 3600 }) }) };
  assert.equal((await eventsCron(env, { day: "2026-12-22", hm: "15:40", weekday: 2 }, deps)).length, 0, "15:37 dansk tid er 14:37 på Færøerne");
  assert.equal((await eventsCron(env, { day: "2026-12-22", hm: "14:40", weekday: 2 }, deps)).length, 1);
});

/* ---- Lys-planer ---- */
test("planer renses, og tider kan følge solen", () => {
  assert.equal(validTime("set+15"), true); assert.equal(validTime("set+999"), false); assert.equal(validTime("25:00"), false);
  assert.equal(resolveTime("set-30", { rise: "08:50", set: "15:40" }), 15 * 60 + 10);
  assert.equal(cleanPlan({ g: "a", from: "17:00", to: "17:00" }), null);
  assert.equal(cleanPlan({ from: "17:00", to: "18:00" }), null);
  const p = cleanPlan({ g: "a", from: "set", to: "22:30", bri: 400, days: [1, 1, 9] });
  assert.equal(p.bri, null); assert.deepEqual(p.days, [1]);
});
const planDeps = (calls, skip) => ({ groups: [{ id: "g1", members: ["govee:A:", "govee:B:"] }], skip, resolveKeys: async (k) => k.map((x) => ({ name: x })), setMany: async (_e, l, p) => (calls.push([l.map((x) => x.name).join("+"), p]), { ok: l.length, fail: [] }) });
test("plan: tænder og slukker én gang, også hen over midnat", async () => {
  const env = makeEnv(), calls = [], d = planDeps(calls);
  await savePlans(env, [{ id: "p", g: "g1", from: "23:58", to: "00:30", bri: 40 }]);
  await planCron(env, clk("2026-12-22", 23 * 60 + 58), d);
  await planCron(env, clk("2026-12-23", 3), d); // samme tænding må ikke komme igen efter midnat
  await planCron(env, clk("2026-12-23", 30), d); await planCron(env, clk("2026-12-23", 35), d);
  assert.deepEqual(calls, [["govee:A:+govee:B:", { on: true, bri: 40 }], ["govee:A:+govee:B:", { on: false }]]);
});
test("plan: ugedage, og en anden plan holder lyset tændt", async () => {
  const env = makeEnv(), calls = [], d = planDeps(calls);
  await savePlans(env, [{ id: "a", g: "g1", from: "17:00", to: "20:00", days: [2] }, { id: "b", g: "g1", from: "19:00", to: "22:00" }]);
  await planCron(env, clk("2026-12-23", 17 * 60), d); assert.equal(calls.length, 0, "onsdag");
  await planCron(env, clk("2026-12-22", 20 * 60), d); assert.equal(calls.length, 0, "plan b er i gang → sluk ikke");
  await planCron(env, clk("2026-12-22", 22 * 60), d); assert.equal(calls[0][1].on, false);
  assert.equal(planActive({ on: true, days: [], from: "22:00", to: "02:00" }, clk("2026-12-22", 60)), true);
});
test("plan: lamper, som 'vi er væk' styrer, bliver ladt i fred", async () => {
  const env = makeEnv(), calls = [];
  await savePlans(env, [{ id: "a", g: "g1", from: "17:00", to: "20:00" }]);
  await planCron(env, clk("2026-12-22", 17 * 60), planDeps(calls, new Set(["govee:A:"])));
  assert.equal(calls[0][0], "govee:B:");
});

/* ---- Rum ---- */
test("nøgler læses rigtigt for alle mærker", () => {
  assert.deepEqual(parseKey("govee:AA:BB:CC:"), { kind: "govee", id: "AA:BB:CC", res: "" });
  assert.deepEqual(parseKey("aqara:lumi.1:4.1.85"), { kind: "aqara", id: "lumi.1", res: "4.1.85" });
  assert.deepEqual(parseKey("tuya:bf123:switch_led"), { kind: "tuya", id: "bf123", res: "switch_led" });
  assert.equal(parseKey("x"), null);
});
test("mange lamper: uden dæmper tændes de bare, og fejl stopper ikke resten", async () => {
  const seen = [], r = await setMany({}, [{ id: 1, dim: true, name: "a" }, { id: 2, name: "b" }, { id: 3, name: "c" }], { bri: 40 }, async (_e, d, p) => { seen.push([d.id, p]); if (d.id === 3) throw new Error("x"); });
  assert.deepEqual(seen, [[1, { bri: 40 }], [2, { on: true }], [3, { on: true }]]);
  assert.deepEqual(r, { ok: 2, fail: ["c"] });
});
test("et rum får nyt navn → reglerne følger med", async () => {
  const env = makeEnv(), old = await saveGroups(env, [{ id: "g1", name: "Stuen", members: [], type: "stue" }]);
  await saveRoutines(env, [{ id: "r", name: "Hygge", steps: [{ t: "group", group: "Stuen", on: true, bri: 40 }] }]);
  await renameGroups(env, old, await saveGroups(env, [{ id: "g1", name: "Dagligstue", members: [] }]));
  const [r] = await getRoutines(env);
  assert.equal(r.steps[0].group, "Dagligstue"); assert.equal(r.steps[0].bri, 40);
  assert.equal(withTypes([{ name: "Køkken" }])[0].type, "koekken");
  assert.equal(cleanRoutine({ name: "x", steps: [{ t: "group", group: "A", on: false, bri: 40 }] }).steps[0].bri, undefined);
});

/* ---- Tuya: Spectrum, LDV, Nedis ---- */
const TUYA = { TUYA_ID: "id", TUYA_SECRET: "hemmelig" };
const tuyaMock = (devs, sent = []) => mockFetch([
  { match: /\/v1\.0\/token/, reply: () => ({ success: true, result: { access_token: "tok", expire_time: 7200 } }) },
  { match: /associated-users/, reply: () => ({ success: true, result: { devices: devs, has_more: false } }) },
  { match: /\/status$/, reply: (u) => ({ success: true, result: devs.find((d) => u.includes(d.id)).status }) },
  { match: /\/commands$/, reply: (u, o) => { sent.push(JSON.parse(o.body).commands); return { success: true, result: true }; } },
]);
const DEV = [
  { id: "spectrum1", name: "Spectrum GU10", online: true, status: [{ code: "switch_led", value: true }, { code: "work_mode", value: "white" }, { code: "bright_value_v2", value: 505 }] },
  { id: "ldvfarve1", name: "LDV farve", online: true, status: [{ code: "switch_led", value: false }, { code: "work_mode", value: "colour" }, { code: "bright_value_v2", value: 1000 }, { code: "colour_data_v2", value: '{"h":10,"s":900,"v":500}' }] },
  { id: "nedisstik", name: "Nedis stik", online: false, status: [{ code: "switch_1", value: true }, { code: "switch_2", value: false }] },
  { id: "sensor0001", name: "Sensor", online: true, status: [{ code: "va_temperature", value: 21 }] },
];
test("tuya: signaturen er HMAC-SHA256 med store bogstaver", async () => {
  const s = await tuyaSign({ id: "id", secret: "s", t: "1", method: "GET", path: "/x" });
  assert.match(s, /^[0-9A-F]{64}$/);
  assert.notEqual(s, await tuyaSign({ id: "id", secret: "s", token: "t", t: "1", method: "GET", path: "/x" }));
});
test("tuya: lys og stik med tilstand, sensorer skjules", async () => {
  const env = makeEnv(TUYA); fm = tuyaMock(DEV);
  const r = await tuyaDevices(env);
  assert.deepEqual(r.items.map((x) => [x.name, x.on, x.bri, x.online, x.dim]), [["Spectrum GU10", true, 51, true, true], ["LDV farve", false, 51, true, true], ["Nedis stik (1)", true, null, false, false], ["Nedis stik (2)", false, null, false, false]]);
  assert.equal(r.hidden[0].name, "Sensor");
  assert.equal(tuyaBri([{ code: "bright_value", value: 255 }]), 100);
});
test("tuya: dæmp hvidt lys, og farvet lys beholder farven", async () => {
  const env = makeEnv(TUYA), sent = []; fm = tuyaMock(DEV, sent);
  await tuyaSet(env, { id: "spectrum1", res: "switch_led", bri: 100 });
  await tuyaSet(env, { id: "ldvfarve1", res: "switch_led", bri: 20 });
  await tuyaSet(env, { id: "nedisstik", res: "switch_2", on: true });
  assert.deepEqual(sent[0], [{ code: "switch_led", value: true }, { code: "bright_value_v2", value: 1000 }]);
  assert.deepEqual(sent[1][1], { code: "colour_data_v2", value: { h: 10, s: 900, v: 200 } });
  assert.deepEqual(sent[2], [{ code: "switch_2", value: true }]);
  await assert.rejects(tuyaSet(env, { id: "../x", res: "switch_led", on: true }), /Mangler enhed/);
  assert.equal(fm.calls.filter((c) => /token/.test(c.url)).length, 1, "nøglen genbruges");
});
test("tuya: udløbet adgang forklares på dansk", async () => {
  const env = makeEnv(TUYA); fm = mockFetch([{ match: /token/, reply: () => ({ success: false, code: 28841002, msg: "expired" }) }]);
  await assert.rejects(tuyaDevices(env), /udløbet/);
});
test("tuya-lamper i et rum styres uden at slå alle lamper op", async () => {
  const l = await resolveKeys(makeEnv(), ["tuya:spectrum1:switch_led", "aqara:lumi.1:4.1.85"]);
  assert.deepEqual(l.map((x) => [x.kind, x.dim]), [["tuya", true], ["aqara", false]]);
});

/* ---- eWeLink ---- */
const EWE = { EWELINK_ID: "app", EWELINK_SECRET: "hemmelig", TOKEN_KEY: "0123456789abcdef0123456789abcdef" };
const THINGS = [
  { itemType: 1, itemData: { deviceid: "100012ab", name: "Loft", online: true, params: { switch: "on" } } },
  { itemType: 1, itemData: { deviceid: "1000dim1", name: "Dæmper", online: true, params: { switch: "off", brightness: 40 } } },
  { itemType: 1, itemData: { deviceid: "10004ch1", name: "Kontakt", online: false, params: { switches: [{ switch: "on", outlet: 0 }, { switch: "off", outlet: 1 }] } } },
  { itemType: 1, itemData: { deviceid: "1000temp", name: "Termometer", params: { currentTemperature: "20" } } },
  { itemType: 3, itemData: { id: "gruppe" } },
];
test("ewelink: login via deres egen side, token gemmes krypteret, og tilstand/styring virker", async () => {
  const env = makeEnv(EWE), sent = [];
  fm = mockFetch([
    { match: /oauth\/token/, reply: (u, o) => { assert.match(u, /^https:\/\/eu-apia\.coolkit\.cc/); assert.match(o.headers.Authorization, /^Sign /); return { error: 0, data: { accessToken: "AT-hemmelig", refreshToken: "RT" } }; } },
    { match: /device\/thing\?/, reply: () => ({ error: 0, data: { thingList: THINGS } }) },
    { match: /thing\/status/, reply: (u, o) => { sent.push(JSON.parse(o.body)); return { error: 0, data: {} }; } },
  ]);
  const { url } = (await post(env, "/auth/start", { provider: "ewelink" })).j, q = new URL(url);
  assert.equal(q.origin, "https://c2ccdn.coolkit.cc"); assert.ok(!url.includes("hemmelig"));
  const bad = await worker.fetch(new Request("https://fnug.test/auth/ewelink/callback?code=c&region=eu&state=forkert"), env, {});
  assert.match(bad.headers.get("location"), /error=ewelink/);
  const ok = await worker.fetch(new Request(`https://fnug.test/auth/ewelink/callback?code=c&region=eu&state=${q.searchParams.get("state")}`), env, {});
  assert.match(ok.headers.get("location"), /connected=ewelink/);
  assert.ok(!(await env.FNUG.get("ewe:token")).includes("AT-hemmelig"), "skal være krypteret");
  const { j } = await post(env, "/devices", {});
  assert.deepEqual(j.items.map((x) => [x.name, x.on, x.dim, x.key]), [["Loft", true, false, "ewe:100012ab:"], ["Dæmper", false, true, "ewe:1000dim1:"], ["Kontakt (1)", true, false, "ewe:10004ch1:0"], ["Kontakt (2)", false, false, "ewe:10004ch1:1"]]);
  await post(env, "/devices/set", { kind: "ewe", id: "10004ch1", res: "1", on: true });
  await post(env, "/devices/many", { bri: 70, items: [{ kind: "ewe", id: "1000dim1", res: "", dim: true }] });
  assert.deepEqual(sent, [{ type: 1, id: "10004ch1", params: { switches: [{ switch: "on", outlet: 1 }] } }, { type: 1, id: "1000dim1", params: { switch: "on", brightness: 70 } }]);
  assert.deepEqual(parseKey("ewe:100012ab:"), { kind: "ewe", id: "100012ab", res: "" });
});

/* ---- Ruter ---- */
test("/lys giver rum, planer, tre aftener og husets klokke – og kræver app-kode", async () => {
  const env = makeEnv();
  await saveGroups(env, [{ id: "g1", name: "Stuen", members: ["govee:A:"] }]);
  await post(env, "/tryg/set", { lights: [{ id: "A", kind: "govee", name: "Loft", sku: "H" }] });
  const { j } = await post(env, "/lys", {});
  assert.equal(j.groups[0].type, "stue"); assert.equal(j.sims.length, 3); assert.equal(j.sims[0].lanes[0].role, "stue"); assert.ok(j.clock.sun.set);
  assert.equal((await worker.fetch(req("/lys", { body: {}, token: "forkert" }), env, {})).status, 401);
});
test("/devices/many styrer flere lamper med én linje i loggen", async () => {
  const env = makeEnv(TUYA), sent = []; fm = tuyaMock(DEV, sent);
  const { j } = await post(env, "/devices/many", { on: false, label: "Stuen", items: DEV.slice(0, 2).map((d) => ({ kind: "tuya", id: d.id, res: "switch_led", name: d.name })) });
  assert.deepEqual(j, { ok: 2, fail: [] }); assert.equal(sent.length, 2);
  assert.equal(JSON.parse(await env.FNUG.get("log:audit")).length, 1);
  assert.equal((await post(env, "/devices/many", { items: [] })).status, 400);
});
test("slås 'vi er væk' til i appen, følger lamperne planen med det samme", async () => {
  const env = makeEnv(TUYA), sent = []; fm = tuyaMock(DEV, sent);
  const { j } = await post(env, "/tryg/set", { on: true, lights: [{ id: "spectrum1", kind: "tuya", res: "switch_led", name: "Stue", dim: true }] });
  assert.equal(j.on, true); assert.equal(sent.length, 1); assert.equal(j.sims.length, 3);
});

/* ---- Navne ---- */
test("lamper med samme navn får et fast nummer, og egne navne vinder", async () => {
  const l = [{ key: "govee:C:", name: "Net Lights" }, { key: "govee:A:", name: "Net Lights" }, { key: "govee:B:", name: "Stander" }];
  assert.deepEqual(applyNames(l, {}).map((d) => d.name), ["Net Lights 2", "Net Lights 1", "Stander"], "nummeret følger lampen, ikke rækkefølgen");
  assert.deepEqual(applyNames(l, { "govee:C:": "Juletræ" }).map((d) => d.name), ["Juletræ", "Net Lights", "Stander"]);
  const env = makeEnv(); await saveName(env, "govee:C:", "  Juletræ "); assert.deepEqual(await getNames(env), { "govee:C:": "Juletræ" });
  await saveName(env, "govee:C:", ""); assert.deepEqual(await getNames(env), {}); await assert.rejects(saveName(env, "vrøvl", "x"), /Kender ikke/);
});
test("rum gættes også ud fra engelske fabriksnavne", () => {
  for (const [n, r] of [["Driveway 6", "ude"], ["Outdoor Ground Lights", "ude"], ["Net Lights", "ude"], ["Cone Tree Lights", "ude"], ["Front Door left Top", "ude"], ["Living room light", "stue"], ["Bedroom lamp", "sove"], ["Projector", "andet"]]) assert.equal(guessRole(n), r, n);
});
