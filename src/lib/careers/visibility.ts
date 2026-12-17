// Public Careers visibility (17 Dec 2026). The 2027 recruitment is finished and candidates follow their result in
// Elco-Pass (/dashboard/passport, components/careers/RecruitmentJourney.tsx), so the public Careers pages and the
// signed-in application page are hidden: every entry point is removed and direct URLs redirect (307, temporary, so
// the pages can come back for the next intake by setting CAREERS_PUBLIC to true).
// Not affected: the application records, uploaded files, the Elco-Pass recruitment journey, Company OS → Recruitment
// and Dashboard → Admin → Applications. No imports, so the proxy and `node --test` can load it.
export const CAREERS_PUBLIC = false;

/** The recruitment result banner (RecruitmentJourney) on Elco-Pass. Off since 17 Dec 2026: results were sent by email
 *  and the founder asked for the banner to go. The candidate records stay; set to true to show it again. */
export const RECRUITMENT_JOURNEY_VISIBLE = false;

/** Where a hidden Careers URL goes instead, or null when the path is not a Careers page (or Careers is public). */
export function careersRedirect(pathname: string, isPublic: boolean = CAREERS_PUBLIC): string | null {
  if (isPublic) return null;
  // The application and its status page: candidates see their journey and result in Elco-Pass.
  if (/^\/dashboard\/careers(\/|$)/.test(pathname)) return "/dashboard/passport";
  // The public page, the division pages and the popup's /careers/apply handler.
  if (/^\/careers(\/|$)/.test(pathname)) return "/";
  return null;
}
