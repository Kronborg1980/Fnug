import { test } from "node:test";
import assert from "node:assert/strict";
import { browseStart, browseRun, safeUrl, isRisky, saveLogin, loginList } from "../browser.mjs";
import { makeEnv } from "./helpers.mjs";

function fakeBrowser(log, snaps) {
  let n = 0;
  const page = {
    url: () => "https://shop.dk/kurv",
    setViewport: async () => {},
    goto: async (u) => log.push("goto " + u),
    click: async (s) => log.push("click " + s),
    type: async (s, t) => log.push("type " + s + " " + t),
    keyboard: { press: async (k) => log.push("press " + k) },
    evaluate: async (fn, ...a) => (typeof fn === "function" && fn.name === "snapshotScript" ? snaps[Math.min(n++, snaps.length - 1)] : { pw: true, user: true }),
    screenshot: async () => "SHOT",
    waitForNetworkIdle: async () => {},
    goBack: async () => {},
  };
  const browser = { sessionId: () => "S1", pages: async () => [page], newPage: async () => page, close: async () => log.push("close"), disconnect: async () => log.push("disconnect") };
  return { launch: async () => browser, connect: async () => browser };
}
const snap = (els) => ({ url: "https://shop.dk/", title: "Shop", text: "Varer", els });
const env = () => makeEnv({ BROWSER: {}, GEMINI_API_KEY: "x", TOKEN_KEY: "dGVzdGtleXRlc3RrZXl0ZXN0a2V5dGVzdGtleTEyMzQ=" });

test("browser: kun offentlige http(s)-adresser", () => {
  assert.equal(safeUrl("dr.dk"), "https://dr.dk/");
  assert.equal(safeUrl("http://localhost:8787"), null);
  assert.equal(safeUrl("http://192.168.1.10"), null);
  assert.equal(safeUrl("file:///etc/passwd"), null);
  assert.equal(safeUrl("javascript:alert(1)"), null);
});

test("browser: knapper som Køb/Betal/Book regnes som farlige, også hvis AI'en glemmer det", () => {
  const s = snap([{ i: 0, tag: "button", type: "submit", label: "Søg" }, { i: 1, tag: "button", label: "Gennemfør køb" }, { i: 2, tag: "a", label: "Læs mere" }]);
  assert.equal(isRisky({ action: "click", id: 1 }, s), true);
  assert.equal(isRisky({ action: "click", id: 0 }, s), true, "submit-knapper kræver ja");
  assert.equal(isRisky({ action: "click", id: 2 }, s), false);
  assert.equal(isRisky({ action: "type", id: 2, risky: true }, s), true);
});

test("browser: stopper før køb, fortsætter først efter Ja", async () => {
  const e = env(); const log = [];
  const snaps = [snap([{ i: 0, tag: "input", label: "Søg" }]), snap([{ i: 1, tag: "button", label: "Køb nu" }]), snap([{ i: 1, tag: "button", label: "Køb nu" }]), snap([])];
  const plan = [{ action: "type", id: 0, text: "kaffe", say: "Søger" }, { action: "click", id: 1, say: "Køber kaffen" }, { action: "done", answer: "Kaffen er købt" }];
  let k = 0; const deps = { puppeteer: fakeBrowser(log, snaps), decide: async () => plan[k++] };
  const c1 = await browseStart(e, { task: "køb kaffe", url: "shop.dk" }, deps);
  assert.equal(c1.status, "confirm");
  assert.match(c1.confirmText, /Trykke på "Køb nu"/);
  assert.ok(!log.some((l) => l.includes('[data-fnug="1"]')), "må ikke have klikket Køb endnu");
  assert.equal(c1.shot, "SHOT");
  const c2 = await browseRun(e, c1.sid, { approve: true }, deps);
  assert.ok(log.includes('click [data-fnug="1"]'), "klikker efter Ja");
  assert.equal(c2.status, "done");
  assert.equal(c2.answer, "Kaffen er købt");
  assert.ok(log.includes("close"));
});

test("browser: Nej stopper uden at klikke", async () => {
  const e = env(); const log = [];
  const deps = { puppeteer: fakeBrowser(log, [snap([{ i: 3, tag: "button", label: "Betal" }])]), decide: async () => ({ action: "click", id: 3 }) };
  const c1 = await browseStart(e, { task: "betal" }, deps);
  const c2 = await browseRun(e, c1.sid, { approve: false }, deps);
  assert.equal(c2.status, "done");
  assert.ok(!log.some((l) => l.includes('[data-fnug="3"]')));
});

test("browser: gemt login krypteres og sendes aldrig til AI'en", async () => {
  const e = env();
  await saveLogin(e, "https://www.shop.dk/login", "lasse", "Hemmelig123");
  assert.deepEqual(await loginList(e), ["shop.dk"]);
  const raw = await e.FNUG.get("login:shop.dk");
  assert.ok(!raw.includes("Hemmelig123"), "adgangskode må ikke ligge i klartekst");
  const log = []; const prompts = [];
  const plan = [{ action: "login" }, { action: "done", answer: "Logget ind" }];
  let k = 0;
  const deps = { puppeteer: fakeBrowser(log, [snap([{ i: 0, tag: "input", type: "password", label: "(adgangskode)" }])]), decide: async (env2, state) => { prompts.push(JSON.stringify(state)); return plan[k++]; } };
  const c = await browseStart(e, { task: "log ind på shop.dk" }, deps);
  assert.equal(c.status, "done");
  assert.ok(log.some((l) => l.includes("Hemmelig123")), "skrives i feltet");
  assert.ok(!prompts.join("").includes("Hemmelig123"), "aldrig til AI'en");
});

test("browser: felter Lasse selv udfylder (fx kortnummer) gemmes ikke og sendes ikke til AI'en", async () => {
  const e = env(); const log = []; const prompts = [];
  const plan = [{ action: "ask", fields: [5], question: "Skriv kortnummer" }, { action: "done", answer: "ok" }];
  let k = 0;
  const deps = { puppeteer: fakeBrowser(log, [snap([{ i: 5, tag: "input", label: "Kortnummer", payment: true }])]), decide: async (env2, state) => { prompts.push(JSON.stringify(state)); return plan[k++]; } };
  const c1 = await browseStart(e, { task: "betal" }, deps);
  assert.equal(c1.status, "ask");
  assert.equal(c1.fields[0].secret, true);
  await browseRun(e, c1.sid, { fields: { 5: "4111111111111111" } }, deps);
  assert.ok(log.some((l) => l.includes("4111111111111111")));
  assert.ok(!prompts.join("").includes("4111111111111111"), "kortnummer må ikke nå AI'en");
  assert.ok(!(await e.FNUG.get("browse:" + c1.sid)).includes("4111111111111111"), "og må ikke gemmes");
});
