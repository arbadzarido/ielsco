import type { Metadata } from "next";
import Link from "next/link";
import { COMPETITION, INSTAGRAM } from "@/lib/content";
import { Eyebrow, FinalCta, PageHero } from "@/components/Blocks";

// /partners: for universities, schools, foundations and companies (13 Dec 2026, growth-readiness audit). The site sold seats to
// individual students only; outreach to international offices and sponsors needs a page that answers their questions.
// Only facts already published elsewhere on this site are used: no partner names, no logos, no outcomes, no discounts
// (group pricing is a founder decision, so the page asks institutions to talk to us instead of quoting one).
export const metadata: Metadata = {
  title: "For universities, schools and sponsors",
  description: "Send a delegation or sponsor students for GIF Summer 2027: an 8-day, three-country social-impact competition from Singapore to Thailand, 27 July – 3 August 2027. Official letters, invoices and programme documents provided.",
};

const MAIL = (subject: string) => `mailto:hello@ielsco.com?subject=${encodeURIComponent(subject)}`;

export default function Partners() {
  const stages = COMPETITION.stages;
  return (
    <>
      <PageHero eyebrow="For institutions" title="Give your students a judged project on an international stage."
        lead="GIF Summer 2027 is an 8-day competition across Singapore, Malaysia and Thailand. Students build a social-impact project, are scored at every stop, and the Top 10 pitch in Thailand." />

      <section className="section">
        <div className="wrap grid split" style={{ alignItems: "start" }}>
          <div><Eyebrow n="01">Why it fits a university or school</Eyebrow><h2>A project with evidence, not a tour.</h2></div>
          <div>
            <ul>
              <li><strong>Scored work in three countries.</strong> {stages.map((st) => `${st.country}: ${st.title} (${st.weight}%)`).join("; ")}.</li>
              <li><strong>A clear output.</strong> Each team leaves with a business model, a pitch and a public demo of its project, ready for a portfolio, an exchange or a scholarship application.</li>
              <li><strong>Runs in the semester break.</strong> 27 July – 3 August 2027, so students don&rsquo;t miss classes.</li>
              <li><strong>Published rules.</strong> Prices, deadlines, stage weights and policies are on this site before anyone pays.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="section alt">
        <div className="wrap">
          <Eyebrow n="02">Ways to work with us</Eyebrow>
          <h2>Three ways to take part.</h2>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20, marginTop: 24 }}>
            <div className="panel">
              <h3>Send a delegation</h3>
              <p>Share GIF with your students, or nominate a group. Students join solo or in teams of 2–3. We can join an online info session for your students.</p>
              <p><a className="btn btn-primary" href={MAIL("GIF 2027: delegation from our institution")}>Talk about a delegation</a></p>
            </div>
            <div className="panel">
              <h3>Sponsor students</h3>
              <p>Foundations, companies and universities can pay a student&rsquo;s fee directly. We issue an official letter, a programme description, a cost breakdown and an invoice for each sponsored delegate.</p>
              <p><a className="btn btn-primary" href={MAIL("GIF 2027: sponsoring delegates")}>Talk about sponsoring</a></p>
            </div>
            <div className="panel">
              <h3>Support the Grand Finale</h3>
              <p>The Top 10 present at the {COMPETITION.finale.name} in {COMPETITION.finale.country} on 2 August 2027, planned to be open to the public. Talk to us about supporting the finale or the expo.</p>
              <p><a className="btn btn-primary" href={MAIL("GIF 2027: supporting the Grand Finale")}>Talk about the finale</a></p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap grid split" style={{ alignItems: "start" }}>
          <div><Eyebrow n="03">What we can provide</Eyebrow><h2>Documents your office needs.</h2></div>
          <div>
            <ul>
              <li>An official letter confirming each student&rsquo;s application or place</li>
              <li>A programme description with dates, route and stage weights</li>
              <li>A cost breakdown and invoice per delegate (IDR, or USD for international delegates)</li>
              <li>Receipts once payments are verified</li>
            </ul>
            <p>Track record: GIF 2026 ran in Singapore on 17–20 November 2026 with 12 delegates in 4 teams. <Link href="/previous-gif">See GIF 2026</Link>.</p>
            <div className="notice" style={{ marginTop: 16 }}>
              <p>We don&rsquo;t publish partner names or logos until a partnership is agreed in writing. University campus visits are shown as planned until confirmed.</p>
            </div>
            <p>Email <a href="mailto:hello@ielsco.com">hello@ielsco.com</a> or WhatsApp <a href="https://wa.me/6288297253491">+62 882-9725-3491</a>. Instagram: <a href={INSTAGRAM.main.url} target="_blank" rel="noopener noreferrer">{INSTAGRAM.main.handle}</a>.</p>
          </div>
        </div>
      </section>
      <FinalCta title="Talk to us about your students." body="Email hello@ielsco.com with your institution, the number of students and your timeline." />
    </>
  );
}
