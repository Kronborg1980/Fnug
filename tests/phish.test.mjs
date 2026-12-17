import { test } from "node:test";
import assert from "node:assert/strict";
import { phishCheck, parseFrom, baseDomain, extractLinks, phishMessage } from "../phish.mjs";

test("ægte Netflix er ok", () => {
  const r = phishCheck({ from: "Netflix <info@mailer.netflix.com>", subject: "Din betaling er modtaget", auth: "spf=pass dkim=pass dmarc=pass", html: '<a href="https://www.netflix.com/account">Konto</a>' });
  assert.equal(r.level, "ok");
});
test("falsk Netflix fra fremmed domæne = farlig", () => {
  const r = phishCheck({ from: "Netflix <support@netflix-konto-hjaelp.top>", subject: "Din konto er suspenderet – opdater din betaling", html: '<a href="http://netflix-login.top/x">www.netflix.com</a>' });
  assert.equal(r.level, "danger"); assert.equal(r.brand, "Netflix"); assert.ok(r.reasons.length >= 2);
});
test("falsk SKAT fra gmail = farlig", () => {
  const r = phishCheck({ from: "Skattestyrelsen <skat.refusion2026@gmail.com>", subject: "Du har penge til gode – refusion", snippet: "Bekræft dine oplysninger inden 24 timer" });
  assert.equal(r.level, "danger"); assert.match(r.reasons[0], /privat gmail.com/);
});
test("ægte SKAT er ok", () => {
  const r = phishCheck({ from: "Skattestyrelsen <noreply@skat.dk>", subject: "Din årsopgørelse er klar" });
  assert.equal(r.level, "ok");
});
test("PostNord-svindel med toldgebyr og IP-link", () => {
  const r = phishCheck({ from: "PostNord <info@pn-levering.xyz>", subject: "Din pakke venter – betal toldgebyr", html: '<a href="http://185.22.33.44/pay">Betal her</a>' });
  assert.equal(r.level, "danger");
});
test("DMARC-fejl + reply-to giver mistanke", () => {
  const r = phishCheck({ from: "Firma <ordre@firma.dk>", replyTo: "x@andet.ru", subject: "Faktura", auth: "dmarc=fail" });
  assert.notEqual(r.level, "ok");
});
test("almindelig privat mail er ok", () => {
  const r = phishCheck({ from: "Mor <mor@gmail.com>", subject: "Kommer I på søndag?", snippet: "Jeg laver frikadeller" });
  assert.equal(r.level, "ok");
});
test("hjælpere", () => {
  assert.equal(parseFrom('"A B" <A@Ex.COM>').domain, "ex.com");
  assert.equal(baseDomain("mail.shop.co.uk"), "shop.co.uk");
  assert.equal(extractLinks('<a href="https://x.dk/a">x</a>', "se https://y.dk/b").length, 2);
  assert.match(phishMessage({ level: "danger", brand: "SKAT", reasons: ["Grund"] }, { subject: "Hej" }).body, /falsk SKAT/);
});
