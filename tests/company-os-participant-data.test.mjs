// Participant data statement (src/lib/os/participant-data.ts) stays in step with the database migration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PARTICIPANT_ACK_VERSION, PARTICIPANT_PURPOSES, PARTICIPANT_PROGRAMMES, PARTICIPANT_STATEMENTS, signatureMatches } from "../src/lib/os/participant-data.ts";

const sql = readFileSync(new URL("../supabase/migrations/20270129000000_company_os_participant_data.sql", import.meta.url), "utf8");

test("statement version matches the database", () => {
  assert.match(sql, new RegExp(`os_participant_ack_version\\(\\) returns text[\\s\\S]*?select '${PARTICIPANT_ACK_VERSION}'`));
});

test("every statement key is required by the database, and only those", () => {
  const m = sql.match(/foreach k in array array\[([^\]]+)\]/);
  assert.ok(m);
  const keys = m[1].split(",").map((s) => s.trim().replace(/'/g, ""));
  assert.deepEqual([...keys].sort(), PARTICIPANT_STATEMENTS.map((s) => s.key).sort());
});

test("purposes and programmes match the database checks", () => {
  for (const p of PARTICIPANT_PURPOSES) assert.ok(sql.includes(`'${p.value}'`), p.value);
  for (const p of PARTICIPANT_PROGRAMMES.filter((p) => p.value)) assert.ok(sql.includes(`'${p.value}'`), p.value);
});

test("statements are bilingual and cite the law and the agreement", () => {
  for (const s of PARTICIPANT_STATEMENTS) { assert.ok(s.id.length > 40); assert.ok(s.en.length > 40); }
  const law = PARTICIPANT_STATEMENTS.find((s) => s.key === "law_and_agreement");
  assert.match(law.id, /Pasal 65 ayat \(2\)/); assert.match(law.id, /Pasal 67 ayat \(2\)/); assert.match(law.id, /Pasal 13/);
});

test("signature ignores case and spacing but not a different name", () => {
  assert.equal(signatureMatches("  nashwa   maulida yasmine ", "Nashwa Maulida Yasmine"), true);
  assert.equal(signatureMatches("Nashwa", "Nashwa Maulida Yasmine"), false);
  assert.equal(signatureMatches("", ""), false);
});
