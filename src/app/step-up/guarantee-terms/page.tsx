import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicSupabase } from "@/lib/supabase/public";
import { GUARANTEE as G, STEPUP_PATH, idr } from "@/lib/stepup/content";

// Terms of the Step Up Guarantee Track. The page exists only while the package is active (row-level security hides
// inactive packages from visitors). Draft wording: have legal counsel review it before activating the package.
export const metadata: Metadata = { title: "Step Up Guarantee Track terms", robots: { index: false } };
export const dynamic = "force-dynamic";

const SECTIONS: [string, string[]][] = [
  ["Price", [
    `The Guarantee Track costs ${idr(G.price)}. An early-bird price applies until the deadline shown on the Step Up page.`,
    `${idr(G.courseFee)} of what you pay is the course fee. Everything you paid above the course fee is the guarantee fee: for example ${idr(G.price - G.courseFee)} at the normal price.`,
    "The course fee follows the programme refund rules and is not refunded once week 1 has started.",
  ]],
  ["What is guaranteed", [
    `The ${G.slots} top performers of the Guarantee Track in a cohort are guaranteed a paid remote internship with a partner company.`,
    `Pay is SGD ${G.payMinSgd} to ${G.payMaxSgd} a month, set by the company for the role. Exchange rates and transfer fees are outside our control.`,
    "Participants outside the top performers are not guaranteed a placement.",
  ]],
  ["How top performers are chosen", [
    "You need at least 90% attendance, every task submitted, and a completed mock interview.",
    "Eligible participants are ranked on their final task score and mock interview score. Rankings are announced within 7 days after the programme ends.",
  ]],
  ["When the guarantee fee is refunded", [
    "You are refunded 100% of the guarantee fee if you are not among the top performers.",
    `You are also refunded 100% of the guarantee fee if you are a top performer and receive no suitable offer within ${G.offerWindowDays} days after the programme ends.`,
    `A suitable offer is remote, pays at least SGD ${G.payMinSgd} a month and matches one of the up to three roles you chose when you registered.`,
    "Refunds are paid within 14 working days to an account in your name.",
  ]],
  ["When it is not refunded", [
    "If you turn down a suitable offer, miss a scheduled interview without telling us beforehand, or gave false information.",
  ]],
];

export default async function GuaranteeTermsPage() {
  const { data } = await publicSupabase().from("stepup_packages").select("code").eq("code", "guarantee").eq("active", true).maybeSingle();
  if (!data) notFound();
  return (
    <main className="mx-auto max-w-[760px] px-5 py-12 text-[#2F4157]" data-testid="stepup-guarantee-terms">
      <h1 className="text-3xl font-extrabold text-[#1A2534]">Step Up Guarantee Track terms</h1>
      <p className="mt-3">Offered by PT English Space Berkah Indonesia (IELSco).</p>
      {SECTIONS.map(([title, items]) => (
        <section key={title} className="mt-8">
          <h2 className="text-xl font-bold text-[#1A2534]">{title}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">{items.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      ))}
      <p className="mt-10"><Link href={STEPUP_PATH} className="font-semibold underline">Back to Step Up</Link></p>
    </main>
  );
}
