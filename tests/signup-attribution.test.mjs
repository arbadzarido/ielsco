// Run: npm test. First-touch sign-up attribution (F-5): src/lib/attribution.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { attributionFromUrl, parseAttribution, serializeAttribution } from "../src/lib/attribution.ts";

test("reads utm parameters and the landing path from a campaign link", () => {
  const a = attributionFromUrl("https://www.ielsco.com/sign-up?utm_source=Email&utm_medium=reactivation&utm_campaign=iel-em-01");
  assert.deepEqual(a, { utm_source: "email", utm_medium: "reactivation", utm_campaign: "iel-em-01", ref: undefined, landing_path: "/sign-up" });
});

test("partner, ambassador and referral codes share the ref field", () => {
  assert.equal(attributionFromUrl("https://www.ielsco.com/?ref=AMB-042")?.ref, "amb-042");
  assert.equal(attributionFromUrl("https://www.ielsco.com/events?partner=UB-BEM")?.ref, "ub-bem");
  assert.equal(attributionFromUrl("https://www.ielsco.com/?code=ui_2027")?.ref, "ui_2027");
});

test("a plain visit carries no attribution", () => {
  assert.equal(attributionFromUrl("https://www.ielsco.com/opportunities?page=2"), null);
  assert.equal(attributionFromUrl("not a url"), null);
});

test("labels are cleaned: unsafe characters dropped, length capped", () => {
  const a = attributionFromUrl(`https://www.ielsco.com/?utm_source=<script>alert(1)</script>&utm_campaign=${"x".repeat(300)}`);
  assert.equal(a?.utm_source, "scriptalert1/script");
  assert.equal(a?.utm_campaign?.length, 100);
});

test("cookie value round-trips and rejects junk", () => {
  const a = { utm_source: "instagram", utm_medium: "paid", utm_campaign: "jan-test", ref: "amb-1", landing_path: "/" };
  assert.deepEqual(parseAttribution(serializeAttribution(a)), a);
  assert.equal(parseAttribution("%7Bbroken"), null);
  assert.equal(parseAttribution(encodeURIComponent(JSON.stringify({ landing_path: "/" }))), null);
  assert.equal(parseAttribution(undefined), null);
});
