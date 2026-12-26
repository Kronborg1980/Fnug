import { test } from "node:test";
import assert from "node:assert/strict";
import { passAdd, passList, passDel, passSummary, MAX_PASSES, MAX_PASS_B64 } from "../passes.mjs";
import { makeEnv } from "./helpers.mjs";
import { SEALED_PREFIXES } from "../core.mjs";

test("gemmer og lister et boardingkort", async () => {
  const env = makeEnv();
  const p = await passAdd(env, { image: "data:image/png;base64,QUJD", label: "SAS <b>CPH</b>", date: "2026-12-30" });
  assert.equal(p.label, "SAS  b CPH /b"); assert.equal(p.date, "2026-12-30");
  assert.equal((await passList(env)).length, 1);
  assert.equal(passSummary(await passList(env))[0].image, undefined);
});
test("afviser ugyldige billeder og for mange kort", async () => {
  const env = makeEnv();
  await assert.rejects(passAdd(env, { image: "A".repeat(MAX_PASS_B64 + 1) }), /for stort/);
  await assert.rejects(passAdd(env, { image: "<script>" }), /ugyldigt/);
  await assert.rejects(passAdd(env, { image: "QUJD", mime: "text/html" }), /Kun billeder/);
  for (let i = 0; i < MAX_PASSES; i++) await passAdd(env, { image: "QUJD" });
  await assert.rejects(passAdd(env, { image: "QUJD" }), /slet et gammelt/);
});
test("sletter på navn, id eller alle", async () => {
  const env = makeEnv();
  const a = await passAdd(env, { image: "QUJD", label: "Færøerne" });
  await passAdd(env, { image: "QUJD", label: "London" });
  assert.equal((await passDel(env, "london")).removed, 1);
  assert.equal((await passDel(env, a.id)).removed, 1);
  assert.equal((await passDel(env, "")).removed, 0);
});
test("boardingkort krypteres i KV", () => assert.ok(SEALED_PREFIXES.includes("passes")));
