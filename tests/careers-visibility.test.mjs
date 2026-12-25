// Public Careers hidden (src/lib/careers/visibility.ts, applied in src/proxy.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CAREERS_PUBLIC, RECRUITMENT_JOURNEY_VISIBLE, careersRedirect } from "../src/lib/careers/visibility.ts";

test("recruitment is closed", () => assert.equal(CAREERS_PUBLIC, false));

test("/careers answers itself; its subpages go to it and the application to Elco-Pass", () => {
  for (const p of ["/careers", "/careers/"]) assert.equal(careersRedirect(p), null, p);
  for (const p of ["/careers/growth", "/careers/apply", "/careers/business"]) assert.equal(careersRedirect(p), "/careers", p);
  for (const p of ["/dashboard/careers", "/dashboard/careers/apply"]) assert.equal(careersRedirect(p), "/dashboard/passport", p);
});

test("nothing else is touched (Elco-Pass, dashboard, OS recruitment, admin applications)", () => {
  for (const p of ["/", "/careersx", "/dashboard", "/dashboard/passport", "/os/recruitment", "/dashboard/admin", "/about", "/api/careers"]) assert.equal(careersRedirect(p), null, p);
});

test("turning it back on restores the pages", () => assert.equal(careersRedirect("/careers/growth", true), null));

test("the proxy applies it the closed page is linked, and the popup stays off", () => {
  assert.match(readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8"), /careersRedirect\(request\.nextUrl\.pathname\)/);
  assert.match(readFileSync(new URL("../src/components/footer.tsx", import.meta.url), "utf8"), /"\/careers"/);
  assert.match(readFileSync(new URL("../src/app/about/page.tsx", import.meta.url), "utf8"), /href="\/careers"/);
  assert.match(readFileSync(new URL("../src/components/LayoutWrapper.tsx", import.meta.url), "utf8"), /CAREERS_PUBLIC && <RecruitmentPopup/);
});

test("the closed page offers no application", () => {
  assert.match(readFileSync(new URL("../src/app/careers/page.tsx", import.meta.url), "utf8"), /if \(!CAREERS_PUBLIC\) return <CareersClosed \/>/);
  assert.doesNotMatch(readFileSync(new URL("../src/components/careers/CareersClosed.tsx", import.meta.url), "utf8"), /APPLY_PATH|careers\/apply|InquiryForm/);
});

test("the recruitment banner is no longer shown on Elco-Pass", () => {
  assert.equal(RECRUITMENT_JOURNEY_VISIBLE, false);
  assert.match(readFileSync(new URL("../src/components/dashboard/me/PassportView.tsx", import.meta.url), "utf8"), /RECRUITMENT_JOURNEY_VISIBLE && <RecruitmentJourney/);
});
