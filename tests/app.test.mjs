// Tjekker at appens filer kan læses af en browser, og at app og worker passer sammen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("index.html: alle inline-scripts kan kompileres", () => {
  const html = read("index.html");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 1);
  for (const s of scripts) new vm.Script(s); // kaster ved syntaksfejl
});

test("sw.js kan kompileres og cacher fig.js", () => {
  const sw = read("sw.js");
  new vm.Script(sw);
  assert.match(sw, /fig\.js/);
});

test("fig.js: alle 20 MadBasen-øvelser kan tegnes", () => {
  const ctx = { window: {}, performance: { now: () => 0 }, requestAnimationFrame: () => 0, document: { querySelectorAll: () => [] } };
  vm.runInNewContext(read("fig.js"), ctx);
  const F = ctx.window.FnugFig;
  const ids = Object.keys(F.EX);
  assert.equal(ids.length, 20);
  for (const id of ids) {
    const svg = F.figSVG(id);
    assert.match(svg, /<svg[\s\S]*<\/svg>/);
    assert.ok(F.EX[id].steps.length >= 2, id + " mangler trin");
  }
});

test("worker og app er enige om øvelserne", () => {
  const ctx = { window: {}, performance: { now: () => 0 }, requestAnimationFrame: () => 0, document: { querySelectorAll: () => [] } };
  vm.runInNewContext(read("fig.js"), ctx);
  const appIds = Object.keys(ctx.window.FnugFig.EX).sort();
  const w = read("worker.js");
  const m = w.match(/name: "show_workout"[\s\S]*?enum: (\[[^\]]+\])/);
  assert.ok(m, "show_workout-værktøjet mangler");
  assert.deepEqual(JSON.parse(m[1]).sort(), appIds);
});

test("alle værktøjer AI'en kan kalde har en handler", () => {
  const w = read("worker.js");
  const names = [...w.matchAll(/^\s{4}name: "([a-z_]+)",$/gm)].map((m) => m[1]);
  assert.ok(names.length > 15, "fandt kun " + names.length + " værktøjer");
  const writes = (w.match(/WRITE_TOOLS = new Set\((\[[^\]]+\])/) || [])[1];
  const writeSet = new Set(JSON.parse(writes));
  for (const n of names) {
    assert.ok(writeSet.has(n) || w.includes(`case "${n}"`), `værktøjet ${n} har ingen handler`);
  }
});

test("ingen hemmeligheder i koden", () => {
  for (const f of ["worker.js", "extras.mjs", "core.mjs", "index.html", "wrangler.toml"]) {
    const s = read(f);
    assert.doesNotMatch(s, /AIza[0-9A-Za-z_-]{30,}/, f + ": Google API-nøgle?");
    assert.doesNotMatch(s, /sk-ant-[0-9A-Za-z_-]{20,}/, f + ": Anthropic-nøgle?");
    assert.doesNotMatch(s, /ghp_[0-9A-Za-z]{30,}/, f + ": GitHub-token?");
    assert.doesNotMatch(s, /GOCSPX-[0-9A-Za-z_-]{20,}/, f + ": Google client secret?");
  }
});
