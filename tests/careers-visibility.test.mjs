// Public Careers hidden (src/lib/careers/visibility.ts, applied in src/proxy.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CAREERS_PUBLIC, RECRUITMENT_JOURNEY_VISIBLE, careersRedirect } from "../src/lib/careers/visibility.ts";

test("Careers is hidden", () => assert.equal(CAREERS_PUBLIC, false));

test("every Careers URL redirects, including direct URLs", () => {
  for (const p of ["/careers", "/careers/", "/careers/growth", "/careers/apply", "/careers/business"]) assert.equal(careersRedirect(p), "/", p);
  for (const p of ["/dashboard/careers", "/dashboard/careers/apply"]) assert.equal(careersRedirect(p), "/dashboard/passport", p);
});

test("nothing else is touched (Elco-Pass, dashboard, OS recruitment, admin applications)", () => {
  for (const p of ["/", "/careersx", "/dashboard", "/dashboard/passport", "/os/recruitment", "/dashboard/admin", "/about", "/api/careers"]) assert.equal(careersRedirect(p), null, p);
});

test("turning it back on restores the pages", () => assert.equal(careersRedirect("/careers", true), null));

test("the proxy applies it and public entry points are gone", () => {
  assert.match(readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8"), /careersRedirect\(request\.nextUrl\.pathname\)/);
  assert.doesNotMatch(readFileSync(new URL("../src/components/footer.tsx", import.meta.url), "utf8"), /"\/careers"/);
  assert.doesNotMatch(readFileSync(new URL("../src/app/sitemap.ts", import.meta.url), "utf8"), /"\/careers"/);
  assert.doesNotMatch(readFileSync(new URL("../src/app/about/page.tsx", import.meta.url), "utf8"), /href="\/careers"/);
  assert.match(readFileSync(new URL("../src/components/LayoutWrapper.tsx", import.meta.url), "utf8"), /CAREERS_PUBLIC && <RecruitmentPopup/);
});

test("the recruitment banner is no longer shown on Elco-Pass", () => {
  assert.equal(RECRUITMENT_JOURNEY_VISIBLE, false);
  assert.match(readFileSync(new URL("../src/components/dashboard/me/PassportView.tsx", import.meta.url), "utf8"), /RECRUITMENT_JOURNEY_VISIBLE && <RecruitmentJourney/);
});
