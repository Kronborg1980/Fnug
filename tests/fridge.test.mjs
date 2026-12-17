import { test } from "node:test";
import assert from "node:assert/strict";
import { fridgeIdeas, cleanFridge, MAX_IMAGE_B64 } from "../fridge.mjs";

test("rydder AI-svaret op", () => {
  const r = cleanFridge({ seen: ["mælk", "", 3], dishes: [{ name: "Pasta", minutes: "20", missing: ["bacon"] }, {}, {}, { name: "for mange" }] });
  assert.equal(r.dishes.length, 3); assert.equal(r.dishes[0].minutes, 20); assert.deepEqual(r.dishes[0].missing, ["bacon"]); assert.deepEqual(r.seen, ["mælk", "3"]);
});
test("afviser for store/ugyldige billeder og andre filtyper", async () => {
  const env = { GEMINI_API_KEY: "k" };
  await assert.rejects(fridgeIdeas(env, { image: "A".repeat(MAX_IMAGE_B64 + 1) }), /for stort/);
  await assert.rejects(fridgeIdeas(env, { image: "<script>" }), /ugyldigt/);
  await assert.rejects(fridgeIdeas(env, { image: "QUJD", mime: "text/html" }), /Kun billeder/);
});
test("sender billedet til Gemini og giver 3 retter tilbage", async () => {
  let sent;
  const fake = async (url, opt) => { sent = JSON.parse(opt.body); return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ seen: ["æg"], dishes: [{ name: "Omelet", emoji: "🍳", minutes: 10, why: "Hurtigt", uses: ["æg"], missing: [] }] }) }] } }] }) }; };
  const r = await fridgeIdeas({ GEMINI_API_KEY: "k" }, { image: "data:image/jpeg;base64,QUJD" }, fake);
  assert.equal(r.dishes[0].name, "Omelet");
  assert.equal(sent.contents[0].parts[0].inlineData.data, "QUJD");
});
