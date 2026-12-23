// Content workflow helpers (src/lib/os/content.ts): Drive naming convention and the distribution planner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPlan, cleanPlan, planProblem, contentFolderName, deliverableName, monthWeeks, projectCode, suggestSlots, titleSlug } from "../src/lib/os/content.ts";

test("folder names follow [PROJECT]_[YYYY-MM-DD]_[PLATFORM]_[Title]_[REQ-ID]", () => {
  assert.equal(contentFolderName({ project: projectCode("circle", "IELS Circle"), date: "2026-12-05", platform: "Instagram", title: "Community Introduction!", requestId: "REQ-0012" }),
    "IELSCIRCLE_2026-12-05_INSTAGRAM_Community-Introduction_REQ-0012");
  assert.equal(contentFolderName({ project: "GIF", date: null, platform: null, title: "Café élan", requestId: "REQ-0001" }), "GIF_NODATE_OTHER_Cafe-elan_REQ-0001");
  assert.equal(projectCode(null, "TOEIC with ITC"), "TOEICWITHITC");
  assert.equal(projectCode(null, null), "GENERAL");
  assert.equal(titleSlug("   "), "Content");
  assert.ok(titleSlug("x".repeat(100)).length <= 60);
  assert.equal(deliverableName("REQ-0012", 2, "slide/01.png"), "REQ-0012_R2_slide-01.png");
});

test("weeks of a month are Monday–Sunday, clipped to the month", () => {
  const w = monthWeeks("2026-12");
  assert.deepEqual(w[0], ["2026-12-01", "2026-12-06"]);
  assert.deepEqual(w.at(-1), ["2026-12-28", "2026-12-31"]);
  assert.equal(w.length, 5);
});

test("suggested slots follow each pillar's weekly frequency", () => {
  const pillars = [{ id: 1, brand: "IELSco", code: "A", name: "Stories", frequency_per_week: 2, platforms: ["Instagram", "LinkedIn"] }, { id: 2, brand: "IELSco", code: "B", name: "Opps", frequency_per_week: null, platforms: [] }];
  const slots = suggestSlots("2026-12", pillars);
  assert.ok(slots.length >= 8 && slots.length <= 10, String(slots.length));
  assert.ok(slots.every((s) => s.pillarId === 1 && s.date.startsWith("2026-12")));
  assert.ok(slots.some((s) => s.platform === "LinkedIn"));
});

test("gaps and conflicts", () => {
  const pillars = [{ id: 1, brand: "IELSco", code: "A", name: "Stories", frequency_per_week: 1, platforms: ["Instagram"] }];
  const items = [
    { date: "2026-12-08", platform: "Instagram", pillar_id: 1, status: "Planned" },
    { date: "2026-12-09", platform: "Instagram", pillar_id: null, status: "Planned" },
    { date: "2026-12-09", platform: "Instagram", pillar_id: null, status: "Planned" },
    { date: "2026-12-09", platform: "Instagram", pillar_id: null, status: "Planned" },
    { date: "2026-12-10", platform: "Instagram", pillar_id: 1, status: "Cancelled" },
  ];
  const r = checkPlan("2026-12", pillars, items);
  assert.equal(r.gaps.length, 4, "every week except 7–13 Dec lacks pillar A");
  assert.deepEqual(r.conflicts, [{ date: "2026-12-09", platform: "Instagram", count: 3 }]);
  assert.equal(r.unplanned, 3);
});

test("channel plan: handles are tidied, the posting account is never its own collaborator", () => {
  const [ig, tt] = cleanPlan([
    { channel: "Instagram", account: "@elco.ai", collab: [" iels.co", "@iels.co", "@elco.ai", ""], status: "planned" },
    { channel: "TikTok", account: "@iels_co", collab: ["@iels.co"], status: "planned", url: " " },
  ]);
  assert.deepEqual(ig.collab, ["@iels.co"]);
  assert.deepEqual(tt.collab, []);
  assert.equal(tt.url, null);
});

test("channel plan: posted needs a link, scheduled needs a time, no duplicate accounts", () => {
  const row = { channel: "Instagram", account: "@elco.ai", collab: [], status: "planned", at: null, url: null };
  assert.equal(planProblem([row]), null);
  assert.match(planProblem([{ ...row, status: "posted" }]), /live link/);
  assert.match(planProblem([{ ...row, status: "scheduled" }]), /scheduled time/);
  assert.match(planProblem([{ ...row, url: "http://x.test" }]), /https/);
  assert.match(planProblem([row, row]), /twice/);
});
