// Founders' "View as": picker grouping (src/lib/os/view-as.ts) and the safety rules in the migration text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeDivisions, groupCandidates } from "../src/lib/os/view-as.ts";

const C = (person_id, org_role, full_name, divisions = []) => ({ person_id, org_role, full_name, short_name: null, status: "active", divisions });
const list = [
  C("P3", "apprentice", "Ayu", [{ id: "DIV-03", name: "Growth", manager: false }]),
  C("P1", "manager", "Renita", [{ id: "DIV-06", name: "Business", manager: true }]),
  C("P2", "member", "Fikri", [{ id: "DIV-04", name: "Creative", manager: false }]),
  C("P4", "guest", "Visitor"),
];

test("groups follow managers, team members, apprentices, guests", () => {
  assert.deepEqual(groupCandidates(list, "").map((g) => [g.role, g.people.map((p) => p.person_id)]),
    [["manager", ["P1"]], ["member", ["P2"]], ["apprentice", ["P3"]], ["guest", ["P4"]]]);
});

test("search matches names and divisions, and drops empty groups", () => {
  assert.deepEqual(groupCandidates(list, "creat").map((g) => g.role), ["member"]);
  assert.deepEqual(groupCandidates(list, " REN ").map((g) => g.people[0].person_id), ["P1"]);
  assert.deepEqual(groupCandidates(list, "nobody"), []);
});

test("division labels say which ones the person manages", () => {
  assert.equal(describeDivisions(list[1]), "Business (manages)");
  assert.equal(describeDivisions(list[3]), "No division yet");
});

test("migration: previews only in read-only requests, founders only, never founders as targets, capped length", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20270129100000_company_os_view_as.sql", import.meta.url), "utf8");
  assert.match(sql, /current_setting\('transaction_read_only', true\), 'off'\) = 'on'/);
  assert.match(sql, /public\.os_current_person\(\) returns text[\s\S]*coalesce\(public\.os_view_as_person\(\), public\.os_real_person\(\)\)/);
  assert.match(sql, /t\.org_role <> 'founder'/);
  assert.match(sql, /interval '8 hours'/);
  assert.match(sql, /revoke all on table public\.os_view_as from public, anon, authenticated/);
  for (const p of ["os_notifications_read", "os_ai_conversations_own", "os_ai_messages_own", "os_tour_read", "os_recruitment_evaluations_read", "os_reh_read", "os_recruitment_notes_read"])
    assert.match(sql, new RegExp(`create policy ${p} [\\s\\S]*?os_real_person\\(\\)`), `${p} keeps one person's own items with the real signed-in person`);
});
