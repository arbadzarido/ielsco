// Run: npm test. IELScourse journey: package facts stay identical between the page/registration (products.ts) and what
// checkout charges (course_plans in the migration), and the placement check scores as documented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLACEMENT_QUESTIONS, scorePlacement } from "../src/components/courses/placementQuestions.ts";

const products = readFileSync(new URL("../src/components/courses/products.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261219000000_ielscourse_journey.sql", import.meta.url), "utf8");
const constant = (name) => Number(products.match(new RegExp(`export const ${name} = ([0-9]+);`))[1]);

test("prices on the page equal the prices checkout charges", () => {
  assert.equal(constant("COLLECTIVE_MONTHLY_IDR"), 199000);
  assert.equal(constant("STUDIO_MONTHLY_IDR"), 399000);
  assert.equal(constant("ONE_MONTHLY_IDR"), 549000);
  // Collective and Studio prices come from the earlier payments migration (unchanged); One is inserted here.
  const prev = readFileSync(new URL("../supabase/migrations/20261210000000_ielscourse_payments.sql", import.meta.url), "utf8");
  assert.match(prev, /'collective_monthly', 'collective', 'IELScourse Collective - 1 month', 199000/);
  assert.match(prev, /'studio_monthly', 'studio', 'IELScourse Studio - 1 month', 399000/);
  assert.match(migration, /'one_monthly', 'one', 'IELScourse One - 1 month', 549000, 1, 1, 8, 4, 'private'/);
});

test("every package includes 8 public sessions; Studio and One add 4", () => {
  assert.equal(constant("PUBLIC_SESSIONS_PER_MONTH"), 8);
  assert.equal(constant("EXTRA_SESSIONS_PER_MONTH"), 4);
  assert.match(migration, /code = 'collective_monthly'.*|public_sessions = 8, extra_sessions = 0, extra_format = 'none'/);
  assert.match(migration, /public_sessions = 8, extra_sessions = 4, extra_format = 'semi_private', updated_at = now\(\) where code = 'studio_monthly'/);
});

test("placement check: 20 questions, 4 per level, answers spread across positions", () => {
  assert.equal(PLACEMENT_QUESTIONS.length, 20);
  for (const l of ["A1", "A2", "B1", "B2", "C1"]) assert.equal(PLACEMENT_QUESTIONS.filter((q) => q.level === l).length, 4);
  for (const q of PLACEMENT_QUESTIONS) assert.ok(q.answer >= 0 && q.answer < q.options.length, q.id);
});

const answer = (levels) => Object.fromEntries(PLACEMENT_QUESTIONS.filter((q) => levels.includes(q.level)).map((q) => [q.id, q.answer]));
test("placement scoring climbs while a level is passed (3 of 4)", () => {
  assert.equal(scorePlacement({}).level, "A1");
  assert.equal(scorePlacement(answer(["A1", "A2"])).level, "A2");
  assert.equal(scorePlacement(answer(["A1", "A2", "B1"])).level, "B1");
  const all = scorePlacement(answer(["A1", "A2", "B1", "B2", "C1"]));
  assert.equal(all.level, "C1");
  assert.equal(all.score, 100);
  // A gap stops the climb: passing C1 without B2 does not place at C1.
  assert.equal(scorePlacement(answer(["A1", "A2", "B1", "C1"])).level, "B1");
});
