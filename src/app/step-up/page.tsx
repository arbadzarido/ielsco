import type { Metadata } from "next";
import Footer from "@/components/footer";
import { StepUpLanding } from "@/components/stepup/StepUpLanding";
import { container, siteRoot } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { pageMetadata } from "@/lib/seo";
import { publicSupabase } from "@/lib/supabase/public";
import type { StepUpCohort, StepUpPackage } from "@/lib/stepup/content";

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: "Step Up: English for Careers & Internship Readiness | IELSco",
  description: "A one-month online programme that prepares you to apply for internships in English: career goals, CV and LinkedIn, interview practice, curated opportunities and application support.",
  path: "/step-up",
});

// Step Up's one canonical page (Company OS PRJ-0043). Packages, prices and dates come from the database and appear only
// when the Founder publishes the offer (stepup_settings.offer_public); registration and payment have their own switches.
// No guaranteed placement (SU-DEC-003). No countdowns or scarcity claims beyond the configured deadline.
async function loadOffer() {
  const s = publicSupabase();
  const [settings, packages, cohorts] = await Promise.all([
    s.from("stepup_settings").select("offer_public, registration_open, checkout_open, current_cohort_id").eq("id", true).maybeSingle(),
    s.from("stepup_packages").select("code, name, tagline, price_idr, benefits, elco_pro_months, sort").eq("active", true).order("sort"),
    s.from("stepup_cohorts").select("id, code, name, starts_on, ends_on, registration_opens_at, registration_closes_at, early_bird_ends_at, early_bird_percent, capacity, elite_cap, status").neq("status", "draft"),
  ]);
  const cfg = settings.data ?? { offer_public: false, registration_open: false, checkout_open: false, current_cohort_id: null };
  const cohort = ((cohorts.data ?? []) as StepUpCohort[]).find((c) => c.id === cfg.current_cohort_id) ?? null;
  return { cfg, packages: (packages.data ?? []) as StepUpPackage[], cohort };
}

export default async function StepUpPage() {
  const { cfg, packages, cohort } = await loadOffer();
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Course", name: "Step Up: English for Careers & Internship Readiness",
    description: metadata.description, provider: { "@type": "Organization", name: "IELSco", sameAs: "https://www.ielsco.com" }, inLanguage: "en",
    ...(cohort ? { hasCourseInstance: { "@type": "CourseInstance", courseMode: "online", startDate: cohort.starts_on, endDate: cohort.ends_on } } : {}),
  };

  return (
    <div className={cn(siteRoot, "min-h-screen overflow-x-hidden bg-white text-[#1A2534]")} data-testid="stepup-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <StepUpLanding mode="public" offer={{ cfg, packages, cohort }} wrap={(n) => <div className={container}>{n}</div>} />
      <Footer />
    </div>
  );
}
