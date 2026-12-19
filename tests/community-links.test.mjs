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
