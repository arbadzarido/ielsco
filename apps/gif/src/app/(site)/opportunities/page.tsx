import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentSettingsSafe } from "@/lib/cohort";
import { selfFundedAvailability } from "@/lib/availability";
import { defaultFaq, MENTORING } from "@/lib/content";
import { fmtDate, fmtRange } from "@/lib/format";
import { minInstallment } from "@/lib/pricing";
import { mentoringFeeConfirmed, mentoringPrice, promoted } from "@/lib/settings";
import { CurrencyToggle, Price } from "@/components/Client";
import { Eyebrow, FaqList, FinalCta, openingLine, PageHero, Pathways, pathwayTag } from "@/components/Blocks";

export const metadata: Metadata = { title: "Ways to join", description: "Three ways to join GIF Summer 2027: Self-Funded (open now), the Fully Funded selection and Project Mentoring. Compare dates, cost and how each place is decided." };
export const revalidate = 300;

export default async function Opportunities() {
  const s = await currentSettingsSafe();
  if (!promoted(s, "fully_funded") && !promoted(s, "mentoring")) redirect("/self-funded");
  const d = s.dates;
  const m = mentoringPrice(s);
  const a = await selfFundedAvailability();
  const long = (iso: string) => fmtDate(iso, { day: "numeric", month: "long", year: "numeric" });
  const pf = s.prices.partial_funded_payable;
  type Cell = React.ReactNode;
  const rows: [string, Cell, Cell, Cell][] = [
    ["Registration", <><strong>{pathwayTag(s, "self_funded").text}</strong>{d.self_funded_registration_close && <>, until {long(d.self_funded_registration_close)}</>}</>, fmtRange(d.fully_funded_opens, d.phase1_close), <>Opens {long(d.mentoring_opens)}</>],
    ["When you know you have a seat", <strong key="k">When your first payment is verified</strong>, <>{long(d.results)}, if selected</>, <>{long(d.results)}, if selected</>],
    ["Places", <>{s.slots.self_funded_early + s.slots.self_funded_regular}{a && <> ({a.totalLeft} left)</>}</>, <>{s.slots.fully_funded} Fully Funded, {s.slots.partial_funded} Partial Funded</>, "Competes for the same funded places"],
    ["What you prepare", "Your details. No essay, deck or interview", "Application, essay, pitch deck, video and interview", "Your project, video and interview"],
    ["What you pay to start", <>From <Price idr={s.payments.min_installment_idr} usd={minInstallment(s, "USD")} /></>, <>IDR {s.prices.elco_pro_idr.toLocaleString("en-US")} for {s.prices.elco_pro_months} months of Elco Pro, yours to keep</>, mentoringFeeConfirmed(s) ? <Price idr={m.price.IDR} usd={m.price.USD} /> : "Fee announced when registration opens"],
    ["Programme fee", <><Price idr={s.prices.self_funded_early_total.IDR} usd={s.prices.self_funded_early_total.USD} /> for the first {s.slots.self_funded_early}, then <Price idr={s.prices.self_funded_total.IDR} usd={s.prices.self_funded_total.USD} />, in installments</>, <>Fully Funded: covered. Partial Funded: you pay {pf ? <Price idr={pf.IDR} usd={pf.USD} /> : "a reduced contribution"}. Flights not included</>, "Depends on your selection result"],
    ["If you are not selected", "Doesn’t apply: there is no selection", "You keep Elco Pro and can still join Self-Funded while seats remain", "You keep the mentoring and can still join Self-Funded while seats remain"],
  ];
  return (
    <>
      <PageHero eyebrow="Ways to join" title="Three pathways to the same six days."
        lead={`Self-Funded is open now. Fully Funded applications open on ${long(d.fully_funded_opens)}. Every delegate joins the same programme and competition.`}>
        <div className="btn-row"><Link className="btn btn-sky" href="/self-funded" data-track="explore_click">Reserve a Self-Funded seat</Link><a className="btn btn-secondary" href="#compare">Compare</a></div>
      </PageHero>
      <section className="section">
        <div className="wrap">
          <div className="head side"><div><Eyebrow>Pathways</Eyebrow><h2>Pick the one that fits.</h2></div><CurrencyToggle /></div>
          <Pathways s={s} />
        </div>
      </section>
      <section className="section alt" id="compare">
        <div className="wrap">
          <div className="head"><Eyebrow>Side by side</Eyebrow><h2>Compare the pathways.</h2></div>
          <div className="table-wrap">
            <table className="t t-ways">
              <thead><tr><th scope="col"><span className="sr-only">Question</span></th><th scope="col" className="col-lead">Self-Funded</th><th scope="col">Fully Funded</th><th scope="col">Project Mentoring</th></tr></thead>
              <tbody>{rows.map(([k, sf, ff, mt]) => <tr key={k}><th scope="row" style={{ textTransform: "none", letterSpacing: 0, fontSize: 14, color: "var(--ink)" }}>{k}</th><td className="col-lead">{sf}</td><td>{ff}</td><td>{mt}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="small muted" style={{ marginTop: 16 }}>Prices are per delegate. Indonesian participants pay the IDR price; international participants pay the USD price. Elco Pro is priced in IDR for everyone. {MENTORING.total} mentoring sessions ({MENTORING.format}), {fmtRange(d.mentoring_start, d.mentoring_end)}.</p>
        </div>
      </section>
      <section className="section">
        <div className="wrap narrow" style={{ maxWidth: 880 }}>
          <div className="head"><Eyebrow>Good to know</Eyebrow><h2>Wait, or register now?</h2></div>
          <FaqList items={defaultFaq(s).filter((f) => f.group === "Ways to join" && f.q !== "What are the ways to join?")} />
        </div>
      </section>
      <FinalCta title="Can you cover the fee? Take your seat now." body={openingLine(s)} />
    </>
  );
}
