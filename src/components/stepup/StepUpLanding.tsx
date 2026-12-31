// Step Up programme story, shared by the public page (/step-up) and the member dashboard for people who haven't
// registered (/dashboard/step-up), so nobody ever lands on an empty programme page.
// Source of truth: lib/stepup/content.ts (curriculum, outcomes, eligibility, FAQ) and the database offer
// (stepup_settings / stepup_packages / stepup_cohorts). Prices appear only once the Founder publishes the offer
// (offer_public, SU-DEC-004 and SU-DEC-006); until then the page says prices are being confirmed.
// No guaranteed placement, job or salary (SU-DEC-003).
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, BadgeCheck, Briefcase, CalendarDays, Check, Compass, FileText, Languages, MessagesSquare, Mic, Rocket, ShieldCheck, Target, Users,
} from "lucide-react";
import ElcoActorLazy from "@/components/brand/ElcoActorLazy";
import { Faq } from "@/components/site/Faq";
import { InquiryForm } from "@/components/site/InquiryForm";
import { body, btnPrimary, btnSecondary, card, eyebrow, h2, h3, lead } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import {
  ELIGIBILITY, FAQ, GUARANTEE, GUARANTEE_TERMS_PATH, JOURNEY, LEARN, OUTCOMES, STEPUP_DASHBOARD, WEEKS, earlyBirdActive, earlyBirdPrice, idr, type StepUpCohort, type StepUpPackage,
} from "@/lib/stepup/content";

export type StepUpOffer = {
  cfg: { offer_public: boolean; registration_open: boolean; checkout_open?: boolean };
  packages: StepUpPackage[];
  cohort: StepUpCohort | null;
};

const LEARN_ICON = { english: Languages, goals: Compass, workplace: Users, cv: FileText, interview: Mic, readiness: Rocket } as const;
const fmtDay = (d: string) => new Date(`${d}T00:00:00+07:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
const fmtDeadline = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta", timeZoneName: "short" });

/** Sections share one rhythm: generous on the public site, tighter inside the dashboard. */
function Block({ id, label, children, tone = "white", dense }: { id?: string; label: string; children: React.ReactNode; tone?: "white" | "tint"; dense?: boolean }) {
  return (
    <section id={id} aria-label={label} className={cn("scroll-mt-24", dense ? "py-12 md:py-14" : "py-16 md:py-24", tone === "tint" ? "bg-[#F6F8FB]" : "bg-white",
      dense && tone === "tint" && "rounded-[28px] px-5 md:px-10")}>
      {children}
    </section>
  );
}

export function StepUpLanding({ offer, mode, wrap = (n) => n }: { offer: StepUpOffer; mode: "public" | "dashboard"; wrap?: (n: React.ReactNode) => React.ReactNode }) {
  const { cfg, packages, cohort } = offer;
  const dense = mode === "dashboard";
  const showPrices = cfg.offer_public && packages.length > 0;
  const eb = showPrices && earlyBirdActive(cohort);
  const regOpen = cfg.registration_open && cohort?.status === "open";
  const register = regOpen ? { href: `${STEPUP_DASHBOARD}/register`, label: cohort ? `Register for ${cohort.name}` : "Register for Step Up" }
    : { href: "#notify", label: "Get notified when registration opens" };
  const opensOn = cfg.offer_public && cohort?.registration_opens_at && Date.parse(cohort.registration_opens_at) > Date.now()
    ? new Date(cohort.registration_opens_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }) : null;
  const guarantee = showPrices ? packages.find((p) => p.code === "guarantee") : undefined;
  const faqs = FAQ.filter((f) => showPrices || !/packages|early-bird/i.test(f.q)).map((f) =>
    guarantee && f.q === "Will I get an internship?"
      ? { q: f.q, a: `Only the Guarantee Track includes a guarantee, and only for its ${GUARANTEE.slots} top performers. Every other participant gets preparation and support, but employers decide who they hire.` }
      : f);
  const W = (n: React.ReactNode) => wrap(n);

  return (
    <div data-testid="stepup-landing">
      {/* Hero: what it is, for whom, and the next step, with the team's own photo and Elco in professional dress */}
      <section aria-labelledby="su-hero" className={cn("bg-white", dense ? "pb-10" : "pb-14 pt-10 md:pb-20 md:pt-16")}>
        {W(
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
            <div>
              <p className={eyebrow}>Step Up · English for Careers &amp; Internship Readiness</p>
              <h1 id="su-hero" className={cn("mt-4 font-extrabold leading-[1.08] tracking-[-0.02em] text-[#1A2534]", dense ? "text-[32px] sm:text-[40px] xl:text-[46px]" : "text-[36px] sm:text-[46px] lg:text-[54px]")}>
                {guarantee
                  ? <>Get a guaranteed paid remote internship.<sup className="text-[0.5em] text-[#C98A1B]">*</sup></>
                  : <>Build your career confidence. Prepare for real opportunities.</>}
              </h1>
              {guarantee && (
                <p className="mt-4 inline-block rounded-2xl bg-[#FFF3D9] px-4 py-2 text-[17px] font-bold text-[#6B4500]" data-testid="stepup-hero-guarantee">
                  Top {GUARANTEE.slots} performers · SGD {GUARANTEE.payMinSgd} to {GUARANTEE.payMaxSgd} a month · {GUARANTEE.placed} placed in our last two batches
                </p>
              )}
              <p className={cn(lead, "mt-5 max-w-[620px]")}>
                A one-month career readiness programme that combines practical English, professional development and guided
                preparation for internship applications.
              </p>
              {guarantee && (
                <p className="mt-2 text-[12px] text-[#2F4157]/60">*Guarantee Track only, for top performers. <Link href={GUARANTEE_TERMS_PATH} className="underline">Terms apply</Link>.</p>
              )}
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link href={register.href} className={cn(btnPrimary, "sm:whitespace-nowrap")} data-testid="stepup-hero-cta">{register.label} <ArrowRight size={18} aria-hidden="true" /></Link>
                <a href="#journey" className={cn(btnSecondary, "whitespace-nowrap")}>Explore the programme</a>
              </div>
              <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-[#2F4157]/75">
                <li className="flex items-center gap-2"><CalendarDays size={16} className="text-[#577E90]" aria-hidden="true" />
                  {cohort && cfg.offer_public ? `${fmtDay(cohort.starts_on)} to ${fmtDay(cohort.ends_on)}` : "Four weeks · first cohort in early 2027"}</li>
                <li className="flex items-center gap-2"><Briefcase size={16} className="text-[#577E90]" aria-hidden="true" /> Online, 4 to 6 hours a week</li>
                <li className="flex items-center gap-2"><ShieldCheck size={16} className="text-[#577E90]" aria-hidden="true" /> Verified opportunities only</li>
              </ul>
            </div>
            <div className="relative">
              <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] bg-[#EEF2F6]">
                <Image src="/images/site/team-campus-visit.webp" alt="IELSco team members at a university visit" fill priority={mode === "public"}
                  sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
              </div>
              <div className="absolute -bottom-6 left-4 right-4 flex items-center gap-3 rounded-[20px] border border-[#E6E9EE] bg-white/95 p-3 pr-5 shadow-[0_16px_40px_rgba(26,37,52,0.12)] backdrop-blur sm:left-6 sm:right-auto sm:max-w-[360px]">
                <div className="flex h-[96px] w-[88px] shrink-0 items-end justify-center overflow-hidden rounded-[16px] bg-[#EEF3F6]">
                  <ElcoActorLazy pose="professional" alt="Elco in a suit and glasses, your career companion" style={{ height: 92 }} />
                </div>
                <p className="text-[14px] leading-snug text-[#2F4157]"><span className="block font-bold text-[#1A2534]">Practise with Elco AI</span>
                  Interview and workplace English practice between live sessions.</p>
              </div>
            </div>
          </div>,
        )}
      </section>

      {/* Overview */}
      <Block label="What Step Up is" tone="tint" dense={dense}>
        {W(
          <div className="grid gap-8">
            <div className="max-w-[760px]">
              <p className={eyebrow}>Programme overview</p>
              <h2 className={cn(h2, "mt-3")}>A structured path from practice to applications</h2>
              <p className={cn(body, "mt-4")}>Step Up is IELSco&apos;s career programme for students and fresh graduates. English stays at the centre, and every week ends with a task that moves you closer to an application you can actually send.</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[
                { icon: Languages, t: "Interviews happen in English", d: "Regional and international employers interview, write and meet in English." },
                { icon: FileText, t: "Your CV is read in seconds", d: "A clear CV and LinkedIn profile decide whether you're invited at all." },
                { icon: Target, t: "Applying is a skill", d: "Choosing roles, tailoring applications and following up can all be learned." },
              ].map((w) => (
                <li key={w.t} className={cn(card, "p-5")}>
                  <w.icon className="text-[#577E90]" size={22} aria-hidden="true" />
                  <h3 className="mt-3 text-[17px] font-bold text-[#1A2534]">{w.t}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-[#2F4157]/75">{w.d}</p>
                </li>
              ))}
            </ul>
          </div>,
        )}
      </Block>

      {/* What you'll learn */}
      <Block id="learn" label="What you'll learn" dense={dense}>
        {W(
          <>
            <p className={eyebrow}>What you&apos;ll learn</p>
            <h2 className={cn(h2, "mt-3 max-w-[720px]")}>Six skills employers look for in an intern</h2>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {LEARN.map((l) => {
                const Icon = LEARN_ICON[l.key];
                return (
                  <li key={l.key} className={cn(card, "flex flex-col p-6")}>
                    <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#EEF3F6] text-[#2F4157]"><Icon size={20} aria-hidden="true" /></span>
                    <h3 className={cn(h3, "mt-4")}>{l.t}</h3>
                    <p className={cn(body, "mt-2 flex-1")}>{l.d}</p>
                    <p className="mt-4 text-[13px] font-semibold uppercase tracking-[0.1em] text-[#577E90]">{l.weeks}</p>
                  </li>
                );
              })}
            </ul>
          </>,
        )}
      </Block>

      {/* Four-week journey: a timeline */}
      <Block id="journey" label="The four-week journey" tone="tint" dense={dense}>
        {W(
          <>
            <p className={eyebrow}>The four-week journey</p>
            <h2 className={cn(h2, "mt-3")}>One month, four stages</h2>
            <ol className="relative mt-10 grid gap-5 lg:grid-cols-4">
              <span aria-hidden="true" className="absolute left-[22px] top-6 hidden h-[2px] w-[calc(100%-44px)] bg-[#D5DEE6] lg:block" />
              {WEEKS.map((w) => (
                <li key={w.n} className="relative">
                  <span className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full bg-[#2F4157] text-[15px] font-bold text-white ring-4 ring-[#F6F8FB]">{w.n}</span>
                  <div className={cn(card, "mt-4 p-5")}>
                    <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[#577E90]">Week {w.n}</p>
                    <h3 className="mt-1 text-[18px] font-bold leading-snug text-[#1A2534]">{w.title}</h3>
                    <ul className="mt-3 space-y-1.5 text-[15px] text-[#2F4157]/80">{w.learn.map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-1 shrink-0 text-[#577E90]" aria-hidden="true" />{x}</li>)}</ul>
                    <p className="mt-4 rounded-xl bg-[#F4F7FA] px-3 py-2 text-[14px] text-[#2F4157]"><span className="font-semibold">Task: </span>{w.task}</p>
                  </div>
                </li>
              ))}
            </ol>
          </>,
        )}
      </Block>

      {/* Outcomes and the honest promise */}
      <Block label="What you finish with" dense={dense}>
        {W(
          <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className={eyebrow}>What you finish with</p>
              <h2 className={cn(h2, "mt-3")}>Concrete results, not just a certificate</h2>
              <ul className="mt-6 space-y-3">
                {OUTCOMES.map((o) => <li key={o} className="flex gap-3 text-[17px] text-[#2F4157]"><BadgeCheck className="mt-0.5 shrink-0 text-[#2E6B4F]" size={21} aria-hidden="true" />{o}</li>)}
              </ul>
              <ul className="mt-8 space-y-4">
                {[
                  { icon: BadgeCheck, t: "Only verified opportunities", d: "Roles from employers who agreed to receive Step Up candidates, and open vacancies checked on the employer's own site." },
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
              <p className={cn(body, "mt-2")}>{guarantee
                ? <>Only the Guarantee Track guarantees a placement, for its {GUARANTEE.slots} top performers, under <Link href={GUARANTEE_TERMS_PATH} className="font-semibold underline">written terms</Link>. No other package guarantees an internship, a job or a salary.</>
                : <>We don&apos;t guarantee an internship, a job or a salary: employers make their own decisions, and some opportunities may not match every preference you give us.</>}</p>
            </div>
          </div>,
        )}
      </Block>

      {/* Packages */}
      <Block id="packages" label="Packages" tone="tint" dense={dense}>
        {W(
          <>
            <p className={eyebrow}>Packages</p>
            <h2 className={cn(h2, "mt-3")}>Choose your level of support</h2>
            {eb && cohort?.early_bird_ends_at && (
              <p className="mt-4 inline-flex rounded-full bg-[#FDF3E3] px-4 py-1.5 text-[15px] font-semibold text-[#8A5A00]" data-testid="stepup-early-bird">
                Early-bird price: {cohort.early_bird_percent}% off until {fmtDeadline(cohort.early_bird_ends_at)}
              </p>
            )}
            {guarantee && (
              <div className="relative mt-10 overflow-hidden rounded-[28px] border-2 border-[#F2B441] bg-[#1A2534] p-6 text-white shadow-[0_20px_48px_rgba(26,37,52,0.28)] md:p-9" data-testid="stepup-package-guarantee">
                <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
                  <div>
                    <p className="inline-block rounded-full bg-[#F2B441] px-3 py-1 text-[13px] font-extrabold uppercase tracking-[0.08em] text-[#1A2534]">Internship guarantee*</p>
                    <h3 className="mt-4 text-[28px] font-extrabold leading-tight md:text-[34px]">{guarantee.name}</h3>
                    <p className="mt-2 text-[16px] text-white/80">{GUARANTEE.slots} paid remote internships for top performers. Pay is SGD {GUARANTEE.payMinSgd} to {GUARANTEE.payMaxSgd} a month.</p>
                    <p className="mt-5">
                      {eb && cohort ? (<><span className="text-[42px] font-extrabold text-[#FFD27A]">{idr(earlyBirdPrice(guarantee.price_idr, cohort.early_bird_percent))}</span>{" "}
                        <span className="text-[18px] text-white/55 line-through">{idr(guarantee.price_idr)}</span></>)
                        : <span className="text-[42px] font-extrabold text-[#FFD27A]">{idr(guarantee.price_idr)}</span>}
                    </p>
                    <p className="text-[13px] text-white/60">one-time, for the whole cohort</p>
                    {regOpen && <Link href={`${STEPUP_DASHBOARD}/register?package=guarantee`} className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#F2B441] px-6 py-3 text-[16px] font-bold text-[#1A2534] hover:bg-[#FFC65C]">Choose Guarantee Track <ArrowRight size={18} aria-hidden="true" /></Link>}
                  </div>
                  <div>
                    <ul className="space-y-3">{guarantee.benefits.map((b) => <li key={b} className="flex gap-3 text-[16px]"><Check className="mt-0.5 shrink-0 text-[#FFD27A]" size={20} aria-hidden="true" />{b}</li>)}</ul>
                    <p className="mt-6 text-[12px] leading-relaxed text-white/60">
                      *For the {GUARANTEE.slots} top performers. {GUARANTEE.placed} participants from our previous two batches received internships. Not placed? Everything you paid above the {idr(GUARANTEE.courseFee)} course fee is refunded.{" "}
                      <Link href={GUARANTEE_TERMS_PATH} className="underline">Terms apply</Link>.
                    </p>
                  </div>
                </div>
              </div>
            )}
            {showPrices ? (
              <ul className="mt-10 grid gap-5 lg:grid-cols-3">
                {packages.filter((p) => p.code !== "guarantee").map((p) => (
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
            ) : (<>
              <p className={cn(body, "mt-3 max-w-[720px]")}>Three levels of support are planned. The structure below is the current proposal; final benefits and prices are confirmed when registration opens.</p>
              <div className="mt-8 grid min-w-0 gap-5" data-testid="stepup-packages-pending">
                <ul className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {[
                    ["Starter", "Live core sessions, materials, community, templates and the opportunity board."],
                    ["Professional", "Adds workshops, CV and LinkedIn review, a group mock interview and a matched shortlist."],
                    ["Elite", "Adds one-to-one consultation and mock interview, personalised matching and support after the programme."],
                  ].map(([n, d]) => (
                    <li key={n} className={cn(card, "p-6")}><h3 className="text-[20px] font-bold text-[#1A2534]">{n}</h3><p className="mt-2 text-[15px] leading-relaxed text-[#2F4157]/75">{d}</p></li>
                  ))}
                </ul>
                <div className={cn(card, "flex min-w-0 flex-col gap-4 p-6 xl:flex-row xl:items-center xl:justify-between")}>
                  <div><p className="font-semibold text-[#1A2534]">Prices are being confirmed</p>
                  <p className={cn(body, "mt-1")}>Final prices and package details are published when registration opens, together with an early-bird price for the first registrants.</p></div>
                  <a href="#notify" className={cn(btnSecondary, "self-start xl:shrink-0 xl:self-auto")}>Notify me when prices are out</a>
                </div>
              </div>
            </>)}
          </>,
        )}
      </Block>

      {/* Who should join + how it works + register */}
      <Block label="Who should join" dense={dense}>
        {W(
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <p className={eyebrow}>Who should join</p>
              <h2 className={cn(h2, "mt-3")}>Made for students and fresh graduates</h2>
              <ul className="mt-6 space-y-3">{ELIGIBILITY.map((e) => <li key={e} className="flex gap-3 text-[16px] text-[#2F4157]"><Check className="mt-0.5 shrink-0 text-[#577E90]" size={20} aria-hidden="true" />{e}</li>)}</ul>
              <h3 className={cn(h3, "mt-10")}>How it works</h3>
              <ol className="mt-4 space-y-4">
                {JOURNEY.map(([t, d], i) => (
                  <li key={t} className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF3F6] text-[14px] font-bold text-[#2F4157]">{i + 1}</span>
                    <div><p className="font-semibold text-[#1A2534]">{t}</p><p className={cn(body, "mt-0.5")}>{d}</p></div>
                  </li>
                ))}
              </ol>
            </div>
            <div id="notify" className={cn(card, "scroll-mt-24 self-start p-6 md:p-8")}>
              <CalendarDays className="text-[#577E90]" size={26} aria-hidden="true" />
              {regOpen ? (
                <>
                  <h3 className={cn(h3, "mt-3")}>Registration is open</h3>
                  <p className={cn(body, "mt-2")}>It takes about 10 minutes and saves as you go. You choose your package and pay at the end.</p>
                  <Link href={`${STEPUP_DASHBOARD}/register`} className={cn(btnPrimary, "mt-5")}>Register for Step Up <ArrowRight size={18} aria-hidden="true" /></Link>
                </>
              ) : (
                <>
                  <h3 className={cn(h3, "mt-3")}>{opensOn ? `Registration opens on ${opensOn}` : "Registration opens soon"}</h3>
                  <p className={cn(body, "mb-5 mt-2")}>Leave your email and we&apos;ll tell you when registration opens{eb ? ", in time for the early-bird price" : ""}.</p>
                  <InquiryForm kind="step_up" fields={["organization", "topic"]} labels={{ organization: "University or organisation (optional)", topic: "Industry you're interested in" }}
                    topics={["Technology", "Business", "Marketing", "Finance", "Education", "Hospitality", "Human Resources", "Operations", "Creative industries", "Other"].map((x) => ({ value: x, label: x }))}
                    submitLabel="Notify me" successTitle="You're on the list" successText="We'll email you when Step Up registration opens." />
                </>
              )}
            </div>
          </div>,
        )}
      </Block>

      {/* FAQ */}
      <Block label="Questions" tone="tint" dense={dense}>
        {W(
          <div className="mx-auto max-w-[860px]">
            <p className={eyebrow}>FAQ</p>
            <h2 className={cn(h2, "mt-3")}>Questions</h2>
            <Faq className="mt-8" items={faqs} />
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link href={register.href} className={btnPrimary}>{register.label} <ArrowRight size={18} aria-hidden="true" /></Link>
              <a href="#packages" className={btnSecondary}>Compare packages</a>
            </div>
          </div>,
        )}
      </Block>
    </div>
  );
}
