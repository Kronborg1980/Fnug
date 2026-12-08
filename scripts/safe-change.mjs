// Afgør om en selvbygget ændring er "sikker" nok til at gå live uden Lasses tryk.
// Sikker = kun læse-funktioner, rører ikke sikkerhed/login/godkendelser/workflows/hemmeligheder.
// Brug: node scripts/safe-change.mjs <base-ref> <head-ref>   (exit 0 = sikker, 1 = kræver godkendelse)
import { execFileSync } from "node:child_process";

// Filer som en sikker ændring må røre
export const SAFE_FILES = [/^worker\.js$/, /^extras\.mjs$/, /^news\.mjs$/, /^outfit\.mjs$/, /^index\.html$/, /^fig\.js$/, /^tests\/[\w.-]+\.test\.mjs$/, /^docs\/[\w.-]+\.md$/, /^README\.md$/];

// Ord der aldrig må stå i en TILFØJET eller FJERNET linje i en sikker ændring
export const DANGER = [
  /WRITE_TOOLS/, /checkAuth|safeEqual|authBlocked|authFailed/, /\bseal\(|\bunseal\(|TOKEN_KEY/, /APP_TOKEN|FNUG_SECRET/,
  /runConfirmed|executePending|queuePending|describeAction|INFLIGHT/, /authStart|oauth|\/auth\b|refresh_token|client_secret/i,
  /method:\s*["'`](POST|PUT|PATCH|DELETE)/i, /FNUG\.delete|memClear|memForget/, /pushSend|sendWebPush/,
  /messages\/send|\/drafts|calendar\/v3[^"'`]*\/events["'`]?\s*,\s*\{\s*method/i, /carCommand|evCall|charge_car/,
  /eval\(|new Function\(|child_process|import\(\s*["'`]http/, /SECURITY_HEADERS|ALLOWED_ORIGIN|Access-Control/,
  /GITHUB_ISSUES_TOKEN|GITHUB_TOKEN|GEMINI_API_KEY|ANTHROPIC|CLAUDE_CODE/, /createBuildIssue|build_feature/,
];

export function checkChange(files, diffLines) {
  const reasons = [];
  if (!files.length) reasons.push("ingen ændringer");
  for (const f of files) if (!SAFE_FILES.some((r) => r.test(f))) reasons.push(`rører ${f}`);
  // Følsomme linjer tælles på begge sider. Står de uændret (fx en importliste der bare får et navn mere), er det ok.
  // Kun følsomme ting der TILFØJES eller FJERNES, kræver Lasse.
  const bag = new Map();
  const norm = (l) => l.slice(1).replace(/\s+/g, " ").trim();
  for (const line of diffLines) {
    if (!/^[+-]/.test(line) || /^(\+\+\+|---)/.test(line)) continue;
    const sign = line[0] === "+" ? 1 : -1, body = norm(line);
    const isList = /^[\w\s,{}]*,?$/.test(body); // fx "carStatus, carCommand, inboxGet,"
    for (const r of DANGER) {
      const ms = body.match(new RegExp(r.source, r.flags.includes("g") ? r.flags : r.flags + "g"));
      if (!ms) continue;
      for (const m of isList ? ms : [body]) {
        const k = (isList ? "token:" : "line:") + m;
        bag.set(k, (bag.get(k) || 0) + sign);
      }
    }
  }
  for (const [k, n] of bag) if (n !== 0) reasons.push(`følsom ${n > 0 ? "tilføjet" : "fjernet"}: ${k.replace(/^\w+:/, "").slice(0, 90)}`);
  return { safe: reasons.length === 0, reasons: [...new Set(reasons)].slice(0, 10) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [base = "origin/main", head = "HEAD"] = process.argv.slice(2);
  const range = `${base}...${head}`;
  const files = execFileSync("git", ["diff", "--name-only", range], { encoding: "utf8" }).split("\n").filter(Boolean);
  // Kun kode-filer tjekkes linje for linje (tests og docs må gerne nævne fx WRITE_TOOLS)
  const code = files.filter((f) => !/^(tests|docs)\//.test(f) && f !== "README.md");
  const diff = code.length ? execFileSync("git", ["diff", "-U0", range, "--", ...code], { encoding: "utf8" }).split("\n") : [];
  const r = checkChange(files, diff);
  console.log(r.safe ? "SIKKER: kan gå live automatisk" : "KRÆVER GODKENDELSE:\n- " + r.reasons.join("\n- "));
  process.exit(r.safe ? 0 : 1);
}
