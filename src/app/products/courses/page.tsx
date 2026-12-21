import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Minus, Plus } from "lucide-react";
import Footer from "@/components/footer";
import { Faq } from "@/components/site/Faq";
import { body, btnAccent, btnPrimary, btnSecondary, card, container, eyebrow, h1, h2, h3, lead, section, siteRoot, textLink } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { pageMetadata } from "@/lib/seo";
import { ELCO_MASCOT, elcoHref } from "@/lib/elco";
import { MENTOR_FULL_TITLE, MENTOR_TITLE } from "@/components/tutoring/packages";
import { courseGateway } from "@/lib/payments/gateway";
import { COMPARISON_ROWS, PACKAGES, PUBLIC_SESSIONS_PER_MONTH, helpMeChooseUrl } from "@/components/courses/products";
import { LEVELS, LEVEL_NAME, TRANSITIONS } from "@/components/courses/cefr";
import { LevelFinder } from "@/components/courses/LevelFinder";

export const metadata: Metadata = pageMetadata({
  title: "Elcourse: Live English Classes (A1–C1) | IELSco",
  description: "Elcourse is IELSco's live online English course: classes by CEFR level (A1 to C1), daily practice with Elco AI and the IELS Circle community. Collective Rp199,000, Studio Rp399,000, One Rp549,000 a month.",
  path: "/products/courses",
});

// Narrative: 1 the learner's problem, 2 why the usual way fails, 3 how Elcourse works, 4 CEFR levels, 5 packages,
// 6 the learning experience and community, 7 the mentor (real credentials only; no invented testimonials or numbers),
// 8 how registration works, FAQ, final CTA. Package facts come from src/components/courses/products.ts.

const PAINS = [
  { t: "Years of English, still hard to speak", d: "School taught you grammar for tests. You never had enough time actually speaking." },
  { t: "You understand, then freeze", d: "You follow a video or a meeting. When it's your turn, the words don't come out fast enough." },
  { t: "Hard to keep going alone", d: "Apps and videos are easy to start and easy to stop. Nobody notices when you skip a week." },
  { t: "AI helps, but can't hold you to it", d: "AI corrects your sentences any time. It can't see why you hesitate, or keep you coming back." },
];

const USUAL_VS = [
  { usual: "Grammar first, speaking later (or never)", ours: "You speak in every class, at your level, from week one" },
  { usual: "One class for everyone, whatever their level", ours: "Groups by CEFR level, so the class fits where you are" },
  { usual: "Practice only during class time", ours: "Elco AI for daily practice between classes" },
  { usual: "Learning alone, quitting quietly", ours: "A tutor, classmates and IELS Circle who expect you back" },
];

const WEEK = [
  { n: "01", t: "Learn in a live class", d: "A tutor teaches a structured lesson for your CEFR level, with speaking in every session." },
  { n: "02", t: "Practise with Elco AI", d: "Speaking, writing, grammar and vocabulary practice with instant feedback, whenever you have 10 minutes." },
  { n: "03", t: "Speak with real people", d: "IELS Circle gives you a community of learners to talk with, so English becomes something you use." },
  { n: "04", t: "Get feedback, stay on track", d: "Your tutor tracks attendance and progress. Studio and One add closer feedback and a personal plan." },
];

const STEPS = [
  ["Find your level", "Pick the description that sounds like you, or take the free 20-question placement check."],
  ["Choose a package", "Collective, Studio or One. All three include the same 8 public classes a month."],
  ["Register", "Tell us your goal, the skill to improve and your preferred times. Choose an open class for your level."],
  ["Pay and start", "Pay securely with Midtrans. Your classes, schedule and Elco AI appear in My Courses once the payment is confirmed."],
];

const FAQS: { q: string; a: string }[] = [
  { q: "Do Studio and One include the public group classes?", a: `Yes. Every package includes the same ${PUBLIC_SESSIONS_PER_MONTH} public group class sessions a month. Studio adds 4 semi-private sessions in a group of 3 to 5. One adds 4 private 1-on-1 sessions with a mentor. The extra sessions are on top of the public classes, never instead of them.` },
  { q: "What is CEFR?", a: "The Common European Framework of Reference for Languages. It describes English ability in six levels, from A1 (beginner) to C2 (mastery). It is used by schools, universities and employers around the world, and by tests such as IELTS. Elcourse teaches from A1 to C1." },
  { q: "I want IELTS, TOEFL or business English. Is there a separate course?", a: "No. Everyone learns through the same CEFR levels, because test scores and work English both depend on your general level. Tell us your purpose when you register: your tutor uses it in feedback, and One sessions can focus on it. Elco AI also has IELTS, TOEFL ITP and TOEIC practice." },
  { q: "How do I know my level?", a: "Pick the description on this page that sounds most like you, or take the free placement check during registration (20 questions, about 8 minutes). It gives a starting recommendation, not a certificate. Your tutor confirms your level in the first classes and can move you if needed." },
  { q: "Do unused One private sessions expire?", a: "No. Each paid One month adds 4 private sessions, and any you haven't used stay bookable until you use them, even after the month ends." },
  { q: "How big are the classes?", a: "Public classes have up to 20 students. Studio's semi-private groups have 3 to 5. One is just you and your mentor." },
  { q: "When are the classes?", a: "Public classes meet 8 times a month: Thursday 19:00 and Saturday 14:00 WIB (UTC+7), for every CEFR level. Studio's semi-private sessions are booked around your group: each member marks the hours they're free and your tutor books the times most of you can make. One's private sessions are booked around you: pick any hours that suit you and your mentor confirms." },
  { q: "How do I pay?", a: "Online through Midtrans: bank transfer (virtual account), QRIS, e-wallets and cards, depending on what Midtrans shows at checkout. Your payment is confirmed automatically and your receipt appears in My Courses." },
  { q: "How do monthly renewals work?", a: "Each payment covers one month. Before it ends you get a reminder in My Courses, and your next month starts when the current one ends, so you keep your place. There is no automatic card charge." },
  { q: "Is Elco AI included?", a: "Yes. In Collective and Studio, Elco AI is included while your month is active. One includes 1 month of Elco AI. The IELSco team activates it after your payment is confirmed." },
  { q: "Is IELS Circle included?", a: "Yes, in all three packages, for the month you have paid for." },
  { q: "Can I change package later?", a: "Yes. You can move to Studio or One for your next month from My Courses. Message the team if you want to change in the middle of a month." },
  { q: "Do you guarantee a score or level?", a: "No. We teach, practise with you and give feedback. Progress depends on your attendance and practice." },
];

// Structured data so search engines read the product name "Elcourse: Live English Classes (A1–C1)" (Founder decision OD-0050, 21 Dec 2026).
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Course",
  name: "Elcourse: Live English Classes (A1–C1)",
  alternateName: ["Elcourse", "Elcourse by IELSco", "IELSco English course"],
  description: "Live online English classes by CEFR level from A1 to C1, with daily practice in Elco AI and the IELS Circle community.",
  url: "https://www.ielsco.com/products/courses",
  inLanguage: "en",
  educationalLevel: "CEFR A1–C1",
  provider: { "@type": "Organization", name: "IELSco", sameAs: "https://www.ielsco.com" },
  hasCourseInstance: { "@type": "CourseInstance", courseMode: "online" },
};

export default function CoursesPage() {
  const online = courseGateway().gateway?.env === "production";
  return (
    <div className={cn(siteRoot, "min-h-screen overflow-x-hidden bg-white text-[#1A2534]")} data-testid="courses-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {/* 1. The learner's problem */}
      <section className="bg-white pb-[56px] pt-[40px] md:pb-[88px] md:pt-[72px]" aria-labelledby="hero">
        <div className={cn(container, "grid items-center gap-12 lg:grid-cols-[1.2fr_1fr]")}>
          <div>
            <p className={eyebrow}>Elcourse: Live English Classes (A1–C1)</p>
            <h1 id="hero" className={cn(h1, "mt-4 max-w-[760px]")}>Years of English, still hard to speak?</h1>
            <p className={cn(lead, "mt-6 max-w-[620px]")}>
              Most people don&apos;t need more grammar. They need regular speaking, at the right level, with people who notice
              when they stop. Elcourse gives you live classes by CEFR level, Elco AI for daily practice and the IELS Circle community.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="#levels" className={btnPrimary} data-testid="hero-primary-cta">Find your level</a>
              <a href="#packages" className={btnSecondary}>See packages</a>
            </div>
            <p className="mt-5 text-[14px] text-[#2F4157]/65">8 live classes a month · Thu 19:00 + Sat 14:00 WIB · from Rp199,000 · online</p>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] bg-[#EEF2F7]">
            <Image src="/images/site/online-session.webp" alt="An IELSco online English session" fill sizes="(min-width: 1024px) 480px, 92vw" className="object-cover" priority />
          </div>
        </div>
      </section>

      <section id="why" className="scroll-mt-20 border-t border-[#E6E9EE] bg-[#F8FAFC] py-[64px] md:py-[96px]" aria-labelledby="why-h">
        <div className={container}>
          <p className={eyebrow}>Sound familiar?</p>
          <h2 id="why-h" className={cn(h2, "mt-3 max-w-[720px]")}>Four reasons English stops improving</h2>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PAINS.map((p) => (
              <li key={p.t} className={cn(card, "p-6")}>
                <p className="text-[18px] font-bold leading-snug text-[#1A2534]">{p.t}</p>
                <p className={cn(body, "mt-2 text-[15px]")}>{p.d}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 2. Why the usual way fails → 3. how Elcourse works */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="usual-h">
        <div className={cn(container, "grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16")}>
          <div>
            <p className={eyebrow}>Why it happens</p>
            <h2 id="usual-h" className={cn(h2, "mt-3")}>Most courses teach English. Few make you use it.</h2>
            <p className={cn(lead, "mt-4")}>
              Progress comes from speaking often, at a level that stretches you, with feedback and people who keep you going.
              Elcourse is built around those four things.
            </p>
          </div>
          <div className="overflow-hidden rounded-[20px] border border-[#E6E9EE]" data-testid="usual-vs">
            <div className="grid grid-cols-2 border-b border-[#E6E9EE] bg-[#F8FAFC] text-[13px] font-semibold uppercase tracking-[0.12em]">
              <p className="px-5 py-3 text-[#2F4157]/60">The usual way</p><p className="px-5 py-3 text-[#2D7A58]">With Elcourse</p>
            </div>
            {USUAL_VS.map((r) => (
              <div key={r.usual} className="grid grid-cols-2 border-b border-[#E6E9EE] last:border-0">
                <p className="flex gap-2.5 px-5 py-4 text-[15px] text-[#2F4157]/70"><Minus size={16} className="mt-1 shrink-0 text-[#B4BCC8]" aria-hidden="true" />{r.usual}</p>
                <p className="flex gap-2.5 px-5 py-4 text-[15px] font-medium text-[#1A2534]"><Check size={16} className="mt-1 shrink-0 text-[#2D7A58]" aria-hidden="true" />{r.ours}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="scroll-mt-20 border-t border-[#E6E9EE] bg-[#F8FAFC] py-[64px] md:py-[96px]" aria-labelledby="how-h">
        <div className={container}>
          <p className={eyebrow}>How Elcourse works</p>
          <h2 id="how-h" className={cn(h2, "mt-3 max-w-[760px]")}>Structured classes, AI practice and real people, every week</h2>
          <ol className="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            {WEEK.map((w) => (
              <li key={w.n} className="border-t-2 border-[#2F4157] pt-5">
                <p className="text-[13px] font-semibold tracking-[0.14em] text-[#E56668]">{w.n}</p>
                <h3 className={cn(h3, "mt-2")}>{w.t}</h3>
                <p className={cn(body, "mt-2 text-[15px]")}>{w.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4. CEFR */}
      <section id="levels" className={cn(section, "scroll-mt-20 border-t border-[#E6E9EE]")} aria-labelledby="levels-h">
        <div className={container}>
          <div className="max-w-[760px]">
            <p className={eyebrow}>Learning by CEFR level</p>
            <h2 id="levels-h" className={cn(h2, "mt-3")}>One clear path from A1 to C1</h2>
            <p className={cn(lead, "mt-4")}>
              CEFR is the international scale for language ability, used by schools, universities, employers and tests like IELTS.
              Every Elcourse class is built for one step on that scale, whether your goal is study, work or everyday life.
            </p>
          </div>
          <ol className="mt-10 grid grid-cols-5 gap-1.5" aria-label="CEFR levels covered">
            {LEVELS.map((l, i) => (
              <li key={l} className="flex flex-col">
                <span className="rounded-[10px] px-2 py-3 text-center text-[18px] font-extrabold text-white sm:text-[22px]" style={{ background: ["#9FB3C4", "#7F9AAF", "#577E90", "#3E5C73", "#2F4157"][i] }}>{l}</span>
                <span className="mt-2 text-center text-[12px] font-medium text-[#2F4157]/70 sm:text-[14px]">{LEVEL_NAME[l]}</span>
              </li>
            ))}
          </ol>
          <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4" data-testid="transitions">
            {TRANSITIONS.map((t) => (
              <li key={t.id} className={cn(card, "flex flex-col p-6")}>
                <p className="text-[24px] font-extrabold tracking-[-0.01em] text-[#1A2534]">{t.label}</p>
                <p className="mt-1 text-[16px] font-semibold text-[#2F4157]">{t.title}</p>
                <dl className="mt-4 space-y-3 text-[15px]">
                  <div><dt className="font-semibold text-[#577E90]">You start</dt><dd className="text-[#2F4157]/80">{t.from}</dd></div>
                  <div><dt className="font-semibold text-[#577E90]">You work towards</dt><dd className="text-[#2F4157]/80">{t.to}</dd></div>
                </dl>
                <ul className="mt-4 flex-1 space-y-2 border-t border-[#E6E9EE] pt-4">
                  {t.focus.map((f) => <li key={f} className="flex gap-2 text-[14px] leading-snug text-[#2F4157]"><Check size={15} className="mt-0.5 shrink-0 text-[#2D7A58]" aria-hidden="true" />{f}</li>)}
                </ul>
              </li>
            ))}
          </ul>
          <div className="mt-12 grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
            <div>
              <h3 className={cn(h3, "text-[24px]")}>Find your starting point</h3>
              <p className={cn(body, "mt-3")}>
                Choose the description that sounds like you. If none fits clearly, take the placement check when you register.
                Either way, your tutor confirms your level in the first classes, and you can move if the class is too easy or too hard.
              </p>
            </div>
            <LevelFinder />
          </div>
        </div>
      </section>

      {/* 5. Packages */}
      <section id="packages" className="scroll-mt-20 border-t border-[#E6E9EE] bg-[#F8FAFC] py-[64px] md:py-[96px]" aria-labelledby="packages-h">
        <div className={container}>
          <div className="max-w-[760px]">
            <p className={eyebrow}>Packages</p>
            <h2 id="packages-h" className={cn(h2, "mt-3")}>Same classes. Choose how much extra support you want.</h2>
            <p className={cn(lead, "mt-4")}>
              Every package includes {PUBLIC_SESSIONS_PER_MONTH} public group class sessions a month. Studio and One add 4 sessions on top.
            </p>
          </div>
          <ul className="mt-10 grid gap-5 lg:grid-cols-3" data-testid="product-cards">
            {PACKAGES.map((p) => (
              <li key={p.id} data-testid={`product-${p.id}`} className={cn(card, "flex flex-col p-7", p.id === "one" && "border-[#2F4157]")}>
                <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-[#E56668]">{p.name}</p>
                <h3 className={cn(h3, "mt-1 text-[22px]")}>{p.kind}</h3>
                <p className="mt-5 text-[36px] font-extrabold leading-none tracking-[-0.02em]" data-testid={`price-${p.id}`}>{p.price}</p>
                <p className="mt-1 text-[14px] text-[#2F4157]/70">per month</p>
                <p className="mt-4 text-[15px] text-[#2F4157]/80">{p.forWho}</p>
                <div className="mt-5 space-y-2" aria-label="Sessions each month">
                  <p className="flex items-center gap-2 rounded-[12px] bg-[#EEF2F7] px-3.5 py-2.5 text-[14px] font-semibold text-[#2F4157]"><Check size={16} aria-hidden="true" /> {PUBLIC_SESSIONS_PER_MONTH} public group class sessions</p>
                  {p.extra
                    ? <p className="flex items-start gap-2 rounded-[12px] bg-[#FCEDED] px-3.5 py-2.5 text-[14px] font-semibold text-[#A63D40]"><Plus size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{p.extra.label}<span className="block font-normal">{p.extra.detail}</span></span></p>
                    : <p className="flex items-center gap-2 rounded-[12px] border border-dashed border-[#D5DBE3] px-3.5 py-2.5 text-[14px] text-[#2F4157]/55">No extra sessions</p>}
                </div>
                <ul className="mt-5 flex-1 space-y-2.5">
                  {p.points.filter((t) => !t.startsWith("8 public") && !t.startsWith("4 extra")).map((t) => <li key={t} className="flex gap-2.5 text-[15px] leading-snug text-[#2F4157]"><Check size={17} className="mt-0.5 shrink-0 text-[#2D7A58]" aria-hidden="true" />{t}</li>)}
                </ul>
                <Link href={`/products/courses/register?package=${p.id}`} className={cn(p.id === "one" ? btnPrimary : btnSecondary, "mt-7")} data-testid={`register-${p.id}`}>{p.cta}</Link>
              </li>
            ))}
          </ul>

          <div className="mt-12 hidden overflow-hidden rounded-[20px] border border-[#E6E9EE] bg-white md:block">
            <table className="w-full border-collapse text-left text-[15px]" data-testid="compare-table">
              <caption className="sr-only">Comparison of Elcourse Collective, Studio and One</caption>
              <thead><tr className="border-b border-[#E6E9EE] bg-[#F8FAFC]"><th scope="col" className="w-[24%] px-5 py-4 font-semibold">Each month</th><th scope="col" className="px-5 py-4 font-semibold">Collective</th><th scope="col" className="px-5 py-4 font-semibold">Studio</th><th scope="col" className="px-5 py-4 font-semibold">One</th></tr></thead>
              <tbody>{COMPARISON_ROWS.map((r) => (
                <tr key={r.feature} className="border-b border-[#E6E9EE] last:border-0"><th scope="row" className="px-5 py-3.5 font-medium text-[#2F4157]">{r.feature}</th><td className="px-5 py-3.5">{r.collective}</td><td className="px-5 py-3.5">{r.studio}</td><td className="px-5 py-3.5">{r.one}</td></tr>))}</tbody>
            </table>
          </div>
          <ul className="mt-10 space-y-3 md:hidden" data-testid="compare-stacked">
            {COMPARISON_ROWS.map((r) => (
              <li key={r.feature} className={cn(card, "p-5")}>
                <p className="text-[15px] font-bold">{r.feature}</p>
                <dl className="mt-2 space-y-1.5 text-[15px]">
                  {([["Collective", r.collective], ["Studio", r.studio], ["One", r.one]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-[#577E90]">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
                </dl>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[15px] text-[#2F4157]/75">
            Not sure which one? <a href={helpMeChooseUrl()} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4 hover:text-[#E56668]">Tell us your goal on WhatsApp</a> and we&apos;ll suggest one.
          </p>
        </div>
      </section>

      {/* 6. Learning experience and community */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="exp-h">
        <div className={container}>
          <p className={eyebrow}>Between classes</p>
          <h2 id="exp-h" className={cn(h2, "mt-3 max-w-[760px]")}>Your English doesn&apos;t stop when class ends</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className={cn(card, "flex flex-col p-7")}>
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#EEF2F7]"><Image src={ELCO_MASCOT} alt="" width={38} height={38} /></span>
              <h3 className={cn(h3, "mt-5 text-[22px]")}>Elco AI: practice any time</h3>
              <p className={cn(body, "mt-2 flex-1 text-[15px]")}>Speaking and writing practice with instant feedback, grammar and vocabulary, plus IELTS, TOEFL ITP and TOEIC preparation. Use it for 10 minutes on the bus or an hour before class.</p>
              <a href={elcoHref("ielscourse-experience")} target="_blank" rel="noopener noreferrer" className={cn(textLink, "mt-5")}>See Elco AI <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
            <div className={cn(card, "flex flex-col overflow-hidden")}>
              <div className="relative aspect-[16/7] bg-[#EEF2F7]"><Image src="/images/site/discussion.webp" alt="IELS Circle members in a discussion" fill sizes="(min-width: 768px) 560px, 92vw" className="object-cover" /></div>
              <div className="flex flex-1 flex-col p-7">
                <h3 className={cn(h3, "text-[22px]")}>IELS Circle: people to speak with</h3>
                <p className={cn(body, "mt-2 flex-1 text-[15px]")}>Practise with other learners in a friendly, international-minded community. Speaking with peers is where classroom English turns into your own English.</p>
                <Link href="/circle" className={cn(textLink, "mt-5")}>About IELS Circle <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Mentor: real credentials only */}
      <section id="mentor" className="scroll-mt-20 border-t border-[#E6E9EE] bg-[#F8FAFC] py-[64px] md:py-[96px]" aria-labelledby="mentor-h">
        <div className={cn(container, "grid items-center gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16")}>
          <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-[24px] border border-[#E6E9EE] bg-[#EEF2F7] lg:max-w-none">
            <div className="relative aspect-square">
              <Image src="/images/people/leadership/arbadza.png" alt="Arbadza Rido, Lead English Mentor and Founder of IELSco and Elco AI" fill sizes="(min-width: 1024px) 380px, 90vw" className="object-cover object-top mix-blend-multiply" />
            </div>
          </div>
          <div>
            <p className={eyebrow}>Lead mentor</p>
            <h2 id="mentor-h" className={cn(h2, "mt-3")}>Arbadza Rido</h2>
            <p className="mt-2 text-[18px] font-semibold text-[#2F4157]" data-testid="mentor-title">{MENTOR_TITLE}</p>
            <p className="sr-only">{MENTOR_FULL_TITLE}</p>
            <dl className="mt-7 grid max-w-[460px] grid-cols-2 gap-4">
              <div className="rounded-[16px] border border-[#E6E9EE] bg-white p-5"><dt className="text-[14px] font-semibold text-[#577E90]">IELTS Academic</dt><dd className="mt-1 text-[36px] font-extrabold leading-none text-[#1A2534]">8.0</dd></div>
              <div className="rounded-[16px] border border-[#E6E9EE] bg-white p-5"><dt className="text-[14px] font-semibold text-[#577E90]">TOEFL ITP</dt><dd className="mt-1 text-[36px] font-extrabold leading-none text-[#1A2534]">610</dd></div>
            </dl>
            <p className={cn(body, "mt-6 max-w-[600px]")}>
              Founder of IELSco and Elco AI, with teaching experience across Southeast Asia. Elcourse brings his approach to every
              level: structure, regular speaking and honest feedback. One learners work with him or another IELSco mentor.
            </p>
            <p className="mt-5 text-[15px] text-[#2F4157]/75">Want to hear from learners? <Link href="/stories" className="font-semibold underline underline-offset-4 hover:text-[#E56668]">Read IELSco community stories</Link>.</p>
          </div>
        </div>
      </section>

      {/* 8. How registration works */}
      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="steps-h">
        <div className={container}>
          <p className={eyebrow}>Getting started</p>
          <h2 id="steps-h" className={cn(h2, "mt-3 max-w-[640px]")}>From here to your first class</h2>
          <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2F4157] text-[15px] font-bold text-white">{i + 1}</span>
                <p className="mt-4 text-[18px] font-bold text-[#1A2534]">{t}</p>
                <p className={cn(body, "mt-1.5 text-[15px]")}>{d}</p>
              </li>
            ))}
          </ol>
          {!online && <p className="mt-8 rounded-[14px] bg-[#F4F6F9] p-4 text-[15px] text-[#2F4157]/80" data-testid="checkout-closed">Online payment is opening soon. You can register now; the team confirms your class and payment on WhatsApp.</p>}
          <p className="mt-8 text-[16px] text-[#2F4157]/80">Already a member? <Link href="/dashboard/courses" className="font-semibold text-[#2F4157] underline underline-offset-4 hover:text-[#E56668]" data-testid="open-dashboard">Open My Courses</Link>.</p>
        </div>
      </section>

      <section className="border-t border-[#E6E9EE] bg-[#F8FAFC] py-[64px] md:py-[96px]" aria-labelledby="faq">
        <div className={cn(container, "max-w-[860px]")}>
          <h2 id="faq" className={h2}>Questions</h2>
          <Faq className="mt-8" items={FAQS} />
        </div>
      </section>

      <section className="bg-white py-[64px] md:py-[96px]" aria-labelledby="final">
        <div className={container}>
          <div className="rounded-[28px] bg-[#1A2534] px-6 py-12 text-center sm:px-12 md:py-16">
            <h2 id="final" className="text-[32px] font-extrabold leading-[1.12] tracking-[-0.015em] text-white sm:text-[44px]">Start at your level this month.</h2>
            <p className="mx-auto mt-4 max-w-[560px] text-[17px] leading-[1.6] text-white/75">Find your level, pick a package and register in about five minutes.</p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/products/courses/register" className={btnAccent} data-testid="final-register">Register now <ArrowRight size={18} aria-hidden="true" /></Link>
              <a href={helpMeChooseUrl()} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-white/30 px-6 text-[16px] font-semibold text-white transition-colors hover:border-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                Ask us on WhatsApp <ArrowUpRight size={18} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
      <Footer />
    </div>
  );
}
