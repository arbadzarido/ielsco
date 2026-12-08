// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUESTIONS, REQUIRED_IDS, SECTIONS, validateAnswers } from "../src/lib/batch3/questions.ts";
import { AVAILABILITY, CAREER_PATHS, CURRENCIES, CURRENT_STATUS, INDUSTRIES, OPPORTUNITIES, isHttpsUrl, isLinkedInUrl, toList } from "../src/lib/batch3/career.ts";
import { certificateText, verifyUrl, CERT_ID_RE } from "../src/lib/batch3/certificate-text.ts";

const SQL = readFileSync(new URL("../supabase/migrations/20261224000000_batch3_offboarding.sql", import.meta.url), "utf8");
const spec = JSON.parse(SQL.match(/select '(\{[\s\S]*?\})'::jsonb/)[1].replace(/''/g, "'"));

test("20 questions in sections A–F, with a mix of required and optional", () => {
  assert.equal(QUESTIONS.length, 20);
  assert.deepEqual(SECTIONS.map((s) => s.key), ["A", "B", "C", "D", "E", "F"]);
  assert.ok(REQUIRED_IDS.length >= 10 && REQUIRED_IDS.length <= 14);
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, 20);
});

test("database spec matches the page's questions (type, required, options)", () => {
  assert.deepEqual(Object.keys(spec).sort(), QUESTIONS.map((q) => q.id).sort());
  for (const q of QUESTIONS) {
    assert.equal(spec[q.id].t, q.type, q.id);
    assert.equal(spec[q.id].r, q.required, q.id);
    if (q.options) assert.deepEqual(spec[q.id].o, [...q.options], q.id);
  }
});

test("career option lists match the database checks", () => {
  for (const list of [INDUSTRIES, CAREER_PATHS, AVAILABILITY, CURRENT_STATUS, CURRENCIES]) {
    for (const v of list) assert.ok(SQL.includes(`'${v.replace(/'/g, "''")}'`), v);
  }
  for (const o of OPPORTUNITIES) assert.ok(SQL.includes(`'${o.key}'`), o.key);
});

test("validateAnswers: required, ranges and critical answers", () => {
  const base = { q01: 1, q02: "Mostly social posts", q04: 1, q05: 1, q07: 2, q08: "Never", q10: ["Writing"], q11: 1, q13: "Very negatively", q14: 1, q16: "Stop changing plans weekly.", q17: 0 };
  assert.equal(validateAnswers(base).ok, true, "harsh but complete feedback is valid");
  const missing = validateAnswers({ ...base, q02: "  " });
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missing, ["q02"]);
  assert.deepEqual(validateAnswers({ ...base, q17: 11 }).invalid, ["q17"]);
  assert.deepEqual(validateAnswers({ ...base, q10: ["A", "B"] }).invalid, ["q10"]);
  assert.deepEqual(validateAnswers({ ...base, q10: ["Writing", "Design", "English", "Leadership", "Teamwork", "Negotiation"] }).invalid, ["q10"]);
});

test("career helpers", () => {
  assert.deepEqual(toList("Jakarta, Singapore\njakarta,, Kuala Lumpur"), ["Jakarta", "Singapore", "Kuala Lumpur"]);
  assert.equal(isHttpsUrl("https://drive.google.com/x"), true);
  assert.equal(isHttpsUrl("http://x.test"), false);
  assert.equal(isLinkedInUrl("https://www.linkedin.com/in/someone/"), true);
  assert.equal(isLinkedInUrl("https://id.linkedin.com/in/someone"), true);
  assert.equal(isLinkedInUrl("https://linkedin.com/company/x"), false);
});

test("certificate text: verified fields, Batch 3, signatory, unique id and verify link", () => {
  const t = certificateText({ id: "IELSCO-B3-0A1B2C3D", full_name: "Alya Putri", division: "Marketing", role: "Marketing Associate", issued_on: "2026-12-08" });
  assert.match(t.body, /IELSco Batch 3/);
  assert.match(t.roleLine, /Marketing Associate/);
  assert.match(t.roleLine, /Marketing/);
  assert.equal(t.signatoryName, "Arbadza Rido Adzariyat");
  assert.equal(t.signatoryTitle, "Co-Founder & CEO, IELSco");
  assert.equal(t.issued, "8 December 2026");
  assert.equal(verifyUrl("IELSCO-B3-0A1B2C3D"), "https://www.ielsco.com/certificates/IELSCO-B3-0A1B2C3D");
  assert.ok(CERT_ID_RE.test("IELSCO-B3-0A1B2C3D"));
  assert.ok(!CERT_ID_RE.test("IELSCO-B3-0a1b"));
  assert.ok(SQL.includes("^IELSCO-B3-[0-9A-F]{8}$"));
});

test("no Batch 4 recruitment and no earlier special GIF selection promised in member-facing copy", () => {
  const files = ["src/lib/batch3/questions.ts", "src/lib/batch3/career.ts", "src/app/batch-3/Batch3Portal.tsx", "src/lib/batch3/certificate-text.ts"];
  for (const f of files) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(!/batch\s*4/i.test(src), `${f} mentions Batch 4`);
    assert.ok(!/special (gif )?selection|guaranteed (place|seat)/i.test(src), `${f} promises a special selection`);
  }
});

test("no recruitment or GIF popup on the private Batch 3 page or certificate checks", async () => {
  const { popupAllowedOn } = await import("../src/lib/careers/popup.ts");
  const { gifPopupAllowedOn } = await import("../src/lib/gif/recruit-popup.ts");
  for (const p of ["/batch-3", "/certificates/IELSCO-B3-0A1B2C3D"]) {
    assert.equal(popupAllowedOn(p), false, p);
    assert.equal(gifPopupAllowedOn(p), false, p);
  }
});
