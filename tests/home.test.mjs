import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm; afterEach(() => { fm && fm.restore(); fm = null; });
const post = async (env, path, body, o = {}) => { const r = await worker.fetch(req(path, { body, ...o }), env, {}); return { status: r.status, j: await r.json() }; };

test("huset: uden forbindelser er alt tomt, og intet går ned", async () => {
  fm = mockFetch([]); const { status, j } = await post(makeEnv(), "/home", {});
  assert.equal(status, 200); assert.deepEqual([j.heat.set, j.vac.set, j.mow.set, j.cam.count], [false, false, false, 0]);
});
test("huset: en ting, der fejler, vælter ikke resten", async () => {
  fm = mockFetch([]); const { status, j } = await post(makeEnv({ ECOVACS_AK: "x" }), "/home", {});
  assert.equal(status, 200); assert.equal(j.vac.set, true); assert.deepEqual(j.vac.list, []); assert.equal(typeof j.vac.error, "string"); assert.equal(j.heat.set, false);
});
test("huset: kun kendte handlinger, og kun med app-kode", async () => {
  fm = mockFetch([]); const env = makeEnv({ ECOVACS_AK: "x" });
  assert.equal((await post(env, "/home/do", { what: "vac", action: "start" }, { token: "forkert" })).status, 401);
  for (const b of [{ what: "vac", action: "delete" }, { what: "dør", action: "start" }, { what: "heat", action: "mode", value: "køl" }, {}]) { const r = await post(env, "/home/do", b); assert.notEqual(r.status, 200); assert.match(r.j.error, /kan jeg ikke/); }
  assert.equal(fm.calls.length, 0, "intet sendt til en enhed");
});
