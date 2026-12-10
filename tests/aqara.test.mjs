import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { md5, aqaraSign, matchByName, aqaraOverview, aqaraControl, aqaraConnect } from "../aqara.mjs";
import { makeEnv, mockFetch } from "./helpers.mjs";

test("aqara: md5 er korrekt (også æøå)", () => {
  for (const s of ["", "abc", "Fnug æøå 🐹", "x".repeat(200)]) assert.equal(md5(s), createHash("md5").update(s).digest("hex"));
});

test("aqara: signatur matcher Aqaras eget eksempel", () => {
  const sign = aqaraSign({ accessToken: "532cad73c5493193d63d367016b98b27", appId: "4e693d54d75db580a56d1263", keyId: "78784564654feda454557", nonce: "C6wuzd0Qguxzelhb", time: "1618914078668", appKey: "gU7Qtxi4dWnYAdmudyxni52bWZ58b8uN" });
  assert.equal(sign, "bfd8dd0e7c108353e6740d81e05982d8");
});

test("aqara: find enhed på navn/rum", () => {
  const d = [{ name: "Stue sensor", room: "Stue" }, { name: "Kaffemaskine", room: "Køkken" }];
  assert.equal(matchByName(d, "kaffemaskine")[0].name, "Kaffemaskine");
  assert.equal(matchByName(d, "stuen")[0].name, "Stue sensor");
  assert.equal(matchByName(d, "").length, 0);
});

function aqEnv() {
  return makeEnv({ AQARA_APP_ID: "app", AQARA_KEY_ID: "K.1", AQARA_APP_KEY: "secret", TOKEN_KEY: "dGVzdGtleXRlc3RrZXl0ZXN0a2V5dGVzdGtleTEyMzQ=" });
}
function aqaraMock(calls) {
  return mockFetch([{ match: /aqara\.com/, reply: (u, o) => {
    const { intent, data } = JSON.parse(o.body);
    calls.push({ intent, data, headers: o.headers });
    const R = {
      "config.auth.getToken": { accessToken: "AT", refreshToken: "RT", expiresIn: "315360000" },
      "query.device.info": { data: [{ did: "d1", deviceName: "Stue sensor", model: "lumi.weather", positionId: "p1", state: 1 }, { did: "d2", deviceName: "Kaffemaskine", model: "lumi.plug", positionId: "p2", state: 1 }] },
      "query.position.info": { data: [{ positionId: "p1", positionName: "Stue" }, { positionId: "p2", positionName: "Køkken" }] },
      "query.resource.info": data.model === "lumi.plug" ? [{ resourceId: "4.1.85", name: "plug_status", access: 7 }] : [{ resourceId: "0.1.85", name: "temperature_value" }, { resourceId: "0.2.85", name: "humidity_value" }],
      "query.resource.value": [{ subjectId: "d1", resourceId: "0.1.85", value: "2150" }, { subjectId: "d1", resourceId: "0.2.85", value: "4500" }, { subjectId: "d2", resourceId: "4.1.85", value: "0" }],
      "write.resource.device": {},
    };
    return new Response(JSON.stringify({ code: 0, result: R[intent] ?? {} }));
  } }]);
}

test("aqara: forbind gemmer token krypteret, og oversigten viser pæne værdier", async () => {
  const env = aqEnv(); const calls = []; const fm = aqaraMock(calls);
  try {
    await aqaraConnect(env, "a@b.dk", "123456");
    const raw = await env.FNUG.get("aqara:token");
    assert.ok(raw && !raw.includes("AT"), "token må ikke ligge i klartekst");
    const o = await aqaraOverview(env);
    const stue = o.devices.find((d) => d.name === "Stue sensor");
    assert.equal(stue.room, "Stue");
    assert.equal(stue.values.temperatur, "21.5 °C");
    assert.equal(stue.values.fugt, "45 %");
    assert.equal(o.devices.find((d) => d.name === "Kaffemaskine").values["plug_status"], "slukket");
    const h = calls.find((c) => c.intent === "query.device.info").headers;
    assert.equal(h.Accesstoken, "AT"); assert.ok(/^[0-9a-f]{32}$/.test(h.Sign));
  } finally { fm.restore?.(); }
});

test("aqara: tænd stik skriver til den rigtige ressource", async () => {
  const env = aqEnv(); const calls = []; const fm = aqaraMock(calls);
  try {
    await aqaraConnect(env, "a@b.dk", "1");
    const msg = await aqaraControl(env, { action: "on", device: "kaffemaskinen" });
    assert.match(msg, /Kaffemaskine.*tændt/);
    const w = calls.find((c) => c.intent === "write.resource.device");
    assert.deepEqual(w.data, [{ subjectId: "d2", resources: [{ resourceId: "4.1.85", value: "1" }] }]);
  } finally { fm.restore?.(); }
});

test("aqara: styring kræver godkendelse (står i WRITE_TOOLS)", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(src, /WRITE_TOOLS = new Set\(\[[^\]]*"aqara_control"/);
});

test("aqara: nyere lys (T2/Matter) styres via traits (spec.write.trait)", async () => {
  const env = aqEnv(); const calls = [];
  const fm = mockFetch([{ match: /aqara\.com/, reply: (u, o) => {
    const { intent, data } = JSON.parse(o.body); calls.push({ intent, data });
    const R = {
      "config.auth.getToken": { accessToken: "AT", refreshToken: "RT", expiresIn: "315360000" },
      "query.device.info": { data: [{ did: "lumi.b1", deviceName: "Living room light", model: "lumi.light.agl003", positionId: "p", state: 1 }, { did: "matt.d1", deviceName: "Driveway 1", model: "aqara.matter.4447_6149", positionId: "p", state: 1 }] },
      "query.position.info": { data: [] },
      "query.resource.info": [],
      "spec.query.qlinkmodel.config": { data: { "lumi.light.agl003": { endpoints: [{ endpointId: 1, functions: [{ functionCode: "Light", traits: [{ traitCode: "OnOff", parameter: { writable: true } }, { traitCode: "Level" }] }] }] } } },
      "spec.query.specdevice.config": { data: [{ deviceId: "matt.d1", endpoints: [{ endpointId: 1, functions: [{ functionCode: "OnOff", traits: [{ traitCode: "OnOff", parameter: { writable: true } }] }] }] }] },
      "spec.query.trait": { data: [{ deviceId: "lumi.b1", endpointId: 1, functionCode: "Light", traitCode: "OnOff", value: true }, { deviceId: "matt.d1", endpointId: 1, functionCode: "OnOff", traitCode: "OnOff", value: false }] },
      "spec.write.trait": { data: [{ code: 0 }] },
    };
    return new Response(JSON.stringify({ code: 0, result: R[intent] ?? {} }));
  } }]);
  try {
    await aqaraConnect(env, "a@b.dk", "1");
    const { aqaraSwitches, aqaraSet } = await import("../aqara.mjs");
    const r = await aqaraSwitches(env);
    assert.deepEqual(r.items.map((d) => [d.name, d.on, d.res]), [["Living room light", true, "spec:1:Light"], ["Driveway 1", false, "spec:1:OnOff"]]);
    await aqaraSet(env, { id: "matt.d1", res: "spec:1:OnOff", on: true });
    const w = calls.find((c) => c.intent === "spec.write.trait");
    assert.deepEqual(w.data.traits[0], { deviceId: "matt.d1", endpointId: 1, functionCode: "OnOff", traitCode: "OnOff", value: true });
  } finally { fm.restore?.(); }
});
