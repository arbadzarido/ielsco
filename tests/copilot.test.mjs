// Run: npm test   (Node >= 22.6 with type stripping; Node 23.6+ needs no flag)
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { HELP_TOPICS, searchTopics, topicsFor, quickMatchStatus } from "../src/lib/copilot.ts";

const page = (href) => `src/app${href === "/dashboard" ? "/dashboard" : href}/page.tsx`;

test("every help answer links to a page that exists", () => {
  for (const t of HELP_TOPICS) assert.ok(existsSync(page(t.href)), `${t.id} -> ${t.href}`);
});

test("contextual order: the page's own topic first, then its section", () => {
  assert.equal(topicsFor("/dashboard/connect/quick-match", "social")[0].id, "quickmatch");
  assert.equal(topicsFor("/dashboard/circles/cross-cultural", "social")[0].id, "circles");
  assert.deepEqual(topicsFor("/dashboard/social", "social").slice(0, 3).map((t) => t.id), ["people", "intro", "messages"]);
  assert.equal(topicsFor("/dashboard/passport", "social")[0].id, "passport");
  assert.equal(topicsFor("/dashboard", null)[0].id, "how");
});

test("hidden features (Quick Match, Cultural exchange) are offered only on their own pages", () => {
  assert.ok(!topicsFor("/dashboard", null).some((t) => t.id === "quickmatch" || t.id === "sea"));
  assert.equal(topicsFor("/dashboard", null).length, HELP_TOPICS.length - 2);
  assert.equal(topicsFor("/dashboard/sea-exchange", "social")[0].id, "sea");
  assert.ok(!searchTopics("quick match call").some((t) => t.id === "quickmatch"));
});

test("search finds the right answer and nothing for nonsense", () => {
  assert.equal(searchTopics("where are scholarships")[0].id, "opportunities");
  assert.equal(searchTopics("how do I block someone")[0].id, "safety");
  assert.equal(searchTopics("join a circle")[0].id, "circles");
  assert.equal(searchTopics("videos")[0].id, "pulse");
  assert.deepEqual(searchTopics("zzzz qqqq"), []);
  assert.deepEqual(searchTopics("a"), []);
});

test("Quick Match status is stated honestly", () => {
  assert.match(quickMatchStatus(false), /isn't switched on/);
  assert.match(quickMatchStatus(true), /open now/);
  assert.equal(quickMatchStatus(null), null);
});

test("membership, tests and tutoring answers match the product (no separate IELSco membership, Elco tests, Elcourse One tutor)", () => {
  const by = (id) => HELP_TOPICS.find((t) => t.id === id);
  assert.match(by("membership").a, /no separate IELSco membership/i);
  assert.match(by("membership").a, /12 IELS Circle Speaking Club sessions/);
  assert.match(by("membership").a, /4 mentoring sessions a month/);
  assert.match(by("tests").a, /TOEFL ITP, IELTS and TOEIC/);
  assert.match(by("tests").a, /SAT English is coming soon/);
  assert.doesNotMatch(HELP_TOPICS.map((t) => t.a).join(" "), /tofly|EL-Passport|Copilot/i);
  assert.match(by("tutor").a, /Elcourse One: 4 private 1-on-1 sessions and 8 group classes a month for Rp549,000/);
  assert.doesNotMatch(HELP_TOPICS.map((t) => t.a).join(" "), /Rp90,000/, "the single tutor session was retired on 25 Dec 2026");
  assert.equal(topicsFor("/dashboard/membership", "home")[0].id, "membership");
  assert.equal(searchTopics("toefl")[0].id, "tests");
});
