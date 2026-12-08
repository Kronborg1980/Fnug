import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { addFeedback, detectMiss, logMiss, weeklyIdeas, getIdeas } from "../learning.mjs";
import { memList, styleForPrompt, memForPrompt } from "../memory.mjs";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

test("👎 med kommentar bliver en stil-regel; 👍 gemmes bare", async () => {
  const env = makeEnv();
  await addFeedback(env, { good: true, question: "hej", answer: "hej!" });
  const r = await addFeedback(env, { good: false, note: "Svar kortere og uden emojis", question: "nyheder?", answer: "lang tekst" });
  assert.equal(r.rule.cat, "stil");
  const mem = await memList(env);
  assert.match(styleForPrompt(mem), /Svar kortere/);
  assert.doesNotMatch(memForPrompt(mem), /Svar kortere/, "stil-regler står ikke blandt fakta");
  assert.equal(JSON.parse(await env.FNUG.get("learn:feedback")).length, 2);
});

test("'kunne ikke'-øjeblikke opdages", () => {
  assert.equal(detectMiss("Det kan jeg ikke endnu. Skal jeg få det bygget?"), "kunne ikke");
  assert.match(detectMiss("Her er vejret", ["get_tides: timeout"]), /^fejl/);
  assert.equal(detectMiss("Alarmen er sat ⏰"), null);
});

test("søndagens idéer: kun søndag, kun når der er noget at lære af, én gang", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  fm = mockFetch([{ match: /generativelanguage/, reply: () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ideas: [{ title: "Færgetider", why: "Du spurgte om Smyril", spec: "Vis afgange" }] }) }] } }] }) }]);
  assert.equal((await weeklyIdeas(env, { day: "2026-12-13", hm: "18:30", weekday: 0 })).length, 0, "intet at lære af");
  await logMiss(env, "hvornår sejler Smyril?", "kunne ikke");
  assert.equal((await weeklyIdeas(env, { day: "2026-12-14", hm: "18:30", weekday: 1 })).length, 0, "mandag");
  const p = await weeklyIdeas(env, { day: "2026-12-20", hm: "18:30", weekday: 0 });
  assert.match(p[0].title, /1 idé/);
  assert.equal((await getIdeas(env))[0].title, "Færgetider");
  assert.equal((await weeklyIdeas(env, { day: "2026-12-20", hm: "19:00", weekday: 0 })).length, 0, "ikke to gange");
});

test("chat logger når Fnug ikke kunne hjælpe", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  fm = mockFetch([{ match: /generativelanguage/, reply: () => ({ candidates: [{ content: { role: "model", parts: [{ text: "Det kan jeg ikke endnu. Skal jeg få det bygget?" }] } }] }) }]);
  await worker.fetch(req("/chat", { body: { messages: [{ role: "user", parts: [{ text: "hvornår sejler Norröna?" }] }] } }), env);
  const misses = JSON.parse(await env.FNUG.get("learn:misses"));
  assert.equal(misses[0].q, "hvornår sejler Norröna?");
});

test("'Byg det' på en idé opretter opgaven og fjerner idéen", async () => {
  const env = makeEnv({ GITHUB_ISSUES_TOKEN: "t" });
  await env.FNUG.put("learn:ideas", JSON.stringify([{ id: "i1", title: "Færgetider", why: "fordi", spec: "Vis afgange" }]));
  let body;
  fm = mockFetch([{ match: /api\.github\.com.*\/issues$/, reply: (u, o) => { body = JSON.parse(o.body); return { number: 7 }; } }]);
  const r = await (await worker.fetch(req("/ideas/build", { body: { id: "i1" } }), env)).json();
  assert.equal(r.ok, true);
  assert.deepEqual(body.labels, ["fnug-byg"]);
  assert.equal((await getIdeas(env)).length, 0);
});
