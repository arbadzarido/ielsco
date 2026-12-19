import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Briefcase, CalendarDays, Check, FileText, Languages, MessagesSquare, ShieldCheck, Target } from "lucide-react";
import Footer from "@/components/footer";
import { Faq } from "@/components/site/Faq";
import { InquiryForm } from "@/components/site/InquiryForm";
import ElcoActorLazy from "@/components/brand/ElcoActorLazy";
import { body, btnPrimary, btnSecondary, card, container, eyebrow, h1, h2, h3, lead, section, siteRoot } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { pageMetadata } from "@/lib/seo";
import { publicSupabase } from "@/lib/supabase/public";
import {
  ELIGIBILITY, FAQ, JOURNEY, OUTCOMES, STEPUP_DASHBOARD, WEEKS, earlyBirdActive, earlyBirdPrice, idr, type StepUpCohort, type StepUpPackage,
} from "@/lib/stepup/content";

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
    s.from("stepup_packages").select("code, name, tagline, price_idr, benefits, elco_pro_months, sort").order("sort"),
    s.from("stepup_cohorts").select("id, code, name, starts_on, ends_on, registration_opens_at, registration_closes_at, early_bird_ends_at, early_bird_percent, capacity, elite_cap, status").neq("status", "draft"),
  ]);
  const cfg = settings.data ?? { offer_public: false, registration_open: false, checkout_open: false, current_cohort_id: null };
  const cohort = ((cohorts.data ?? []) as StepUpCohort[]).find((c) => c.id === cfg.current_cohort_id) ?? null;
  return { cfg, packages: (packages.data ?? []) as StepUpPackage[], cohort };
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00+07:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
const fmtDeadline = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta", timeZoneName: "short" });

const WHY = [
  { icon: Languages, t: "Interviews happen in English", d: "Regional and international employers interview, write and meet in English. Confident answers matter as much as the CV." },
  { icon: FileText, t: "Your CV is read in seconds", d: "A clear one-page CV and LinkedIn profile in professional English decide whether you're invited at all." },
  { icon: Target, t: "Applying is a skill", d: "Choosing the right roles, tailoring each application and following up are learnable, and most students are never taught them." },
];

export default async function StepUpPage() {
  const { cfg, packages, cohort } = await loadOffer();
  const showOffer = cfg.offer_public && packages.length > 0;
  const eb = showOffer && earlyBirdActive(cohort);
  const regOpen = cfg.registration_open && cohort?.status === "open";
  const cta = regOpen ? { href: `${STEPUP_DASHBOARD}/register`, label: cohort ? `Join ${cohort.name}` : "Register now" } : { href: "#notify", label: "Get notified when registration opens" };
  const faqs = FAQ.filter((f) => showOffer || !/packages|early-bird/i.test(f.q));
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Course", name: "Step Up: English for Careers & Internship Readiness",
    description: metadata.description, provider: { "@type": "Organization", name: "IELSco", sameAs: "https://www.ielsco.com" }, inLanguage: "en",
    ...(cohort ? { hasCourseInstance: { "@type": "CourseInstance", courseMode: "online", startDate: cohort.starts_on, endDate: cohort.ends_on } } : {}),
  };

  return (
    <div className={cn(siteRoot, "min-h-screen overflow-x-hidden bg-white text-[#1A2534]")} data-testid="stepup-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {/* Hero: the actual outcome */}
      <section className="bg-white pb-[56px] pt-[40px] md:pb-[88px] md:pt-[72px]" aria-labelledby="hero">
        <div className={cn(container, "grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]")}>
          <div>
            <p className={eyebrow}>Step Up · English for Careers &amp; Internship Readiness</p>
            <h1 id="hero" className={cn(h1, "mt-4 max-w-[760px]")}>Build your English. Prepare your career. Apply with confidence.</h1>
            <p className={cn(lead, "mt-6 max-w-[640px]")}>
              A one-month online programme that ends with real applications: a clear career goal, a CV and LinkedIn profile in
              professional English, interview practice in English, and curated internship opportunities you apply to with our support.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={cta.href} className={btnPrimary} data-testid="stepup-hero-cta">{cta.label} <ArrowRight size={18} aria-hidden="true" /></Link>
              <a href="#journey" className={btnSecondary}>See the four weeks</a>
            </div>
            <p className="mt-5 text-[14px] text-[#2F4157]/65">
              {cohort && cfg.offer_public ? `${cohort.name}: ${fmtDay(cohort.starts_on)} to ${fmtDay(cohort.ends_on)} · online` : "First cohort in early 2027 · online · four weeks"}
              {eb && cohort?.early_bird_ends_at ? ` · early-bird price until ${fmtDeadline(cohort.early_bird_ends_at)}` : ""}
            </p>
          </div>
          <div className="flex justify-center lg:justify-end">
            <div className="relative flex h-[300px] w-full max-w-[420px] items-end justify-center overflow-hidden rounded-[28px] border border-[#E6E9EE] bg-[#F4F7FA]">
              <ElcoActorLazy pose="presenting" alt="Elco, the IELSco mascot, presenting" style={{ height: 250 }} />
            </div>
          </div>
        </div>
      </section>

      {/* What Step Up is + why English matters */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="why">
        <div className={container}>
          <p className={eyebrow}>Why Step Up</p>
          <h2 id="why" className={cn(h2, "mt-3 max-w-[720px]")}>Not another English course: a structured path from practice to applications</h2>
          <p className={cn(body, "mt-4 max-w-[720px]")}>Step Up combines English for Careers with internship readiness. English stays at the centre, and every week moves you closer to an application you can send.</p>
          <ul className="mt-10 grid gap-5 md:grid-cols-3">
            {WHY.map((w) => (
              <li key={w.t} className={cn(card, "p-6")}>
                <w.icon className="text-[#577E90]" size={26} aria-hidden="true" />
                <h3 className={cn(h3, "mt-4")}>{w.t}</h3>
                <p className={cn(body, "mt-2")}>{w.d}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Outcomes */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="outcomes">
        <div className={cn(container, "grid gap-10 lg:grid-cols-[1fr_1.2fr]")}>
          <div>
            <p className={eyebrow}>What you finish with</p>
            <h2 id="outcomes" className={cn(h2, "mt-3")}>Four weeks, five concrete results</h2>
          </div>
          <ul className="space-y-3">
            {OUTCOMES.map((o) => <li key={o} className="flex gap-3 text-[17px] text-[#2F4157]"><Check className="mt-1 shrink-0 text-[#2E6B4F]" size={20} aria-hidden="true" />{o}</li>)}
          </ul>
        </div>
      </section>

      {/* Weekly curriculum */}
      <section id="journey" className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="weeks">
        <div className={container}>
          <p className={eyebrow}>The programme</p>
          <h2 id="weeks" className={cn(h2, "mt-3")}>One month, four stages</h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {WEEKS.map((w) => (
              <li key={w.n} className={cn(card, "flex flex-col p-6")}>
                <span className="text-[14px] font-bold text-[#577E90]">Week {w.n}</span>
                <h3 className={cn(h3, "mt-1")}>{w.title}</h3>
                <ul className="mt-3 flex-1 space-y-1.5 text-[15px] text-[#2F4157]/85">{w.learn.map((l) => <li key={l}>· {l}</li>)}</ul>
                <p className="mt-4 rounded-xl bg-[#F4F7FA] px-3 py-2 text-[14px] text-[#2F4157]"><span className="font-semibold">Task: </span>{w.task}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Opportunity pathway and honest commitment */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="pathway">
        <div className={cn(container, "grid gap-10 lg:grid-cols-2")}>
          <div>
            <p className={eyebrow}>Internship pathway</p>
            <h2 id="pathway" className={cn(h2, "mt-3")}>Curated opportunities and application support</h2>
            <ul className="mt-6 space-y-4">
              {[
                { icon: BadgeCheck, t: "Only verified opportunities", d: "Roles from employers who agreed to receive Step Up candidates, and open vacancies checked on the employer's own site. Never a lead presented as a vacancy." },
                { icon: Briefcase, t: "One tracker for everything", d: "Save, apply and follow each application, interview and offer in your Step Up dashboard." },
                { icon: MessagesSquare, t: "Support while you apply", d: "Feedback on your materials and interview practice, with more personal support in the higher packages." },
              ].map((x) => (
                <li key={x.t} className="flex gap-4"><x.icon className="mt-1 shrink-0 text-[#577E90]" size={22} aria-hidden="true" />
                  <div><p className="font-semibold text-[#1A2534]">{x.t}</p><p className={cn(body, "mt-1")}>{x.d}</p></div></li>
              ))}
            </ul>
          </div>
          <div className={cn(card, "self-start border-[#CFE0EA] bg-[#F6FAFC] p-6")} data-testid="stepup-no-guarantee">
            <ShieldCheck className="text-[#2F4157]" size={26} aria-hidden="true" />
            <h3 className={cn(h3, "mt-3")}>What we promise, and what we can&apos;t</h3>
            <p className={cn(body, "mt-2")}>We promise structured preparation, curated access to verified opportunities, application support and reasonable placement assistance.</p>
            <p className={cn(body, "mt-2")}>We don&apos;t guarantee an internship, a job or a salary: employers make their own decisions, and some opportunities may not match every preference you give us.</p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="how">
        <div className={container}>
          <p className={eyebrow}>How it works</p>
          <h2 id="how" className={cn(h2, "mt-3")}>From registration to your first applications</h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-4">
            {JOURNEY.map(([t, d], i) => (
              <li key={t} className={cn(card, "p-6")}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2F4157] text-[15px] font-bold text-white">{i + 1}</span>
                <h3 className={cn(h3, "mt-4")}>{t}</h3>
                <p className={cn(body, "mt-2")}>{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Packages (only once the Founder publishes the offer) */}
      {showOffer && (
        <section id="packages" className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="pk">
          <div className={container}>
            <p className={eyebrow}>Packages</p>
            <h2 id="pk" className={cn(h2, "mt-3")}>Choose your level of support</h2>
            {eb && cohort?.early_bird_ends_at && (
              <p className="mt-4 inline-flex rounded-full bg-[#FDF3E3] px-4 py-1.5 text-[15px] font-semibold text-[#8A5A00]" data-testid="stepup-early-bird">
                Early-bird price: {cohort.early_bird_percent}% off until {fmtDeadline(cohort.early_bird_ends_at)}
              </p>
            )}
            <ul className="mt-10 grid gap-5 lg:grid-cols-3">
              {packages.map((p) => (
                <li key={p.code} className={cn(card, "flex flex-col p-6", p.code === "professional" && "border-[#2F4157] shadow-[0_12px_32px_rgba(47,65,87,0.12)]")} data-testid={`stepup-package-${p.code}`}>
                  <p className="text-[14px] font-semibold text-[#577E90]">{p.tagline}</p>
                  <h3 className={cn(h3, "mt-1 text-[24px]")}>{p.name}</h3>
                  <p className="mt-3">
                    {eb && cohort ? (<><span className="text-[30px] font-extrabold text-[#1A2534]">{idr(earlyBirdPrice(p.price_idr, cohort.early_bird_percent))}</span>{" "}
                      <span className="text-[16px] text-[#2F4157]/55 line-through">{idr(p.price_idr)}</span></>)
                      : <span className="text-[30px] font-extrabold text-[#1A2534]">{idr(p.price_idr)}</span>}
                  </p>
                  <p className="text-[13px] text-[#2F4157]/60">one-time, for the whole cohort</p>
                  <ul className="mt-5 flex-1 space-y-2">{p.benefits.map((b) => <li key={b} className="flex gap-2 text-[15px] text-[#2F4157]"><Check className="mt-0.5 shrink-0 text-[#2E6B4F]" size={18} aria-hidden="true" />{b}</li>)}</ul>
                  {regOpen && <Link href={`${STEPUP_DASHBOARD}/register?package=${p.code}`} className={cn(p.code === "professional" ? btnPrimary : btnSecondary, "mt-6")}>Choose {p.name}</Link>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Eligibility */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="who">
        <div className={cn(container, "grid gap-10 lg:grid-cols-2")}>
          <div>
            <p className={eyebrow}>Who it&apos;s for</p>
            <h2 id="who" className={cn(h2, "mt-3")}>Eligibility</h2>
            <ul className="mt-6 space-y-3">{ELIGIBILITY.map((e) => <li key={e} className="flex gap-3 text-[16px] text-[#2F4157]"><Check className="mt-0.5 shrink-0 text-[#577E90]" size={20} aria-hidden="true" />{e}</li>)}</ul>
          </div>
          {/* Register or get notified */}
          <div id="notify" className={cn(card, "scroll-mt-24 p-6")}>
            <CalendarDays className="text-[#577E90]" size={26} aria-hidden="true" />
            {regOpen ? (
              <>
                <h3 className={cn(h3, "mt-3")}>Registration is open</h3>
                <p className={cn(body, "mt-2")}>It takes about 10 minutes and saves as you go. You choose your package and pay at the end.</p>
                <Link href={`${STEPUP_DASHBOARD}/register`} className={cn(btnPrimary, "mt-5")}>Start registration <ArrowRight size={18} aria-hidden="true" /></Link>
              </>
            ) : (
              <>
                <h3 className={cn(h3, "mt-3")}>Registration opens in early 2027</h3>
                <p className={cn(body, "mb-5 mt-2")}>Leave your email and we&apos;ll tell you when registration and the early-bird price open.</p>
                <InquiryForm kind="step_up" fields={["organization", "topic"]} labels={{ organization: "University or organisation (optional)", topic: "Industry you're interested in" }}
                  topics={["Technology", "Business", "Marketing", "Finance", "Education", "Hospitality", "Human Resources", "Operations", "Creative industries", "Other"].map((x) => ({ value: x, label: x }))}
                  submitLabel="Notify me" successTitle="You're on the list" successText="We'll email you when Step Up registration opens." />
              </>
            )}
          </div>
        </div>
      </section>

      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="faq">
        <div className={cn(container, "max-w-[860px]")}>
          <h2 id="faq" className={h2}>Questions</h2>
          <Faq className="mt-8" items={faqs} />
        </div>
      </section>
      <Footer />
    </div>
  );
}
