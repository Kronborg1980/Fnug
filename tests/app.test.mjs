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

test("lys.js: kan læses, ligger i offline-skallen, og alle dens kald findes i både worker og demo", () => {
  const lys = read("lys.js"), sw = read("sw.js"), html = read("index.html"), w = read("worker.js"), r = read("routines.mjs");
  new vm.Script(lys);
  for (const f of ["lys.js", "saira.woff2"]) assert.ok(sw.includes(`"./${f}"`), f + " mangler i sw.js");
  assert.match(html, /<script src="lys\.js"><\/script>/);
  const demo = html.slice(html.indexOf("const demo = (() => {"));
  const paths = new Set([...lys.matchAll(/call\("(\/[^"]+)"/g)].map((m) => m[1]));
  assert.ok(paths.size >= 6);
  for (const p of paths) { assert.ok(w.includes(`case "${p}"`), "workeren mangler " + p); assert.ok(demo.includes(`"${p}"`), "demoen mangler " + p); }
  // hændelserne, man kan klikke sammen, skal findes i rutine-motoren
  const when = lys.match(/const WHEN = (\[[\s\S]*?\]);\n/)[1];
  for (const [k, , ev] of vm.runInNewContext(when)) if (k !== "time") assert.ok(new RegExp(`\\b${ev || k}: \\{`).test(r), "ukendt hændelse " + (ev || k));
});
test("sider.js: menu, sider og kald hænger sammen", () => {
  const js = read("sider.js"), sw = read("sw.js"), html = read("index.html"), w = read("worker.js");
  new vm.Script(js); assert.ok(sw.includes('"./sider.js"')); assert.match(html, /<script src="sider\.js"><\/script>/);
  const tabs = [...html.slice(html.indexOf("<nav")).matchAll(/<button data-tab="(\w+)"/g)].slice(0, 5).map((m) => m[1]);
  assert.deepEqual(tabs, ["vToday", "vHusk", "vChat", "vHuset", "vMere"]);
  for (const t of tabs) assert.ok(html.includes(`id="${t}"`), "siden mangler: " + t);
  const demo = html.slice(html.indexOf("const demo = (() => {"));
  for (const p of new Set([...js.matchAll(/call\("(\/[^"]+)"/g)].map((m) => m[1]))) { assert.ok(w.includes(`case "${p}"`), "workeren mangler " + p); }
  for (const p of ["/home", "/home/do"]) assert.ok(demo.includes(`"${p}"`), "demoen mangler " + p);
  // alle ikoner, der bruges, findes
  const names = new Set(Object.keys(vm.runInNewContext("(" + js.slice(js.indexOf("const ICO = ") + 12, js.indexOf("};\nconst ico")) + "})")));
  for (const m of js.matchAll(/ico\("(\w+)"\)/g)) assert.ok(names.has(m[1]), "ikonet mangler: " + m[1]);
});
test("lys.js: klassenavne rammer ikke resten af appens udseende", () => {
  const css = (s) => new Set([...s.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1])), lys = read("lys.js"), html = read("index.html");
  const mine = css(lys.slice(lys.indexOf("const CSS = `"), lys.indexOf("`;\n"))), app = css([...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join(""));
  // en klasse, begge steder kender, må kun bruges sammen med en af lys-sidens egne (.rm.on – aldrig .on alene)
  const text = lys.slice(lys.indexOf("const CSS = `") + 13, lys.indexOf("`;\n")).replace(/\/\*[\s\S]*?\*\//g, "");
  const bad = [...text.matchAll(/(?:^|[}\n])([^{}@]+)\{/g)].flatMap((m) => m[1].split(",")).map((x) => x.trim()).filter((x) => { const c = [...x.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]); return c.length && !x.startsWith(".ly") && c.every((k) => app.has(k)); });
  assert.deepEqual(bad, []); assert.ok(mine.size > 50);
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

test("Fnugs tøj: nat, regn, sne, kulde og sol", () => {
  const html = read("index.html");
  const src = html.match(/function outfitFor\(wx, hour = new Date\(\)\.getHours\(\)\) \{[\s\S]*?\n\}/)[0];
  const outfitFor = new Function(src + "; return outfitFor;")();
  assert.equal(outfitFor({ code: 0, temp: 20, is_day: 1 }, 22).o, "night");
  assert.equal(outfitFor({ code: 61, temp: 8, is_day: 1 }, 10).o, "rain");
  assert.equal(outfitFor({ code: 73, temp: -1, is_day: 1 }, 10).o, "winter");
  assert.equal(outfitFor({ code: 3, temp: 2, is_day: 1 }, 10).o, "winter");
  assert.equal(outfitFor({ code: 3, temp: 6, feels: 2, is_day: 1 }, 10).o, "winter", "følt temperatur tæller");
  assert.equal(outfitFor({ code: 0, temp: 16, is_day: 1 }, 14).o, "sun");
  assert.equal(outfitFor({ code: 2, temp: 9, is_day: 1 }, 14).o, "");
  // widgetten skal have billeder til hvert tøj
  for (const o of ["rain", "winter", "sun", "night"]) {
    for (const m of ["normal", "happy", "alert"]) assert.ok(require_exists(`app/android/app/src/main/res/drawable/fnug_${m}_${o}_0.webp`), `${m}_${o}`);
  }
});
import { existsSync } from "node:fs";
function require_exists(p) { return existsSync(new URL("../" + p, import.meta.url)); }

test("app og worker har samme tøj-regel", async () => {
  const { outfitFor: srv } = await import("../outfit.mjs");
  const html = read("index.html");
  const app = new Function(html.match(/function outfitFor\(wx, hour = new Date\(\)\.getHours\(\)\) \{[\s\S]*?\n\}/)[0] + "; return outfitFor;")();
  const cases = [[0, 16, 16, 1, 14], [61, 8, 5, 1, 10], [73, -1, -4, 1, 9], [3, 5, 2, 1, 12], [3, 5, 4, 1, 12], [2, 9, 7, 1, 15], [0, 14, 13, 0, 22]];
  for (const [code, temp, feels, is_day, h] of cases) assert.equal(app({ code, temp, feels, is_day }, h).o, srv({ code, temp, feels, is_day }, h).o, JSON.stringify([code, temp, feels, h]));
});

test("update_event kan invitere deltagere og viser dem på kortet", async () => {
  const { mergeAttendees } = await import("../worker.js");
  assert.deepEqual(mergeAttendees(["a@x.dk"], ["A@x.dk", "bo@eksempel.dk", "ugyldig"]), ["a@x.dk", "bo@eksempel.dk"]);
  const w = read("worker.js");
  assert.match(w, /name: "update_event"[\s\S]*?attendees:[\s\S]*?required: \["account", "id", "current_title"\]/);
  assert.match(w, /Inviter: /);
});

test("demo: Rutiner, Regnings-vagt og Systemstatus får de felter, siderne bruger", async () => {
  const html = read("index.html");
  const code = html.slice(html.indexOf("const demoDevices = ["), html.indexOf("/* ================= Android-widget"));
  const ctx = { localStr: (d) => d.toISOString().slice(0, 16), setTimeout: (f) => f(), Date, Promise };
  vm.runInNewContext(code + "\nglobalThis.demoCall = demoCall;", ctx);
  const rt = await ctx.demoCall("/routines", {});
  assert.ok(rt.list.length && rt.hook.base && rt.events);
  for (const r of rt.list) assert.ok(r.when.type !== "event" || rt.events[r.when.event], r.id + " har ukendt hændelse");
  assert.equal((await ctx.demoCall("/routines/save", { list: rt.list.slice(0, 1) })).list.length, 1);
  assert.ok((await ctx.demoCall("/routines/run", { id: "godnat" })).message);
  const b = (await ctx.demoCall("/bills", {})).report;
  for (const k of ["perMonth", "thisMonth", "lastMonth", "count"]) assert.equal(typeof b[k], "number", k);
  for (const k of ["subs", "rises", "renewals"]) assert.ok(Array.isArray(b[k]), k);
  const d = await ctx.demoCall("/diag", {});
  for (const k of ["checks", "areas", "errors", "audit"]) assert.ok(Array.isArray(d[k]), k);
  assert.ok(d.cron && d.config);
});
