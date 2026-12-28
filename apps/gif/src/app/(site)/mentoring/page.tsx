import type { Metadata } from "next";
import Link from "next/link";
import { currentSettingsSafe } from "@/lib/cohort";
import { getContent } from "@/lib/cms";
import { MENTORING, MENTORING_STAGES, mentoringTimetable } from "@/lib/content";
import { mentoringFeeConfirmed, mentoringPrice } from "@/lib/settings";
import { fmtDate, fmtRange } from "@/lib/format";
import { CurrencyToggle, Price } from "@/components/Client";
import { Eyebrow, FinalCta, MentorPlaceholders, openingLine, PageHero, pathwayTag, SelfFundedNow } from "@/components/Blocks";

export const metadata: Metadata = { title: "Project Mentoring Program", description: "15 online project mentoring sessions (5 with speakers, 10 in small groups), 20 March to 10 April 2027, then straight to the final phase of the GIF Summer 2027 funding selection." };
export const revalidate = 300;

export default async function Mentoring() {
  const s = await currentSettingsSafe();
  const mentors = await getContent("mentors");
  const m = mentoringPrice(s);
  const d = s.dates;
  const tag = pathwayTag(s, "mentoring");
  const long = (iso: string) => fmtDate(iso, { day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <PageHero eyebrow={`Project Mentoring · ${tag.text}`} title="15 sessions from problem to pitch."
        lead={`${MENTORING.speaker} speaker sessions and ${MENTORING.group} small-group mentoring sessions, online, ${fmtRange(d.mentoring_start, d.mentoring_end)}. Mentees skip Phases 1 and 2 of the funding selection and go straight to Phase 3, evaluated exactly like every other applicant.`}>
        <div className="btn-row">{tag.open ? <Link className="btn btn-light" href="/apply?pathway=mentoring" data-track="pathway_select" data-pathway="mentoring">Join the mentoring</Link> : <span className="way-tag" style={{ alignSelf: "center" }} data-testid="opens-label">{tag.text}</span>}</div>
      </PageHero>
      {!tag.open && <SelfFundedNow s={s} />}
      <section className="section">
        <div className="wrap">
          <div className="head side"><div><Eyebrow n="01">Price</Eyebrow><h2>{mentoringFeeConfirmed(s) ? "One fee per person." : "The fee comes with registration."}</h2></div>{mentoringFeeConfirmed(s) && <CurrencyToggle />}</div>
          <div className="grid g3">
            <div className="item"><span className="kicker">Fee</span>
              {mentoringFeeConfirmed(s) ? <p className="big-number"><Price idr={m.price.IDR} usd={m.price.USD} /></p> : <h3>Announced when registration opens</h3>}
              <p className="small muted">Each team member enrols individually.</p></div>
            <div className="item"><span className="kicker">Registration</span><h3>{fmtRange(d.mentoring_opens, d.mentoring_registration_close ?? undefined)}</h3><p className="small muted">Before the first session on {long(d.mentoring_start)}.</p></div>
            <div className="item"><span className="kicker">What it is not</span><h3>A guaranteed place</h3><p className="small muted">Mentoring helps you prepare. Funded places still go to the highest-ranked applications.</p></div>
          </div>
        </div>
      </section>
      <section className="section alt">
        <div className="wrap grid split" style={{ alignItems: "start" }}>
          <div><Eyebrow n="02">Selection shortcut and cashback</Eyebrow><h2>Straight to Phase 3.</h2></div>
          <div>
            <p className="lead">You skip Phases 1 and 2. In Phase 3 ({fmtRange(d.phase3_open, d.phase3_submit_close)}) you have an interview and present your project, evaluated on the same seven criteria as everyone else.</p>
            <div className="table-wrap" style={{ marginTop: 20 }}><table className="t"><thead><tr><th>If your result is</th><th>Cashback</th></tr></thead><tbody>
              <tr><td>Fully Funded</td><td><Price idr={s.cashback.fully_funded.IDR} usd={s.cashback.fully_funded.USD} /></td></tr>
              <tr><td>Partial Funded</td><td><Price idr={s.cashback.partial_funded.IDR} usd={s.cashback.partial_funded.USD} /></td></tr>
              <tr><td>Not Selected</td><td>No cashback. You keep the complete mentoring programme.</td></tr>
            </tbody></table></div>
            <p className="small muted" style={{ marginTop: 12 }}><strong>Who gets it:</strong> enrolled mentees whose mentoring fee is verified and who are selected on {long(d.results)}. <strong>Verification:</strong> we check your identity, enrolment and payment and ask for a bank account in your name (a parent&rsquo;s or guardian&rsquo;s if you are under 18). <strong>When:</strong> by bank transfer after results are published, within 30 days of verification. See the <Link href="/mentoring-terms">Mentoring Program Terms</Link>.</p>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <div className="head side"><div><Eyebrow n="03">Curriculum</Eyebrow><h2>Five speakers. Ten small-group sessions.</h2></div><p className="lead">Learn from a speaker, then work on your own project in a small group with a mentor. Four Saturdays are already fixed. {mentoringTimetable(s)}</p></div>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>#</th><th>Fixed Saturday</th><th>Focus</th><th>What you work on</th></tr></thead>
            <tbody>{MENTORING_STAGES.map(([d, t, k], i) => <tr key={d}><td style={{ color: "var(--gif-sky-ink)", fontWeight: 700 }}>{String(i + 1).padStart(2, "0")}</td><td style={{ whiteSpace: "nowrap" }}>{fmtDate(d, { day: "numeric", month: "short" })}</td><td>{t}</td><td className="muted small">{k}</td></tr>)}</tbody>
          </table></div>
        </div>
      </section>
      <section className="section alt">
        <div className="wrap"><div className="head"><Eyebrow n="04">Mentors</Eyebrow><h2>Speakers and mentors, online.</h2></div><MentorPlaceholders mentors={mentors} /></div>
      </section>
      <FinalCta title="Can you cover the fee? Take your seat now." body={openingLine(s)} />
    </>
  );
}
