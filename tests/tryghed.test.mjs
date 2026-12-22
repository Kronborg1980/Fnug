import { test } from "node:test";
import assert from "node:assert/strict";
import { trygGet, trygSet, trygOnPresence, trygCamAlert, trygCron, trygApply, simDay, simClock, laneAt, guessRole, simPreview, MAX_LAMPS } from "../tryghed.mjs";
import { makeEnv } from "./helpers.mjs";

const SUN = { rise: "08:50", set: "15:40" };
const clock = (day, hm, sun = SUN) => { const [h, m] = hm.split(":").map(Number); return { tz: "Europe/Copenhagen", day, hm, min: h * 60 + m, weekday: new Date(day + "T12:00:00Z").getUTCDay(), sun }; };
const lamp = (name, x = {}) => ({ id: name.replace(/\W/g, ""), sku: "H1", kind: "govee", name, dim: true, ...x });
const HOUSE = ["Stue loftslys", "Stander i stuen", "Køkken", "Soveværelse", "Badeværelse", "Entré", "Børneværelse", "Havelys"].map((n) => lamp(n));
const opt = { bed: "22:45", liv: 1, morgen: true };
const DAYS = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i, 12)).toISOString().slice(0, 10));
const lane = (day, role, o = opt) => simDay(day, o, HOUSE, SUN).find((l) => l.role === role);

test("til/fra, lamper renses, og en ny tur starter forfra", async () => {
  const env = makeEnv();
  assert.equal((await trygGet(env)).on, false);
  await env.FNUG.put("tryg:lamps", "{}");
  const t = await trygSet(env, { on: true, bed: "23:15", liv: 2, lights: [lamp("Stue"), { bad: 1 }, ...Array.from({ length: 20 }, (_, i) => lamp("L" + i))] });
  assert.equal(t.on, true); assert.equal(t.lights.length, MAX_LAMPS); assert.ok(t.since > 0);
  assert.equal(t.bed, "23:15"); assert.equal(t.liv, 2);
  assert.equal(await env.FNUG.get("tryg:lamps"), null);
  assert.equal((await trygSet(env, { bed: "vrøvl", liv: 9 })).bed, "23:15");
});
test("automatisk: tager hjemmefra → til, kommer hjem → fra", async () => {
  const env = makeEnv();
  assert.equal(await trygOnPresence(env, "home_leave"), null); // auto er slået fra
  await trygSet(env, { auto: true });
  assert.match((await trygOnPresence(env, "home_leave")).title, /til/);
  assert.equal((await trygGet(env)).on, true);
  assert.match((await trygOnPresence(env, "home_enter")).title, /Velkommen/);
  assert.equal((await trygGet(env)).on, false);
});
test("kamera-alarm kun når den er slået til", () => {
  assert.equal(trygCamAlert({ on: false }, { title: "Indkørsel" }), null);
  assert.match(trygCamAlert({ on: true }, { title: "Indkørsel", text: "Person" }).title, /Indkørsel/);
});
test("rum gættes ud fra lampens navn", () => {
  for (const [n, r] of [["Stue loftslys", "stue"], ["TV baglys", "stue"], ["Køkkenbord", "koekken"], ["Sengelampe", "sove"], ["Børneværelse", "boern"], ["Badeværelse", "bad"], ["Entré", "gang"], ["Havelys", "ude"], ["Udelampe", "ude"], ["Kontor", "kontor"], ["Lampe 7", "andet"]]) assert.equal(guessRole(n), r, n);
});
test("aftenen er ny hver dag, men fast for dagen (så appen kan vise den)", () => {
  assert.deepEqual(simDay(DAYS[3], opt, HOUSE, SUN), simDay(DAYS[3], opt, HOUSE, SUN));
  const starts = new Set(DAYS.map((d) => lane(d, "stue").segs.at(-1)[1]));
  assert.ok(starts.size >= 6, "stuen slukker på " + starts.size + " forskellige tidspunkter");
});
test("ser beboet ud: stuen er tændt hele aftenen, alt slukkes ved sengetid, intet lys midt på dagen", () => {
  for (const d of DAYS) {
    const lanes = simDay(d, opt, HOUSE, SUN), wd = new Date(d + "T12:00:00Z").getUTCDay();
    const on = (r, m) => laneAt(lanes.find((l) => l.role === r), m).on;
    for (const m of [17 * 60, 19 * 60, 21 * 60]) assert.ok(on("stue", m), `${d} ${m}`);
    for (const l of lanes) {
      assert.equal(laneAt(l, 13 * 60).on, false, d + " " + l.name + " kl. 13");
      assert.equal(laneAt(l, 24 * 60 + 50).on, false, d + " " + l.name + " kl. 00:50");
      for (const [a, b] of l.segs) { assert.equal(a % 5, 0); assert.equal(b % 5, 0); assert.ok(b > a); }
      for (let i = 1; i < l.segs.length; i++) assert.ok(l.segs[i][0] >= l.segs[i - 1][1], "overlap " + d + " " + l.name);
    }
    const bed = lanes.find((l) => l.role === "sove").segs.at(-1), stue = lanes[0].segs.at(-1);
    assert.ok(bed[1] > stue[1], "soveværelset slukker sidst");
    assert.ok(Math.abs(stue[1] - (22 * 60 + 45 + (wd === 5 || wd === 6 ? 45 : 0) - 10)) <= 30);
  }
});
test("børnene er i seng før de voksne, og badet bruges kort", () => {
  for (const d of DAYS) {
    const b = lane(d, "boern").segs.at(-1);
    assert.ok(b[1] <= 20 * 60, "børn " + b[1]);
    for (const [a, e] of lane(d, "bad").segs) assert.ok(e - a <= 25);
  }
});
test("lys sommeraften: intet lys før det er mørkt", () => {
  for (const l of simDay("2026-06-20", { ...opt, morgen: true }, HOUSE, { rise: "04:25", set: "22:20" })) for (const [a] of l.segs) assert.ok(a >= 22 * 60, l.name + " " + a);
});
test("efter midnat hører til aftenen før", () => {
  assert.deepEqual(simClock({ day: "2026-12-23", min: 90 }), { day: "2026-12-22", min: 1530 });
  assert.deepEqual(simClock({ day: "2026-12-23", min: 300 }), { day: "2026-12-23", min: 300 });
});
test("lampens rum følger gruppen, og lysstyrke sendes kun til lamper, der kan dæmpes", () => {
  const l = lamp("Lampe 7", { dim: false });
  const [x] = simDay(DAYS[0], opt, [l], SUN, [{ id: "g", name: "Soveværelse", members: ["govee:Lampe7:"] }]);
  assert.equal(x.role, "sove"); assert.ok(x.segs.every((q) => q[2] === null));
});
test("kun ændringer sendes, og en lampe der ikke svarer prøves højst 3 gange", async () => {
  const env = makeEnv(), t = await trygSet(env, { on: true, ...opt, lights: [lamp("Stue"), lamp("Køkken")] });
  const calls = []; let fail = false;
  const deps = { groups: [], setDevice: async (_e, d, p) => { calls.push([d.name, p]); if (fail && d.name === "Stue") throw new Error("offline"); } };
  await trygApply(env, t, clock("2026-12-22", "17:10"), deps);
  assert.equal(calls.length, 2); assert.equal(calls[0][1].on, true);
  await trygApply(env, t, clock("2026-12-22", "17:15"), deps);
  assert.equal(calls.length, 2, "intet nyt → ingen kald");
  calls.length = 0; fail = true;
  for (const hm of ["23:30", "23:35", "23:40", "23:45", "23:50"]) await trygApply(env, t, clock("2026-12-22", hm), deps);
  assert.equal(calls.filter((c) => c[0] === "Stue").length, 3);
});
test("cron: slået fra → gør intet; 'Alt roligt' sendes én gang", async () => {
  const env = makeEnv(), deps = { groups: [], setDevice: async () => {}, camSummary: async () => ({ count: 0 }) };
  assert.deepEqual(await trygCron(env, clock("2026-12-17", "17:00"), deps), []);
  await trygSet(env, { on: true, lights: [lamp("Stue")] });
  assert.match((await trygCron(env, clock("2026-12-17", "21:30"), deps))[0].title, /Alt roligt/);
  assert.equal((await trygCron(env, clock("2026-12-17", "21:35"), deps)).length, 0);
});
test("forhåndsvisning: tre aftener, der ikke er ens", () => {
  const p = simPreview({ ...opt, lights: HOUSE }, clock("2026-12-22", "14:00"));
  assert.deepEqual(p.map((x) => x.day), ["2026-12-22", "2026-12-23", "2026-12-24"]);
  assert.notDeepEqual(p[0].lanes, p[1].lanes);
});
