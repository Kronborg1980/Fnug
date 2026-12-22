import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { isUnlockName, isLockSceneName, lockWord, doorWord, aqaraLocks, aqaraDoor, aqaraControl, aqaraRunScene, aqaraConnect } from "../aqara.mjs";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

const aqEnv = () => makeEnv({ AQARA_APP_ID: "app", AQARA_KEY_ID: "K.1", AQARA_APP_KEY: "secret" });
// En U200 (Matter) + en lampe. LockState=2 (ulåst), DoorState=1 (lukket). Scener: "Lås hoveddøren" og en farlig "Lås døren op".
function lockMock(calls, { unlockTrait = true } = {}) {
  return mockFetch([{ match: /aqara\.com/, reply: (u, o) => {
    const { intent, data } = JSON.parse(o.body); calls.push({ intent, data });
    const traits = [{ traitCode: "LockState", parameter: { writable: false } }, { traitCode: "DoorState", parameter: { writable: false } }];
    if (unlockTrait) traits.push({ traitCode: "RemoteUnlock", parameter: { writable: true } });
    const R = {
      "config.auth.getToken": { accessToken: "AT", refreshToken: "RT", expiresIn: "315360000" },
      "query.device.info": { data: [{ did: "matt.lock1", deviceName: "Front Door", model: "aqara.matter.4447_1", positionId: "p1", state: 1 }, { did: "matt.lamp", deviceName: "Lampe", model: "aqara.matter.4447_2", positionId: "p1", state: 1 }] },
      "query.position.info": { data: [{ positionId: "p1", positionName: "Front Door" }] },
      "spec.query.specdevice.config": intent === "spec.query.specdevice.config" && { data: data.dids.map((id) => ({ deviceId: id, endpoints: id === "matt.lock1" ? [{ endpointId: 1, functions: [{ functionCode: "DoorLock", traits }] }] : [{ endpointId: 1, functions: [{ functionCode: "OnOff", traits: [{ traitCode: "OnOff" }] }] }] })) },
      "spec.query.trait": { data: [{ deviceId: "matt.lock1", endpointId: 1, functionCode: "DoorLock", traitCode: "LockState", value: 2 }, { deviceId: "matt.lock1", endpointId: 1, functionCode: "DoorLock", traitCode: "DoorState", value: 1 }] },
      "query.scene.listByPositionId": { data: [{ sceneId: "s1", name: "Lås hoveddøren" }, { sceneId: "s2", name: "Lås døren op" }, { sceneId: "s3", name: "Godnat" }] },
      "spec.write.trait": { data: [{ code: 0 }] },
      "config.scene.run": {},
    };
    return new Response(JSON.stringify({ code: 0, result: R[intent] ?? {} }));
  } }]);
}

test("dør: genkender oplåsnings-ord (også i scenenavne)", () => {
  for (const t of ["Lås op", "Lås hoveddøren op", "Åbn hoveddøren", "Unlock front door", "Oplås", "Låse op"]) assert.ok(isUnlockName(t), t);
  for (const t of ["Lås hoveddøren", "Lock door", "Godnat", "Klokken"]) assert.ok(!isUnlockName(t), t);
  assert.ok(isLockSceneName("Lås hoveddøren")); assert.ok(!isLockSceneName("Lås døren op")); assert.ok(!isLockSceneName("Godnat"));
});

test("dør: tal oversættes til låst/ulåst og åben/lukket (Matter-standard + Aqaras egen tekst)", () => {
  assert.equal(lockWord(1), "låst"); assert.equal(lockWord(2), "ulåst"); assert.equal(lockWord(0), "ulåst"); assert.equal(lockWord(null), "ukendt");
  assert.equal(lockWord(0, { enums: [{ value: 0, name: "Locked" }] }), "låst");
  assert.equal(doorWord(1), "lukket"); assert.equal(doorWord(0), "åben"); assert.equal(doorWord(5), "åben"); assert.equal(doorWord(undefined), null);
});

test("dør: finder låsen, læser status, og husker hvor felterne er (få KV-skrivninger)", async () => {
  const env = aqEnv(), calls = []; fm = lockMock(calls);
  await aqaraConnect(env, "a@b.dk", "1");
  const r = await aqaraLocks(env);
  assert.equal(r.items.length, 1);
  assert.deepEqual({ ...r.items[0] }, { id: "matt.lock1", name: "Front Door", room: "Front Door", online: true, state: "ulåst", door: "lukket", canUnlock: true, canLock: true, lockScene: "Lås hoveddøren" });
  const w = env.FNUG.writes; calls.length = 0;
  await aqaraLocks(env);
  assert.equal(env.FNUG.writes, w, "ingen nye KV-skrivninger, når intet har ændret sig");
  assert.ok(!calls.some((c) => c.intent === "spec.query.specdevice.config"), "låsens felter hentes fra KV anden gang");
});

test("dør: låse op skriver RemoteUnlock=true; låse bruger scenen 'Lås hoveddøren'", async () => {
  const env = aqEnv(), calls = []; fm = lockMock(calls);
  await aqaraConnect(env, "a@b.dk", "1");
  const u = await aqaraDoor(env, { id: "matt.lock1", action: "unlock" });
  assert.match(u.message, /låst op/);
  assert.deepEqual(calls.find((c) => c.intent === "spec.write.trait").data.traits[0], { deviceId: "matt.lock1", endpointId: 1, functionCode: "DoorLock", traitCode: "RemoteUnlock", value: true });
  const l = await aqaraDoor(env, { id: "matt.lock1", action: "lock" });
  assert.match(l.message, /låst/);
  assert.equal(calls.find((c) => c.intent === "config.scene.run").data.sceneId, "s1");
});

test("dør: uden RemoteUnlock siger Fnug ærligt, at den ikke kan låse op", async () => {
  const env = aqEnv(), calls = []; fm = lockMock(calls, { unlockTrait: false });
  await aqaraConnect(env, "a@b.dk", "1");
  assert.equal((await aqaraLocks(env)).items[0].canUnlock, false);
  await assert.rejects(aqaraDoor(env, { id: "matt.lock1", action: "unlock" }), /ikke Fnug lov/);
  assert.ok(!calls.some((c) => c.intent === "spec.write.trait"));
});

test("dør: AI og rutiner kan ikke åbne døren via en scene", async () => {
  const env = aqEnv(), calls = []; fm = lockMock(calls);
  await aqaraConnect(env, "a@b.dk", "1");
  await assert.rejects(aqaraControl(env, { action: "scene", scene: "Lås døren op" }), /kun låses op med knappen/);
  await assert.rejects(aqaraRunScene(env, "s2"), /kun låses op med knappen/);
  assert.ok(!calls.some((c) => c.intent === "config.scene.run"));
  await aqaraRunScene(env, "s3"); // almindelige scener virker stadig
  assert.equal(calls.filter((c) => c.intent === "config.scene.run").length, 1);
});

test("dør: AI'en har kun 'lås' (med Ja) – intet værktøj til at låse op", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(src, /WRITE_TOOLS = new Set\(\[[^\]]*"lock_door"/);
  assert.ok(!/name: "\w*unlock\w*"/i.test(src), "ingen AI-værktøjer med unlock i navnet");
  assert.ok(!/aqaraDoor\(env, \{[^}]*action: "unlock"/.test(src.replace(/async function doorDo[\s\S]*?\n}\n/, "")), "oplåsning findes kun i doorDo");
});

test("dør: /door/unlock kræver frisk engangskode + bekræftelse, giver besked og stopper efter 4 i timen", async () => {
  const env = aqEnv(), calls = []; fm = lockMock(calls);
  await aqaraConnect(env, "a@b.dk", "1");
  const call = (path, body) => worker.fetch(req(path, { body }), env);
  let r = await call("/door/unlock", { id: "matt.lock1", challenge: "gæt", sure: true });
  assert.equal(r.status, 400);
  const ch = await (await call("/door/challenge", {})).json();
  r = await call("/door/unlock", { id: "matt.lock1", challenge: ch.challenge });
  assert.equal(r.status, 400, "uden sure:true");
  const ch2 = await (await call("/door/challenge", {})).json();
  r = await call("/door/unlock", { id: "matt.lock1", challenge: ch2.challenge, sure: true });
  assert.equal(r.status, 200); assert.match((await r.json()).message, /låst op/);
  r = await call("/door/unlock", { id: "matt.lock1", challenge: ch2.challenge, sure: true });
  assert.equal(r.status, 400, "samme kode kan ikke bruges to gange");
  for (let i = 0; i < 3; i++) { const c = await (await call("/door/challenge", {})).json(); assert.equal((await call("/door/unlock", { id: "matt.lock1", challenge: c.challenge, sure: true })).status, 200); }
  const c5 = await (await call("/door/challenge", {})).json();
  assert.equal((await call("/door/unlock", { id: "matt.lock1", challenge: c5.challenge, sure: true })).status, 429);
  assert.equal(calls.filter((c) => c.intent === "spec.write.trait").length, 4);
});
