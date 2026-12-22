import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { wizMessage, wizSave, wizSet, wizBox, wizDevices, wizBoxCheck, BOX_ALIVE } from "../wiz.mjs";
import { parseKey, resolveKeys, setMany, allDevices } from "../groups.mjs";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm; afterEach(() => { fm && fm.restore(); fm = null; });
const KEY = "00112233445566778899aabbccddeeff", A = "a8bb50000001", B = "a8bb50000002", T0 = 1790441723000;
const post = async (env, path, body) => { const r = await worker.fetch(req(path, { body }), env, {}); return { status: r.status, j: await r.json() }; };
const house = async (extra) => { const env = makeEnv(extra); await wizSave(env, [{ id: "A8:BB:50:00:00:01", name: "Sofalampe" }, { id: B, name: "Stik", dim: false }]); return env; };

test("signaturen er præcis som WiZ-pærerne vil have den (kendt svar fra pywizlight)", async () => {
  const j = JSON.parse(await wizMessage({ WIZ_KEY: KEY }, { on: true }, { sign: true, now: T0 }));
  assert.deepEqual(j, { method: "setPilot", env: "pro", params: { state: true, sigTs: 1790441723 }, hmac: "vARMv4JpVsxYabcBovABd25ISBzYT8+71v0CUtpU1sg=" });
});
test("besked: mindst 10 %, slukket har ingen styrke, og uden nøgle siges det pænt", async () => {
  assert.deepEqual(JSON.parse(await wizMessage({}, { bri: 3 })).params, { state: true, dimming: 10 });
  assert.deepEqual(JSON.parse(await wizMessage({}, { on: false, bri: 50 })).params, { state: false });
  await assert.rejects(wizMessage({}, {}), /Vælg/); await assert.rejects(wizMessage({}, { bri: 500 }), /1-100/);
  await assert.rejects(wizMessage({}, { on: true }, { sign: true }), /nøgle/);
});
test("uden hjemme-boks: pærerne vises som kun hjemme og kan ikke styres fra serveren", async () => {
  const env = await house(), r = await allDevices(env);
  assert.deepEqual(r.items.map((d) => [d.key, d.name, d.local, d.online, d.plug]), [[`wiz:${A}:`, "Sofalampe", true, false, false], [`wiz:${B}:`, "Stik", true, false, true]]);
  assert.equal(r.stats.wizOn, true); assert.equal(r.stats.wizBox, false);
  await assert.rejects(wizSet(env, { id: A, on: true }), /IFTTT/);
});
test("ude uden hjemme-boks: WiZ via IFTTT (én hændelse pr. pære)", async () => {
  const env = await house({ IFTTT_KEY: "k" });
  let url;
  const r = await wizSet(env, { id: A, on: false }, Date.now(), async (u) => { url = u; return { ok: true }; });
  assert.equal(r.via, "ifttt"); assert.match(url, /trigger\/wiz_sofalampe_off\/with\/key\/k/);
  const d = await wizDevices(env); assert.equal(d.items[0].local, undefined); assert.deepEqual(d.items[0].ifttt, ["wiz_sofalampe_on", "wiz_sofalampe_off"]);
});
test("hjemme-boks: melder tilstand, får ønsket, og KV skrives kun ved ændring", async () => {
  const env = await house({ WIZ_KEY: KEY }), st = { [A]: { on: false, bri: 40 }, ffffffffffff: { on: true } };
  assert.deepEqual((await wizBox(env, { states: st }, T0)).wants, []);
  const w = env.FNUG.writes; await wizBox(env, { states: st }, T0 + 45e3); assert.equal(env.FNUG.writes, w, "samme tilstand skrives ikke igen");
  const d = await wizDevices(env, T0 + 60e3); assert.equal(d.box, true); assert.equal(d.total, 2);
  assert.deepEqual([d.items[0].online, d.items[0].bri, d.items[0].local, d.items[1].online], [true, 40, undefined, false]);
  await wizSet(env, { id: A, on: true, bri: 60 }, T0 + 60e3);
  const [x] = (await wizBox(env, { states: st }, T0 + 90e3)).wants;
  assert.equal(x.id, A); assert.equal(x.t, T0 + 60e3); assert.deepEqual(JSON.parse(x.msg), { method: "setPilot", params: { state: true, dimming: 60 } });
  assert.equal(JSON.parse(x.signed).params.sigTs, Math.floor((T0 + 90e3) / 1000), "signaturen er frisk, hver gang boksen spørger");
  assert.equal((await wizBox(env, {}, T0 + 7 * 3600e3)).wants.length, 0, "gamle ønsker udføres ikke mange timer efter");
});
test("boksen går i stå: én besked, og den nulstilles, når den er tilbage", async () => {
  const env = await house(); assert.deepEqual(await wizBoxCheck(env, T0), [], "ingen boks, ingen besked");
  await wizBox(env, {}, T0); const late = T0 + BOX_ALIVE + 1;
  assert.equal((await wizBoxCheck(env, late)).length, 1); assert.equal((await wizBoxCheck(env, late + 300e3)).length, 0);
  await wizBox(env, {}, late + 600e3); assert.equal((await wizBoxCheck(env, late + 600e3 + BOX_ALIVE + 1)).length, 1);
});
test("grupper: WiZ kan ligge i et rum, og fejler det, står navnet i svaret", async () => {
  const env = await house(); assert.deepEqual(parseKey(`wiz:${A}:`), { kind: "wiz", id: A, res: "" });
  const l = await resolveKeys(env, [`wiz:${A}:`, `wiz:${B}:`, "wiz:000000000000:"]);
  assert.deepEqual(l.map((d) => [d.name, d.dim]), [["Sofalampe", true], ["Stik", false]]);
  assert.deepEqual(await setMany(env, l, { on: true }), { ok: 0, fail: ["Sofalampe", "Stik"] });
});
test("ruter: kræver app-kode, nøglen kommer aldrig ud, og signering virker", async () => {
  fm = mockFetch([]); const env = makeEnv({ TOKEN_KEY: "x".repeat(40) });
  assert.equal((await worker.fetch(req("/wiz/box", { body: {}, token: "forkert" }), env, {})).status, 401);
  await post(env, "/creds/save", { service: "wiz", fields: { WIZ_KEY: KEY } });
  await post(env, "/wiz/save", { lamps: [{ id: A, name: "Sofalampe" }] });
  const s = await post(env, "/wiz/status", {}), g = await post(env, "/wiz/sign", { on: true, bri: 30 }), c = await post(env, "/creds", {});
  assert.deepEqual([s.j.key, s.j.lamps.length, s.j.box], [true, 1, null]); assert.match(JSON.parse(g.j.msg).hmac, /=$/);
  assert.ok(!JSON.stringify([s, g, c, [...env.FNUG.m.values()]]).includes(KEY));
});
test("filen fra WiZ-appen: nøgle og navne findes, uanset hvordan den er bygget", () => {
  const src = readFileSync(new URL("../lys.js", import.meta.url), "utf8"), f = src.slice(src.indexOf("function wizExport(j) {"), src.indexOf("async function wizPanel()"));
  const x = vm.runInNewContext(`(${f.trim()})`);
  const plain = (o) => JSON.parse(JSON.stringify(o));
  assert.deepEqual(plain(x({ home: { udp_signing_key: KEY, rooms: [{ name: "Stue", devices: [{ mac: "A8BB50000001", name: "Sofa" }] }] } })), { key: KEY, names: { [A]: "Sofa" } });
  assert.deepEqual(plain(x([{ security_key: KEY }, { macAddress: "a8:bb:50:00:00:02", displayName: "Loft" }])), { key: KEY, names: { [B]: "Loft" } });
  assert.deepEqual(plain(x({ foo: 1 })), { key: "", names: {} });
});
