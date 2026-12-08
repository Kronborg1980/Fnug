import { test } from "node:test";
import assert from "node:assert/strict";
import { checkChange } from "../scripts/safe-change.mjs";

test("læse-funktion (som tidevand) er sikker", () => {
  const r = checkChange(["extras.mjs", "worker.js", "tests/tide.test.mjs", "docs/ARKITEKTUR.md"], [
    "+export async function tideTimes(env, { place } = {}) {",
    "+    const r = await fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}`);",
    '+    case "get_tides":',
    "+      return tideTimes(env, input);",
    "-  carStatus, carCommand, inboxGet, hasListeners,",
    "+  carStatus, carCommand, inboxGet, hasListeners, tideTimes,",
  ]);
  assert.equal(r.safe, true, r.reasons.join(", "));
});

test("ændringer af sikkerhed, godkendelser eller afsendelse kræver Lasse", () => {
  const cases = [
    ['+const WRITE_TOOLS = new Set(["send_email"]);'],
    ['-  const auth = await checkAuth(req, env);'],
    ['+  await fetch(url, { method: "POST", body })'],
    ['+    await pushSend(env, msgs);'],
    ['+  return carCommand(env, input);'],
    ['+  const k = env.GITHUB_TOKEN;'],
    ['+  eval(code)'],
  ];
  for (const diff of cases) assert.equal(checkChange(["worker.js"], diff).safe, false, diff[0]);
});

test("filer uden for de sikre kræver Lasse", () => {
  for (const f of ["core.mjs", ".github/workflows/x.yml", "wrangler.toml", "app/android/x.java", "package.json", "CLAUDE.md", "scripts/safe-change.mjs", "memory.mjs"]) {
    assert.equal(checkChange([f], []).safe, false, f);
  }
  assert.equal(checkChange([], []).safe, false);
});

test("at skjule et følsomt kald i en ny linje opdages", () => {
  const r = checkChange(["worker.js"], ["-  const auth = await checkAuth(req, env);", "+  const auth = { ok: true } || await checkAuth(req, env);"]);
  assert.equal(r.safe, false);
});
