// Community post links: only internal IELSco pages (src/lib/community/links.ts, mirrored in community_link_ok).
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkLabel, toIelscoPath } from "../src/lib/community/links.ts";

test("full ielsco.com URLs and paths become paths", () => {
  assert.equal(toIelscoPath("https://www.ielsco.com/opportunities/asean-internship"), "/opportunities/asean-internship");
  assert.equal(toIelscoPath("ielsco.com/step-up"), "/step-up");
  assert.equal(toIelscoPath("www.ielsco.com/opportunities/x"), "/opportunities/x");
  assert.equal(toIelscoPath("/gif/"), "/gif");
  assert.equal(toIelscoPath("https://gif.ielsco.com/gif"), "/gif");
});

test("other sites and other IELSco pages are refused", () => {
  assert.equal(toIelscoPath("https://evil.example/opportunities/x"), null);
  assert.equal(toIelscoPath("https://ielsco.com.evil.example/opportunities"), null);
  assert.equal(toIelscoPath("/dashboard/settings"), null);
  assert.equal(toIelscoPath("javascript:alert(1)"), null);
  assert.equal(toIelscoPath(""), null);
});

test("labels name the kind of page", () => {
  assert.equal(linkLabel("/opportunities/x"), "Opportunity");
  assert.equal(linkLabel("/dashboard/discover/opportunities/x"), "Opportunity");
  assert.equal(linkLabel("/step-up"), "Step Up");
  assert.equal(linkLabel("/stories/a"), "Story");
});

import { opportunitySlug } from "../src/lib/community/links.ts";
import { composeHref, discussOpportunityHref } from "../src/lib/community/compose.ts";

test("programme dashboards are valid community links (Phase 3)", () => {
  assert.equal(toIelscoPath("ielsco.com/dashboard/gif"), "/dashboard/gif");
  assert.equal(toIelscoPath("https://www.ielsco.com/dashboard/step-up"), "/dashboard/step-up");
  assert.equal(toIelscoPath("/dashboard/courses"), "/dashboard/courses");
  assert.equal(toIelscoPath("/dashboard/settings"), null);
  assert.equal(linkLabel("/dashboard/courses"), "Elcourse");
  assert.equal(linkLabel("/dashboard/opportunities"), "My opportunities");
});

test("opportunity previews only for /opportunities/<slug>", () => {
  assert.equal(opportunitySlug("/opportunities/chevening-2027"), "chevening-2027");
  assert.equal(opportunitySlug("/opportunities"), null);
  assert.equal(opportunitySlug("/opportunities/professional/x"), null);
  assert.equal(opportunitySlug(null), null);
});

test("discuss links open the matching Opportunities channel with the canonical link", () => {
  const u = new URL(discussOpportunityHref("abc-intern", "internship", "I applied!"), "https://www.ielsco.com");
  assert.equal(u.pathname, "/dashboard/community");
  assert.equal(u.searchParams.get("circle"), "opportunities");
  assert.equal(u.searchParams.get("channel"), "internships-jobs");
  assert.equal(u.searchParams.get("link"), "/opportunities/abc-intern");
  assert.equal(u.searchParams.get("text"), "I applied!");
  assert.equal(new URL(discussOpportunityHref("s", "scholarship"), "https://x.test").searchParams.get("channel"), "scholarships-fellowships");
  assert.equal(new URL(composeHref({ circle: "x", text: "a".repeat(900) }), "https://x.test").searchParams.get("text").length, 400);
});
