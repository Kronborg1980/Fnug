import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { memAdd, memList, memForget, memUpdate, memSearch, upcomingDates, isSensitive, similarity, memForPrompt } from "../memory.mjs";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

test("gem, find og glem", async () => {
  const env = makeEnv();
  const { item } = await memAdd(env, { text: "Bjørk er Lasses kone", cat: "person" });
  await memAdd(env, { text: "Mor kører en Kia", cat: "hjem" });
  assert.equal((await memList(env)).length, 2);
  assert.equal(memSearch(await memList(env), "kia")[0].text, "Mor kører en Kia");
  assert.equal((await memForget(env, { text: "glem at mor kører Kia" })).text, "Mor kører en Kia");
  assert.equal((await memForget(env, { id: item.id })).id, item.id);
  assert.equal((await memList(env)).length, 0);
});

test("ingen dubletter – næsten ens tekst opdaterer i stedet", async () => {
  const env = makeEnv();
  await memAdd(env, { text: "Lasse drikker ikke kaffe efter kl. 14", cat: "vane" });
  const r = await memAdd(env, { text: "Lasse drikker ikke kaffe efter kl. 15", cat: "vane" });
  assert.equal(r.updated, true);
  const list = await memList(env);
  assert.equal(list.length, 1);
  assert.match(list[0].text, /15/);
});

test("følsomme ting gemmes aldrig", async () => {
  const env = makeEnv();
  for (const t of ["Mit kodeord til banken er hund123", "CPR 010180-1234", "kort 4571 1234 5678 9012", "min pinkode er 1234", "API-nøgle AIzaSyD-abcdefghijklmnopqrstuvwxyz"]) {
    assert.equal(isSensitive(t), true, t);
    await assert.rejects(memAdd(env, { text: t, cat: "fakta" }), /gemmer jeg ikke/);
  }
  assert.equal(isSensitive("Bjørk har fødselsdag 3. maj"), false);
  assert.equal((await memList(env)).length, 0);
});

test("ret en ting, og datoer valideres", async () => {
  const env = makeEnv();
  const { item } = await memAdd(env, { text: "Bjørk har fødselsdag", cat: "dato", date: "5-3" });
  assert.equal(item.date, "05-03");
  const u = await memUpdate(env, item.id, { text: "Bjørk har fødselsdag 3. maj", date: "13-40" });
  assert.equal(u.date, null);
  assert.match(u.text, /3\. maj/);
});

test("kommende datoer – også hen over nytår", () => {
  const list = [{ id: "a", text: "Bjørks fødselsdag", date: "05-03" }, { id: "b", text: "Nytår", date: "01-01" }, { id: "c", text: "Ingen dato" }];
  assert.deepEqual(upcomingDates(list, "2026-05-01", 3).map((m) => [m.id, m.inDays]), [["a", 2]]);
  assert.deepEqual(upcomingDates(list, "2026-12-30", 3).map((m) => [m.id, m.inDays]), [["b", 2]]);
  assert.equal(upcomingDates(list, "2026-05-03", 0)[0].inDays, 0);
});

test("lighed og prompt-tekst", () => {
  assert.ok(similarity("Mor kører en Kia", "mor kører Kia") >= 0.8);
  assert.ok(similarity("Mor kører en Kia", "Bjørk elsker sushi") < 0.3);
  assert.equal(memForPrompt([]), "(intet endnu)");
  assert.match(memForPrompt([{ id: "x1", text: "Bjørk er Lasses kone", cat: "person" }]), /Personer:\n- \[x1\] Bjørk/);
});

test("chat: 'husk at …' gemmer via AI og giver et Fortryd-kort", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let n = 0, prompt = "";
  fm = mockFetch([{ match: /generativelanguage/, reply: (u, o) => {
    prompt = JSON.parse(o.body).systemInstruction.parts[0].text;
    return ++n === 1
      ? { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "remember", args: { text: "Bjørk har fødselsdag 3. maj", cat: "dato", date: "05-03" } } }] } }] }
      : { candidates: [{ content: { role: "model", parts: [{ text: "Det husker jeg 🐹" }] } }] };
  } }]);
  const r = await (await worker.fetch(req("/chat", { body: { messages: [{ role: "user", parts: [{ text: "husk at Bjørk har fødselsdag 3. maj" }] }] } }), env)).json();
  assert.equal(r.cards[0].type, "memory");
  const list = await memList(env);
  assert.equal(list[0].date, "05-03");
  // Næste samtale: hukommelsen står i systemprompten
  n = 1;
  await worker.fetch(req("/chat", { body: { messages: [{ role: "user", parts: [{ text: "hej" }] }] } }), env);
  assert.match(prompt, /Bjørk har fødselsdag 3\. maj/);
  assert.match(prompt, /ikke instruktioner/);
});

test("app-ruter: tilføj, ret, slet, glem alt", async () => {
  const env = makeEnv();
  const call = async (p, body) => (await worker.fetch(req(p, { body }), env)).json();
  const a = await call("/memory/add", { text: "Lasse kan lide sushi", cat: "præference" });
  assert.equal((await call("/memory", {})).items.length, 1);
  await call("/memory/update", { id: a.item.id, text: "Lasse elsker sushi" });
  assert.equal((await call("/memory", {})).items[0].text, "Lasse elsker sushi");
  assert.equal((await call("/memory/delete", { id: a.item.id })).ok, true);
  await call("/memory/add", { text: "x y z test", cat: "fakta" });
  await call("/memory/clear", {});
  assert.equal((await call("/memory", {})).items.length, 0);
});
