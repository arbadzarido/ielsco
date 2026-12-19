// Partnership lifecycle helpers (src/lib/os/partnerships.ts) and template guidance (src/lib/os/doc-templates.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIFECYCLE, PARTNER_DECKS, deckCopyName, isOpenStage, isPartnerDeck, lifecycleOf, readinessGaps, recommendedDeck, stageRank } from "../src/lib/os/partnerships.ts";
import { filterTemplates, templateScope, titleSuggestions } from "../src/lib/os/doc-templates.ts";
import { normalizeStreams, streamsLabel } from "../src/lib/os/streams.ts";

const empty = { owner_person_id: null, rationale: null, collaboration_concept: null, we_offer: null, channel: null, contact_email: null, contact_linkedin: null, website: null, next_action: null, readiness: {} };

test("readiness lists every gap, then none", () => {
  assert.equal(readinessGaps(empty).length, 10);
  const ready = { owner_person_id: "PPL-0004", rationale: "Host campus", collaboration_concept: "Campus visit", we_offer: "Delegation", channel: "web_form", contact_email: null, contact_linkedin: null,
    website: "https://nus.edu.sg/gro", next_action: "Send form", readiness: { contact_verified: true, deck_ready: true, message_approved: true } };
  assert.deepEqual(readinessGaps(ready), []);
  assert.ok(readinessGaps({ ...ready, readiness: { contact_verified: true } }).includes("deck or proposal ready"));
});

test("stages rank like the database and close correctly", () => {
  assert.equal(stageRank("research"), 1); assert.equal(stageRank("ready"), 3); assert.equal(stageRank("on_hold"), 0);
  assert.equal(isOpenStage("completed"), false); assert.equal(isOpenStage("on_hold"), true);
  assert.equal(lifecycleOf("nonsense").value, "research");
  assert.equal(new Set(LIFECYCLE.map((s) => s.value)).size, 15);
});

test("deck masters: only the approved ones, recommended by category, copies named by partnership", () => {
  assert.equal(isPartnerDeck(PARTNER_DECKS[0].id), true);
  assert.equal(isPartnerDeck("1udnZ9QWRP-3ROINAwsAYiNHBXt3723Fk4Ywkvf4_y0c"), false);
  assert.equal(recommendedDeck("academic").name, "School & University Partnership");
  assert.equal(recommendedDeck(null).name, "Company Profile (IELSco · Elco AI · GIF)");
  assert.equal(deckCopyName("OPP-0004", "NUS / Global Relations", "Community Partnership"), "OPP-0004 — NUS Global Relations — Community Partnership");
});

test("template scope and purpose filters", () => {
  const base = { id: "a", name: "A", description: "", use_when: null, category: "X", doc_type: "RPT", sensitivity: "Internal", company_codes: ["IEL"], division_ids: null, storage_division_id: null,
    kind: "drive_copy", builtin_key: null, drive_template_file_id: "x".repeat(25), eligibility: "staff", access_mode: "standard", approval_required: false, legal_status: "not_required",
    content_revision: 1, legal_approved_revision: null, owner_person_id: null, fields: [], version: 1, active: true, purposes: ["report"], title_examples: ["Monthly Report — <Division> — <Month YYYY>"] };
  const letter = { ...base, id: "b", doc_type: "LET", purposes: ["letter"] };
  const mkt = { ...base, id: "c", division_ids: ["DIV-10"] };
  assert.equal(templateScope(base), "general"); assert.equal(templateScope(letter), "formal"); assert.equal(templateScope(mkt), "division");
  assert.deepEqual(filterTemplates([base, letter, mkt], { scope: "formal" }).map((t) => t.id), ["b"]);
  assert.deepEqual(filterTemplates([base, letter, mkt], { purpose: "report", division: "DIV-04" }).map((t) => t.id), ["a"]);
  assert.deepEqual(titleSuggestions(base, { division: "Marketing" }), ["Monthly Report — Marketing — <Month YYYY>"]);
});

test("streams normalise and label", () => {
  assert.deepEqual(normalizeStreams(["gif", "IEL", "GIF", "x"]), ["IEL", "GIF"]);
  assert.equal(streamsLabel([]), "Not assigned");
  assert.equal(streamsLabel(["GIF", "IEL"]), "IELSco + GIF");
});

test("partnership saved views", async () => {
  const { PIPELINE_VIEWS, pipelineView } = await import("../src/lib/os/partnerships.ts");
  const row = (o) => ({ lifecycle_stage: "research", partner_category: null, streams: [], next_action: null, follow_up_date: null, ...o });
  const v = (k) => pipelineView(k);
  assert.equal(PIPELINE_VIEWS.length, 10);
  assert.ok(v("gif-recruitment").match(row({ streams: ["GIF"], partner_category: "recruitment" }), "2026-12-18"));
  assert.ok(!v("gif-recruitment").match(row({ streams: ["ELC"], partner_category: "recruitment" }), "2026-12-18"));
  assert.ok(v("warm").match(row({ next_action: "REPLY TO HANDLE: answer within 24 h" }), "2026-12-18"));
  assert.ok(v("followups-due").match(row({ follow_up_date: "2026-12-18" }), "2026-12-18"));
  assert.ok(!v("followups-due").match(row({ follow_up_date: "2026-12-19" }), "2026-12-18"));
  assert.ok(!v("followups-due").match(row({ lifecycle_stage: "declined", follow_up_date: "2026-12-01" }), "2026-12-18"));
  assert.ok(v("confirmed").match(row({ lifecycle_stage: "active" }), "2026-12-18"));
  assert.equal(pipelineView("nope"), null);
});
