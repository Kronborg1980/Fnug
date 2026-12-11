import { test } from "node:test";
import assert from "node:assert/strict";
import { ecoList, ecoStatus, ecoControl, stateText } from "../ecovacs.mjs";

const env = { ECOVACS_AK: "test-ak" };
function fake(routes) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, body: init.body ? JSON.parse(init.body) : null });
    for (const [k, v] of Object.entries(routes)) if (url.includes(k)) {
      const out = typeof v === "function" ? v(init.body ? JSON.parse(init.body) : null) : v;
      if (out === 404) return { ok: false, status: 404 };
      return { ok: true, json: async () => out };
    }
    return { ok: false, status: 404 };
  };
  f.calls = calls; return f;
}

test("ecovacs: liste og nøgle sendes som ak – aldrig kodeord", async () => {
  const f = fake({ "/robot/skill/deviceList": { code: 0, data: [{ nick: "Støvle", deviceName: "DEEBOT T30" }] } });
  const list = await ecoList(env, f);
  assert.equal(list[0].name, "Støvle");
  assert.match(f.calls[0].url, /ak=test-ak/);
});

test("ecovacs: start bruger Clean/s, hjem prøver go-start og så go", async () => {
  const f = fake({
    "/robot/skill/deviceList": { code: 0, data: [{ nick: "Støvle" }] },
    "/robot/skill/ctl": (b) => (b.ctl.data.act === "go-start" ? { code: 1, msg: "bad act" } : { code: 0, data: {} }),
  });
  const r = await ecoControl(env, { action: "start" }, f);
  assert.equal(r.robot, "Støvle");
  const ctl = f.calls.find((c) => c.url.includes("/ctl")).body;
  assert.deepEqual(ctl.ctl, { cmd: "Clean", data: { act: "s" } });
  const h = await ecoControl(env, { action: "home", robot: "Støvle" }, f);
  assert.equal(h.did, "kører hjem til laderen");
  assert.equal(f.calls.at(-1).body.ctl.data.act, "go");
});

test("ecovacs: falder tilbage til det ældre /robot/ctl", async () => {
  const f = fake({ "/robot/skill/": 404, "/robot/deviceList": { code: 0, data: [{ nick: "A" }] }, "/robot/ctl": { code: 0, data: {} } });
  await ecoControl(env, { action: "stop" }, f);
  const last = f.calls.at(-1);
  assert.match(last.url, /\/robot\/ctl$/);
  assert.equal(last.body.cmd, "Clean");
  assert.equal(last.body.act, "h");
});

test("ecovacs: tilstand og forkert nøgle", async () => {
  assert.equal(stateText({ ctl: { data: { state: "clean" } } }), "gør rent");
  assert.equal(stateText({ charge: { type: "SlotCharging" } }), "lader");
  const f = fake({ "/robot/skill/deviceList": { code: 3000, msg: "ak invalid" } });
  await assert.rejects(ecoStatus(env, "", f), /nøglen virker ikke/);
  await assert.rejects(ecoList({}, f), /ECOVACS_AK mangler/);
});
