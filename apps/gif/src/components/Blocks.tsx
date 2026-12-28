import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { NextDeadline, Price } from "@/components/Client";
import { COMPETITION, MENTORING, PHOTOS, type Photo, type Mentor, type Testimonial, type Faq } from "@/lib/content";
import type { Pathway, Settings } from "@/lib/settings";
import { DEFAULT_SETTINGS, mentoringFeeConfirmed, mentoringPrice, pathwayOpen, pathwayOpensAt, promoted } from "@/lib/settings";
import { applyHref, selfFundedAvailability } from "@/lib/availability";
import { minInstallment } from "@/lib/pricing";
import { fmtDate, fmtRange } from "@/lib/format";
import { CAMPUS_PHOTOS, PLACES } from "@/lib/places";

// Elco, the IELSco mascot, as a small companion (one per page, never in the hero). Decorative: aria-hidden.
// Motion is CSS only (globals.css, "Elco companion"): a slow float, a rise-in on scroll, a hop on hover; off with reduced motion.
export type ElcoPose = "thinking" | "trophy" | "explaining" | "presenting" | "writing" | "talking" | "reading" | "relaxed";
// GIF Summer 2027 kit (25 Nov 2026): the designer's Elco poses in the GIF outfit (sky→teal neckerchief with the white GIF
// logogram, teal GIF cap on some poses), the same kit as the S27 carousel in Figma ("Elco · GIF S27 kit").
const ELCO_SIZE: Record<ElcoPose, [number, number]> = { thinking: [360, 512], trophy: [360, 288], explaining: [360, 274], presenting: [360, 416], writing: [360, 322], talking: [360, 389], reading: [360, 434], relaxed: [360, 393] };
export function Elco({ pose, className = "" }: { pose: ElcoPose; className?: string }) {
  const [w, h] = ELCO_SIZE[pose];
  return (
    <span className={`elco ${className}`.trim()} aria-hidden="true" data-pose={pose}>
      <Image src={`/elco/gif/${pose}.webp`} alt="" width={w} height={h} unoptimized />
    </span>
  );
}

// IELSco eyebrow: teal, uppercase, no editorial numbering (n is accepted for older call sites and ignored).
export function Eyebrow({ children }: { n?: string; children: ReactNode }) {
  return <div className="eyebrow"><span>{children}</span></div>;
}

export function PageHero({ eyebrow, title, lead, children, dark = true }: { eyebrow: string; title: ReactNode; lead?: ReactNode; children?: ReactNode; dark?: boolean }) {
  return (
    <section className={dark ? "page-hero" : "section"} style={dark ? undefined : { paddingBottom: 40 }}>
      <div className="wrap">
        <div className="eyebrow">{dark && <Image src="/brand/gif-icon-white.png" alt="" width={289} height={300} />}<span>{eyebrow}</span></div>
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children && <div style={{ marginTop: 28 }}>{children}</div>}
      </div>
    </section>
  );
}

export function Figure({ p, sizes = "(min-width: 900px) 33vw, 100vw", priority = false, className = "photo", style }: { p: Photo; sizes?: string; priority?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <figure className={className} style={style}>
      <Image src={p.src} alt={p.alt} width={p.w} height={p.h} sizes={sizes} priority={priority} />
      <figcaption>{p.caption}</figcaption>
    </figure>
  );
}

export function deadlines(s: Settings, selection = false) {
  // Selection milestones only on the Fully Funded and Selection pages; elsewhere the strip counts down to the programme.
  const ff = selection && promoted(s, "fully_funded") ? [
    { to: pathwayOpensAt(s, "fully_funded"), label: "Fully Funded applications open in" },
    { to: s.dates.phase1_close, label: "Phase 1 (Fully Funded) closes in" },
    { to: s.dates.phase2_close, label: "Phase 2 closes in" },
    { to: s.dates.phase3_submit_close, label: "Phase 3 interviews end in" },
    { to: s.dates.results, label: "Results are announced in" },
  ] : [];
  return [...ff, { to: s.dates.programme_start, label: "GIF Summer 2027 starts in" }, { to: `${COMPETITION.finale.date}T09:00:00+07:00`, label: "The Grand Finale in Thailand is in" }];
}

export function DeadlineStrip({ s, selection = false }: { s: Settings; selection?: boolean }) {
  return (
    <div className="strip">
      <div className="wrap">
        <NextDeadline items={deadlines(s, selection)} />
        <span className="small">All deadlines are 23:59 Western Indonesia Time (WIB, UTC+7).</span>
      </div>
    </div>
  );
}

// "20 November 2026" style label of a pathway's registration opening date (WIB).
export const opensLabel = (s: Settings, p: Pathway) => fmtDate(pathwayOpensAt(s, p), { day: "numeric", month: "long", year: "numeric" });

// "Open now", "Opens 18 January 2027" or "Closed" for a pathway.
export function pathwayTag(s: Settings, p: Pathway, now = new Date()): { open: boolean; text: string } {
  if (pathwayOpen(s, p, now).open) return { open: true, text: "Open now" };
  if (now.getTime() < new Date(pathwayOpensAt(s, p)).getTime()) return { open: false, text: `Opens ${opensLabel(s, p)}` };
  return { open: false, text: p === "mentoring" && !mentoringFeeConfirmed(s) ? "Opening date to be confirmed" : "Closed" };
}

// One line for CTAs: Self-Funded is the pathway open now.
export function openingLine(s: Settings = DEFAULT_SETTINGS): string {
  return pathwayOpen(s, "self_funded").open
    ? `Self-Funded registration is open: ${s.slots.self_funded_early} Super Early Bird places, then ${s.slots.self_funded_regular} Regular places.`
    : "Self-Funded registration is not open right now.";
}

function PathwayTag({ s, p }: { s: Settings; p: Pathway }) {
  const t = pathwayTag(s, p);
  return <span className={`way-tag${t.open ? " is-open" : ""}`} data-testid={`tag-${p}`}>{t.text}</span>;
}

// The three ways to join (28 Dec 2026). Self-Funded leads because it is the one people can act on today; the other two are
// explained in full with their real dates. Every claim here is a published rule or a live count.
export async function Pathways({ s }: { s: Settings }) {
  const a = await selfFundedAvailability();
  const m = mentoringPrice(s);
  const early = !a || a.earlyLeft > 0;
  const fee = early ? s.prices.self_funded_early_total : s.prices.self_funded_total;
  return (
    <div className="ways" data-testid="pathways">
      <article className="way way-main">
        <div className="way-top"><PathwayTag s={s} p="self_funded" /><span className="way-left">{early ? (a ? `${a.earlyLeft} of ${a.earlyTotal} Super Early Bird places left` : `${s.slots.self_funded_early} Super Early Bird places`) : `${a!.regularLeft} of ${a!.regularTotal} Regular places left`}</span></div>
        <h3>Self-Funded</h3>
        <p className="way-line">Your seat is confirmed as soon as your first payment is verified.</p>
        <p className="way-price"><Price idr={fee.IDR} usd={fee.USD} />{early && <span>Super Early Bird, then <Price idr={s.prices.self_funded_total.IDR} usd={s.prices.self_funded_total.USD} /></span>}</p>
        <ul>
          <li>No essay, deck, video or interview</li>
          <li>Start with <Price idr={s.payments.min_installment_idr} usd={minInstallment(s, "USD")} />, pay the rest in installments</li>
          <li>Register alone or with up to two friends</li>
        </ul>
        <div className="btn-row">
          <a className="btn btn-sky" href={applyHref("self_funded")} data-track="pathway_select" data-pathway="self_funded">Reserve my seat</a>
          <Link className="btn btn-secondary" href="/self-funded" data-track="pathway_view" data-pathway="self_funded">Fees and payments</Link>
        </div>
      </article>
      {promoted(s, "fully_funded") && (
        <article className="way">
          <div className="way-top"><PathwayTag s={s} p="fully_funded" /></div>
          <h3>Fully Funded</h3>
          <p className="way-line">Compete for {s.slots.fully_funded} Fully Funded and {s.slots.partial_funded} Partial Funded places.</p>
          <ul>
            <li>Apply {fmtRange(s.dates.fully_funded_opens, s.dates.phase1_close)}</li>
            <li>Three phases: application, essay and pitch deck, interview</li>
            <li>Results on {fmtDate(s.dates.results, { day: "numeric", month: "long", year: "numeric" })}</li>
          </ul>
          <Link className="btn btn-quiet arrow" href="/fully-funded" data-track="pathway_view" data-pathway="fully_funded">How the selection works </Link>
        </article>
      )}
      {promoted(s, "mentoring") && (
        <article className="way">
          <div className="way-top"><PathwayTag s={s} p="mentoring" /></div>
          <h3>Project Mentoring</h3>
          <p className="way-line">Build your project with a mentor, then go straight to the final phase of the funding selection.</p>
          <ul>
            <li>{MENTORING.total} online sessions: {MENTORING.speaker} with speakers, {MENTORING.group} in small groups, {fmtRange(s.dates.mentoring_start, s.dates.mentoring_end)}</li>
            <li>{mentoringFeeConfirmed(s) ? <>Fee: <Price idr={m.price.IDR} usd={m.price.USD} /></> : "Fee announced when registration opens"}</li>
            <li>A place at GIF is not guaranteed</li>
          </ul>
          <Link className="btn btn-quiet arrow" href="/mentoring" data-track="pathway_view" data-pathway="mentoring">See the sessions </Link>
        </article>
      )}
    </div>
  );
}

// On the Fully Funded and Mentoring pages: the honest case for a Self-Funded seat now, for people who can cover the fee.
export async function SelfFundedNow({ s }: { s: Settings }) {
  if (!pathwayOpen(s, "self_funded").open) return null;
  const a = await selfFundedAvailability();
  const early = !a || a.earlyLeft > 0;
  return (
    <section className="section tight">
      <div className="wrap">
        <div className="sf-now" data-testid="self-funded-now">
          <div>
            <Eyebrow>Don&rsquo;t want to wait?</Eyebrow>
            <h2>Self-Funded is open today.</h2>
            <p>Same six days, same competition, no selection. If you can cover the fee, you can have a confirmed seat now instead of an answer on {fmtDate(s.dates.results, { day: "numeric", month: "long" })}.</p>
          </div>
          <ul>
            {early && <li><b><Price idr={s.prices.self_funded_early_total.IDR} usd={s.prices.self_funded_early_total.USD} /></b><span>Super Early Bird fee{a ? `, ${a.earlyLeft} of ${a.earlyTotal} places left` : ""}. After that, <Price idr={s.prices.self_funded_total.IDR} usd={s.prices.self_funded_total.USD} />.</span></li>}
            <li><b><Price idr={s.payments.min_installment_idr} usd={minInstallment(s, "USD")} /></b><span>is enough to confirm your seat. Pay the rest in installments{s.dates.balance_due ? ` by ${fmtDate(s.dates.balance_due, { day: "numeric", month: "long" })}` : ""}.</span></li>
          </ul>
          <div className="btn-row">
            <a className="btn btn-sky" href={applyHref("self_funded")} data-track="apply_click" data-pathway="self_funded">Reserve my seat</a>
            <Link className="btn btn-secondary" href="/opportunities">Compare all three</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Universities({ s }: { s: Settings }) {
  return (
    <>
      <div className="campuses">
        {s.universities.map((u) => {
          const photo = CAMPUS_PHOTOS[u.name];
          return (
            <article className="campus" key={u.name}>
              {photo ? (
                <div className="ph">
                  <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 720px) 33vw, 100vw" />
                  <span className="photo-credit">{photo.credit.author} · {photo.credit.license}</span>
                </div>
              ) : <div className="ph" aria-hidden="true" style={{ background: "var(--gif-deep)" }} />}
              <div className="body">
                <span className="country">{u.country}</span>
                <h3>{u.name}</h3>
                <p style={{ margin: "4px 0 0" }}><span className={`badge ${u.status === "confirmed" ? "ok" : "planned"}`}>{u.status === "confirmed" ? "Confirmed" : "Planned engagement · subject to confirmation"}</span></p>
              </div>
            </article>
          );
        })}
      </div>
      <p className="tiny muted" style={{ marginTop: 16, maxWidth: "80ch" }}>
        Not organisers, partners or endorsers of GIF unless marked &ldquo;Confirmed&rdquo;. Independent reference photos, no official marks
        (<Link href="/photo-credits">credits</Link>).
      </p>
    </>
  );
}

export function MentorPlaceholders({ mentors }: { mentors: Mentor[] }) {
  if (mentors.length) {
    return (
      <div className="grid g3">
        {mentors.map((m) => (
          <div className="item" key={m.name}>
            {m.photo && <Image src={m.photo} alt={m.name} width={320} height={320} style={{ width: 120, height: 120, objectFit: "cover", borderRadius: "50%", marginBottom: 14 }} />}
            <h4>{m.name}</h4>
            <p className="small muted">{m.role}, {m.org}</p>
            {m.bio && <p className="small">{m.bio}</p>}
          </div>
        ))}
      </div>
    );
  }
  return (
    <>
      <div className="grid g4" style={{ gridTemplateColumns: undefined }}>
        {[1, 2].map((i) => (
          <div className="placeholder" key={i}>
            <span className="ph-mark" aria-hidden="true" />
            <strong>Mentor profile coming soon</strong>
            <span className="small">Published once confirmed in writing</span>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 18 }}>Guest speakers lead 5 sessions for the whole cohort. Mentors guide the 10 small-group sessions. We publish each name and profile only after the person confirms in writing.</p>
    </>
  );
}

export function Testimonials({ items, limit, stacked = false }: { items: Testimonial[]; limit?: number; stacked?: boolean }) {
  const ok = items.filter((t) => t.consent && t.status !== "pending" && t.quote.trim().length > 0).slice(0, limit);
  if (!ok.length) {
    return <div className="notice"><p>Delegate stories from GIF 2026 will appear here once delegates have shared them with us and agreed to publication.</p></div>;
  }
  return (
    <div className={stacked ? "voices stacked" : "voices"}>
      {ok.map((t) => (
        <figure className="voice" key={t.name}>
          <blockquote>&ldquo;{t.quote}&rdquo;</blockquote>
          <figcaption>
            {t.photo && <Image src={t.photo} alt="" width={48} height={48} />}
            <span><b>{t.name}</b>{t.role}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

// The GIF 2026 Grand Award (Founder, 28 Nov 2026: only the Grand Award is announced, no other award levels).
export function GrandAward() {
  return (
    <div className="grand">
      <Figure p={PHOTOS.grandAward} className="photo grand-solo" sizes="(min-width: 900px) 34vw, 100vw" />
      <div className="grand-copy">
        <Eyebrow>Grand Award, GIF 2026</Eyebrow>
        <h2>Congratulations, Rayyan!</h2>
        <p className="lead"><b>Muhammad Rayyan Alvaro</b> from SMA Cahaya Rancamaya won the Grand Award, the top award of GIF 2026.</p>
        <Figure p={PHOTOS.grandAwardGroup} className="photo grand-group" sizes="(min-width: 900px) 50vw, 100vw" />
      </div>
    </div>
  );
}

export function FaqList({ items }: { items: Faq[] }) {
  return <div>{items.map((f) => <details className="faq" key={f.q}><summary>{f.q}</summary><div className="answer"><p>{f.a}</p></div></details>)}</div>;
}

export function PhotoBand() {
  return (
    <div className="photo-band">
      <Figure p={PHOTOS.museumGroup} className="photo wide" sizes="(min-width: 900px) 50vw, 100vw" />
      <Figure p={PHOTOS.classroom} sizes="(min-width: 900px) 25vw, 50vw" />
      <Figure p={PHOTOS.awarding} sizes="(min-width: 900px) 25vw, 50vw" />
      <Figure p={PHOTOS.nusSelfie} sizes="(min-width: 900px) 25vw, 50vw" />
      <Figure p={PHOTOS.mrt} sizes="(min-width: 900px) 25vw, 50vw" />
      <Figure p={PHOTOS.marina} sizes="(min-width: 900px) 25vw, 50vw" />
      <Figure p={PHOTOS.museumSelfie} sizes="(min-width: 900px) 25vw, 50vw" />
    </div>
  );
}

export function FinalCta({ title = "Your project deserves a bigger room.", body = `${openingLine()} Register from your IELSco Dashboard; you can save a draft and finish later.` }: { title?: string; body?: string }) {
  return (
    <section className="section dark cta-night">
      <div className="bg" aria-hidden="true"><Image src={PLACES.cbdDusk.src} alt="" fill sizes="100vw" quality={65} /></div>
      <div className="wrap">
        <div className="head side" style={{ marginBottom: 0 }}>
          <h2>{title}</h2>
          <div>
            <p className="lead">{body}</p>
            <div className="btn-row" style={{ marginTop: 24 }}>
              <a className="btn btn-light" href={applyHref("self_funded")} data-track="apply_click" data-pathway="self_funded">Apply Now</a>
              <Link className="btn btn-secondary" href="/self-funded" data-track="explore_click">Self-Funded details</Link>
            </div>
          </div>
        </div>
      </div>
      <p className="photo-credit">Photo: Singapore at dusk · {PLACES.cbdDusk.credit.author}, {PLACES.cbdDusk.credit.license}</p>
    </section>
  );
}

// ── Self-Funded campaign (24 Nov 2026) ─────────────────────────────────────────────────────────────────────────────

const moneyPair = (m: { IDR: number; USD: number }) => <Price idr={m.IDR} usd={m.USD} />;

// The two Self-Funded allocations with live availability. Places are never shown as taken unless counted.
export async function Allocations({ s, tone = "light" }: { s: Settings; tone?: "light" | "dark" }) {
  const a = await selfFundedAvailability();
  const earlyGone = a ? a.earlyLeft === 0 : false;
  return (
    <div className={`allocations ${tone}`} data-testid="allocations">
      <article className={`alloc alloc-early${earlyGone ? " is-full" : ""}`}>
        <div className="alloc-top"><span className="alloc-tag">Super Early Bird</span>
          <span className="alloc-left" data-testid="early-left">{a ? (earlyGone ? "Allocation full" : `${a.earlyLeft} of ${a.earlyTotal} places left`) : `${s.slots.self_funded_early} places`}</span></div>
        <p className="alloc-price">{moneyPair(s.prices.self_funded_early_total)}</p>
        <p className="alloc-note">For the first {s.slots.self_funded_early} delegates whose deposit is verified. Your fee is reduced automatically when your place is confirmed.</p>
        {a && <div className="alloc-bar" aria-hidden="true"><span style={{ width: `${Math.round(((a.earlyTotal - a.earlyLeft) / Math.max(1, a.earlyTotal)) * 100)}%` }} /></div>}
      </article>
      <article className="alloc alloc-regular">
        <div className="alloc-top"><span className="alloc-tag">Regular Self-Funded</span>
          <span className="alloc-left" data-testid="regular-left">{a ? `${a.regularLeft} of ${a.regularTotal} places left` : `${s.slots.self_funded_regular} places`}</span></div>
        <p className="alloc-price">{moneyPair(s.prices.self_funded_total)}</p>
        <p className="alloc-note">The next {s.slots.self_funded_regular} places, once the Super Early Bird places are taken.</p>
      </article>
    </div>
  );
}

export function PrizePool({ dark = false }: { dark?: boolean }) {
  return (
    <div className={`prize${dark ? " on-dark" : ""}`} data-testid="prize-pool">
      <div className="prize-head">
        <span className="prize-kicker">Total prize pool</span>
        <p className="prize-amount">USD {COMPETITION.prizePoolUsd.toLocaleString("en-US")}</p>
        <p className="prize-sub">{COMPETITION.finalists} finalists · {COMPETITION.awards.length} award levels · 1 Grand Finale</p>
      </div>
      <ol className="prize-levels">
        {COMPETITION.awards.map((w) => (
          <li key={w.level}><strong>{w.level}</strong><span>{w.recipients} {w.recipients === 1 ? "recipient" : "recipients"}</span></li>
        ))}
      </ol>
      <p className="prize-fine">Shared by ten recipients from the Top {COMPETITION.finalists}; levels do not receive equal amounts, and each level&rsquo;s amount is announced before the programme. Taking part does not guarantee a place in the Top {COMPETITION.finalists} or any prize.</p>
    </div>
  );
}

export function CompetitionJourney() {
  return (
    <ol className="journey" data-testid="journey">
      {COMPETITION.stages.map((st) => (
        <li key={st.n} className={st.n === 3 ? "finale" : undefined}>
          <div className="journey-meta"><span className="journey-stage">Stage {st.n} · {st.country}</span><span className="journey-weight">{st.weight}%</span></div>
          <h3>{st.title}</h3>
          <p>{st.body}</p>
          {st.n === 2 && <p className="journey-cut">Top {COMPETITION.finalists} selected for Thailand</p>}
        </li>
      ))}
    </ol>
  );
}

export function GrandFinale() {
  return (
    <div className="grid g2 finale-parts">
      <div className="item"><span className="kicker">A · Final stage pitching</span><h3>On the main stage</h3>
        <p className="muted">The Top {COMPETITION.finalists} present their projects live to public audiences, international delegates, invited guests, judges and people from the startup and social-impact ecosystem.</p></div>
      <div className="item"><span className="kicker">B · Innovation Booth Expo</span><h3>At their own booth</h3>
        <p className="muted">Each finalist project has a booth where visitors explore the project, meet the team, try prototypes or demonstrations, ask questions, give feedback and take part in Public Choice voting.</p></div>
    </div>
  );
}
