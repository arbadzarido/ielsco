// Content Brief document (src/lib/os/content-brief.ts): name and TPL-D23 structure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { briefDocName, renderBriefHtml } from "../src/lib/os/content-brief.ts";

const base = { id: "MKT-0042", version: 1, title: "Circle <every> week", brand: "IELSco", account: null, contentType: null, pillar: null, format: "Carousel", platform: "Instagram",
  copyPic: "Acha (PPL-0008)", creativePic: null, requestDate: "2026-11-29", firstCutDue: null, publishDate: "2026-12-10", approver: null, objective: "Saves", audience: "Students",
  keyMessage: "Practice beats perfect", hook: null, cta: "Join", copy: null, visual: null, references: null, assets: null, caption: null, project: null, campaign: null };

test("brief doc names carry the unit, Content ID and version", () => {
  assert.equal(briefDocName("MKT-0042", 2, "Circle", "IELSco"), "IEL-MKT — MKT-0042: Circle (Brief v2.0)");
  assert.equal(briefDocName("MKT-0042", 1, "Circle", "Elco AI"), "ELC-MKT — MKT-0042: Circle (Brief v1.0)");
  assert.equal(briefDocName("MKT-0042", 1, "Circle", "Joint"), "HQ-MKT — MKT-0042: Circle (Brief v1.0)");
});

test("the brief follows the eight TPL-D23 sections and escapes input", () => {
  const html = renderBriefHtml(base);
  for (const s of ["1. Brief card", "2.", "3.", "4", "5.", "6.", "7.", "8."]) assert.ok(html.includes(s), s);
  assert.ok(html.includes("Circle &lt;every&gt; week"));
  assert.ok(!html.includes("<every>"));
  assert.ok(html.includes("Practice beats perfect"));
  assert.ok(html.includes("FOR REVIEW"));
  assert.ok(renderBriefHtml({ ...base, version: 2 }).includes("REVISION"));
});

test("video formats get the script section, carousels the slides", () => {
  assert.notEqual(renderBriefHtml({ ...base, format: "Reel/TikTok" }), renderBriefHtml(base));
});

test("the brief says which account posts it, the collab and the real people", () => {
  const html = renderBriefHtml({ ...base, people: "None", channels: [
    { channel: "Instagram", account: "@elco.ai", collab: ["@iels.co"], status: "planned", at: "2026-12-27T19:00:00+07:00" },
    { channel: "LinkedIn", account: "Elco AI page", status: "skipped" }] });
  assert.ok(html.includes("<b>@elco.ai</b> · collab with @iels.co · 2026-12-27 19:00 WIB"));
  assert.ok(html.includes("Not used"));
  assert.ok(html.includes("Real people shown or tagged"));
});
