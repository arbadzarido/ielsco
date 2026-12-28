// Published programme copy and default CMS content. Everything here is a programme fact from the GIF Summer 2027 brief
// or a verifiable record of GIF 2026; nothing is invented. Admins can replace FAQ, mentors, testimonials and photos in
// Admin → Content (stored in gif.content and read through getContent()).
import { DEFAULT_SETTINGS, mentoringFeeConfirmed, mentoringPrice, promoted, type Money, type Pathway, type Settings } from "./settings.ts";
import { fmtRange } from "./format.ts";

// primary: shown in the desktop header bar (IELSco keeps the bar short); every item appears in the mobile menu and footer.
// All three pathways are public (28 Dec 2026). The bar keeps Self-Funded, the pathway open now, plus "Ways to join" for all three.
export const NAV: { href: string; label: string; primary?: boolean }[] = [
  { href: "/", label: "Home" },
  { href: "/program", label: "Program", primary: true },
  { href: "/competition", label: "Competition", primary: true },
  { href: "/self-funded", label: "Self-Funded", primary: true },
  { href: "/opportunities", label: "Ways to join", primary: true },
  { href: "/fully-funded", label: "Fully Funded" },
  { href: "/mentoring", label: "Project Mentoring" },
  { href: "/about", label: "About", primary: true },
  { href: "/previous-gif", label: "Previous GIF" },
  { href: "/sponsorship", label: "Sponsorship Support" },
  { href: "/partners", label: "For institutions" },
  { href: "/faq", label: "FAQ", primary: true },
];

// ── Competition (founder clarification, 24 Nov 2026) ──────────────────────────────────────────────────────────────
// USD 5,000 is the TOTAL prize pool across four award levels and ten award recipients, all from the Top 10 finalists.
// Not decided yet (do not publish an invented answer): the amount per award level, individual vs team awards and how a
// team's prize is shared, the final scorecard, the Public Choice Award and public voting, disbursement terms, the venue.
// Instagram (25 Nov 2026): @iels.co is IELSco's main account and always comes first; @gif.ielsco is the official GIF
// account, for GIF-specific updates only.
export const INSTAGRAM = {
  main: { handle: "@iels.co", url: "https://www.instagram.com/iels.co/" },
  gif: { handle: "@gif.ielsco", url: "https://www.instagram.com/gif.ielsco/" },
} as const;

export const COMPETITION = {
  prizePoolUsd: 5000,
  finalists: 10,
  finale: { date: "2027-07-31", day: 5, country: "Thailand", name: "Global Impact Conference & Innovation Expo" },
  stages: [
    { n: 1, country: "Singapore", flag: "🇸🇬", title: "Business Model Blueprint", weight: 25,
      body: "Turn your idea into a business model for a social-impact project: the problem, the people it serves, the solution and how it keeps going." },
    { n: 2, country: "Malaysia", flag: "🇲🇾", title: "ASEAN Youth SDGs Semi-Final Pitching Battle", weight: 35,
      body: "Pitch your project and the Sustainable Development Goals it works towards. After the Singapore and Malaysia stages, ten finalists are selected for the Grand Finale." },
    { n: 3, country: "Thailand", flag: "🇹🇭", title: "Public Innovation Booth Expo & Live Demo", weight: 40,
      body: "The Top 10 pitch on the main conference stage and exhibit their projects at innovation booths, with live demonstrations for visitors and judges." },
  ],
  // Highest first. The split of the pool between levels is subject to management approval.
  awards: [
    { level: "Grand Award", recipients: 1 },
    { level: "Gold Award", recipients: 2 },
    { level: "Silver Award", recipients: 3 },
    { level: "Bronze Award", recipients: 4 },
  ],
} as const;

export type Photo = { src: string; alt: string; caption: string; w: number; h: number };
// GIF 2026 photographs supplied by IELSco (Batch 2, Singapore, November 2026).
export const PHOTOS: Record<string, Photo> = {
  nusSign: { src: "/photos/nus-sign.jpg", alt: "GIF 2026 delegates in white fellowship T-shirts sitting in two rows in front of the orange #NUS sign on campus", caption: "GIF 2026 delegates at the National University of Singapore campus.", w: 720, h: 1280 },
  nusSelfie: { src: "/photos/nus-selfie.jpg", alt: "Selfie of smiling GIF 2026 delegates on the NUS campus lawn, the #NUS sign and a residential tower behind them", caption: "Campus day, NUS, Singapore.", w: 720, h: 1280 },
  classroom: { src: "/photos/classroom-group.jpg", alt: "GIF 2026 delegates in fellowship T-shirts posing in a seminar room in front of a projected slide", caption: "Project incubation session, GIF 2026.", w: 720, h: 1280 },
  awarding: { src: "/photos/day3-awarding.jpg", alt: "Delegates holding certificates of achievement under a slide reading Four teams, Twelve delegates, One connected generation", caption: "Awarding: four teams, twelve delegates.", w: 720, h: 1280 },
  grandAward: { src: "/photos/grand-award-rayyan.jpg", alt: "Muhammad Rayyan Alvaro speaking into a microphone while holding his GIF 2026 Grand Award certificate", caption: "Muhammad Rayyan Alvaro, Grand Award, GIF 2026.", w: 960, h: 1200 },
  grandAwardGroup: { src: "/photos/grand-award-group.jpg", alt: "GIF 2026 delegates with their certificates, all pointing at Muhammad Rayyan Alvaro, who holds the Grand Award certificate", caption: "19 November 2026, Singapore. Everyone knew who to point at.", w: 1200, h: 780 },
  jewel: { src: "/photos/jewel-changi.jpg", alt: "Group selfie of GIF 2026 delegates at Jewel Changi Airport with the indoor waterfall behind them", caption: "Arrival at Jewel Changi Airport.", w: 960, h: 1280 },
  marina: { src: "/photos/marina-bay-night.jpg", alt: "Night-time group selfie of delegates on the Marina Bay waterfront with Marina Bay Sands lit up behind them", caption: "Evening at Marina Bay.", w: 960, h: 1280 },
  mrt: { src: "/photos/mrt-mirror.jpg", alt: "Delegates taking a mirror selfie in a Singapore MRT station passage lined with flower murals", caption: "Getting around Singapore by MRT.", w: 720, h: 1280 },
  museumGroup: { src: "/photos/museum-group.jpg", alt: "Delegates posing on the wooden floor of an art gallery in front of large Southeast Asian paintings", caption: "Gallery visit, Singapore.", w: 1280, h: 960 },
  museumSelfie: { src: "/photos/museum-selfie.jpg", alt: "Selfie of delegates in an art gallery with a large painting of figures in red behind them", caption: "Culture and conversation between sessions.", w: 960, h: 1280 },
};

// pathway: shown only while that pathway is promoted. No pathway = everyone. Dates come from the settings.
type KeyDate = { date: string; end?: string; label: string; key: boolean; pathway?: Pathway };
export function keyDates(s: Settings): KeyDate[] {
  const d = s.dates;
  const all: (KeyDate | null)[] = [
    { date: d.self_funded_opens, end: d.self_funded_registration_close ?? undefined, label: `Self-Funded registration: ${s.slots.self_funded_early} Super Early Bird places, then ${s.slots.self_funded_regular} Regular places`, key: true, pathway: "self_funded" },
    { date: d.fully_funded_opens, end: d.phase1_close, label: "Fully Funded applications (Phase 1)", key: true, pathway: "fully_funded" },
    { date: d.mentoring_start, end: d.mentoring_end, label: `Project Mentoring: ${MENTORING.total} online sessions`, key: false, pathway: "mentoring" },
    { date: d.phase2_open, end: d.phase2_close, label: "Phase 2: project essay and pitch deck", key: false, pathway: "fully_funded" },
    { date: d.phase3_open, end: d.phase3_submit_close, label: "Phase 3: interview and project presentation", key: false, pathway: "fully_funded" },
    { date: d.results, label: "Funding results", key: true, pathway: "fully_funded" },
    { date: d.preparation_start, end: d.preparation_end, label: "Pre-departure preparation: payment, visa, travel, insurance, orientation", key: false },
    d.balance_due ? { date: d.balance_due, label: "Balance payment deadline", key: false } : null,
    { date: d.programme_start, end: d.programme_end, label: "GIF Summer 2027: Singapore → Malaysia → Thailand", key: true },
    { date: COMPETITION.finale.date, label: "Grand Finale in Thailand: the Top 10 at the Global Impact Conference & Innovation Expo", key: true },
  ];
  return all.filter((x): x is KeyDate => !!x && (!x.pathway || promoted(s, x.pathway)));
}

export type Faq = { q: string; a: string; group: string };

const idr = (n: number) => `IDR ${new Intl.NumberFormat("en-US").format(n)}`;
const usd = (n: number) => `USD ${new Intl.NumberFormat("en-US").format(n)}`;
const pair = (m: Money) => `${usd(m.USD)} (international) / ${idr(m.IDR)} (Indonesian)`;
const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)) : "to be announced");

// The default FAQ, built from the programme settings so prices and dates always match checkout. Admins can replace it
// in Admin → Content (a stored FAQ is used as written).
// IDR minimum in USD at the card rate, rounded up to the cent (IDR 2,500,000 at 18,500 → 135.14). Mirrors lib/pricing minInstallment.
const minInstallmentUsd = (s: Settings) => (Math.ceil((s.payments.min_installment_idr / s.payments.usd_idr_card_rate) * 100) / 100).toFixed(2);

export function defaultFaq(s: Settings): Faq[] {
  const p = s.prices;
  const pf = p.partial_funded_payable;
  const pool = `USD ${COMPETITION.prizePoolUsd.toLocaleString("en-US")}`;
  return [
    { group: "Programme", q: "What is GIF Summer 2027?", a: "The Global Impact Fellowship Summer 2027 is a 6-day, 5-night international youth programme by IELSco, from 27 July to 1 August 2027, travelling from Singapore through Malaysia to Thailand. Delegates develop a social-impact project through a three-stage competition that ends at the Global Impact Conference & Innovation Expo in Thailand." },
    { group: "Programme", q: "Who can join?", a: "High school, undergraduate and college students. You can apply individually or as a team of 2–3 people. Up to 100 delegates take part. The programme runs only if enough delegates confirm to cover its fixed costs; if it cannot run, the Refund & Cancellation Policy applies. Applicants under 18 can join with the written consent of a parent or legal guardian." },
    { group: "Programme", q: "Are NUS, Universiti Malaya and Prince of Songkla University partners?", a: "Not yet. Campus engagement with these universities is planned, subject to confirmation. We will mark each one as confirmed on this site only once it is agreed in writing, and we do not use their logos or say \"in partnership with\" before then. Nothing on this site should be read as an endorsement by these universities." },
    { group: "Competition", q: "What is the USD 5,000 prize pool?", a: `${pool} is the total prize pool of the GIF Summer 2027 competition, shared across four award levels: 1 Grand Award, 2 Gold Awards, 3 Silver Awards and 4 Bronze Awards, ten award recipients in all. It is not a single USD 5,000 prize, the levels do not receive equal amounts, and the amount for each level will be announced before the programme.` },
    { group: "Competition", q: "Who can win an award?", a: `Awards go to the Top ${COMPETITION.finalists} finalists, who are selected after the Singapore and Malaysia stages. Taking part does not guarantee a place in the Top ${COMPETITION.finalists} or any prize money.` },
    { group: "Competition", q: "How is the competition scored?", a: COMPETITION.stages.map((st) => `${st.country}, Stage ${st.n}: ${st.title} (${st.weight}%)`).join("; ") + ". Together, 100%. The detailed scorecard is shared with delegates before the programme." },
    { group: "Competition", q: "What happens at the Grand Finale?", a: "On 31 July 2027 (Day 5) in Thailand, the Top 10 present their projects on the main stage of the Global Impact Conference & Innovation Expo and exhibit them at innovation booths, where visitors can explore each project, see demonstrations, ask questions and give feedback. External judges score the final, and the awards come from the USD 5,000 prize pool. Conference talks take place in the same venue that day. The event is planned to be open to the public, subject to venue capacity, approvals and final arrangements." },
    { group: "Competition", q: "Are awards given to individuals or teams?", a: "This is being finalised, together with how a team shares its prize, the final judging criteria and how prizes are paid. We will publish these rules before the programme starts." },
    { group: "Ways to join", q: "What are the ways to join?", a: `There are three. 1) Self-Funded: direct registration, open now until ${day(s.dates.self_funded_registration_close)}; your seat is confirmed when your first payment is verified. 2) Fully Funded: a competitive selection for ${s.slots.fully_funded} Fully Funded and ${s.slots.partial_funded} Partial Funded places; applications run ${fmtRange(s.dates.fully_funded_opens, s.dates.phase1_close)}. 3) Project Mentoring: ${MENTORING.total} online sessions to develop your project, then straight to the final phase of the funding selection; registration opens on ${day(s.dates.mentoring_opens)}.` },
    { group: "Ways to join", q: "Should I wait for Fully Funded or register as Self-Funded now?", a: `If you can cover the fee, Self-Funded is the only pathway that gives you a confirmed seat now, and the ${s.slots.self_funded_early} Super Early Bird places are the lowest full fee. If you can only join with funding, apply for Fully Funded: it is competitive (${s.slots.fully_funded} Fully Funded and ${s.slots.partial_funded} Partial Funded places) and results come on ${day(s.dates.results)}. If you are not selected you can still register as Self-Funded until ${day(s.dates.self_funded_registration_close)}, at the fee available then and while places remain. The minimum deposit is generally non-refundable, so don't pay it if you can only join with funding.` },
    { group: "Ways to join", q: "Is the programme different for each pathway?", a: "No. Every delegate joins the same six days, the same three countries and the same competition. The pathway only decides how you get your place and what you pay." },
    { group: "Self-Funded", q: "How do I join GIF Summer 2027?", a: `Register as a Self-Funded delegate from your IELSco Dashboard: there is no essay, pitch deck or video. Your seat is confirmed once your first payment (the deposit) is verified. There are ${s.slots.self_funded_early} Super Early Bird places (${usd(p.self_funded_early_total.USD)} / ${idr(p.self_funded_early_total.IDR)}) and then ${s.slots.self_funded_regular} Regular places (${usd(p.self_funded_total.USD)} / ${idr(p.self_funded_total.IDR)}).` },
    { group: "Self-Funded", q: "How do the Super Early Bird places work?", a: `The first ${s.slots.self_funded_early} Self-Funded delegates whose first payment is verified pay the Super Early Bird fee. Everyone registers at the Regular fee; when your deposit is verified as one of the first ${s.slots.self_funded_early}, your fee is reduced automatically and your portal shows the new balance. The number of places left is shown on this site.` },
    { group: "Self-Funded", q: "What does the Self-Funded fee include?", a: (s.awards.self_funded_includes?.length
      ? `Included: ${s.awards.self_funded_includes.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join("; ")}. ${s.awards.self_funded_pending ? s.awards.self_funded_pending + " " : ""}`
      : "The full list of what the fee covers is in the programme description we send on request; ask us on WhatsApp or by email before you pay. ")
      + `Not included: ${s.awards.not_included.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(", ")}, visas, travel insurance and personal spending.` },
    { group: "Self-Funded", q: "Can high-school students join?", a: "Yes, from age 15 on 27 July 2027. Participants under 18 need written consent from a parent or guardian, an emergency and medical form, and travel insurance. School groups of 5 or more are asked to send one teacher. Details are on the Parental / Guardian Consent page." },
    { group: "Self-Funded", q: "Who supervises participants under 18?", a: "At least one adult GIF staff member for every 8 minors, never fewer than two adults with a group. Minors share rooms only with minors of the same gender, a staff member stays on the same floor, curfew is 22:00, and guardians are contacted within one hour of any incident." },
    { group: "Self-Funded", q: "Can I switch pathways later?", a: "Contact us before paying. After payment, a change is handled case by case under the Refund & Cancellation Policy." },
    { group: "Fully Funded", q: "Is Partial Funded a separate pathway?", a: "No. Partial Funded is one of the outcomes of the Fully Funded selection, together with Fully Funded and Not Selected." },
    { group: "Fully Funded", q: "What does Fully Funded cover?", a: `${s.awards.fully_funded_covers.join(", ")}. Not included: ${s.awards.not_included.join(", ").toLowerCase()}.` },
    { group: "Fully Funded", q: "What does Partial Funded mean?", a: pf ? `Partial Funded delegates pay a reduced participant contribution of ${pair(pf)} instead of the Self-Funded fee. ${s.awards.not_included.join(", ")} are not included.` : "The Partial Funded contribution is announced with the results." },
    { group: "Fully Funded", q: "Why does Phase 1 include Elco Pro?", a: `Phase 1 includes ${p.elco_pro_months} months of Elco Pro, IELSco's AI English practice app, for ${idr(p.elco_pro_idr)}. It is a product you use and keep, not an application fee, and you keep it whatever your selection result.` },
    { group: "Fully Funded", q: "What else is in Phase 1?", a: "Besides the online application and Elco Pro, each delegate completes a few social media tasks (follow @iels.co and @elco.ai, like the recruitment post, comment and tag 3 friends, and share it to your Story). You report them in your portal and our team verifies each one. Phase 1 is complete only when your Elco Pro payment and every task are verified." },
    { group: "Fully Funded", q: "What happens if a selected delegate withdraws?", a: "Their place goes to the next applicant on the waitlist, who has 7 days to accept the offer. If they do not accept within 7 days, the offer moves to the next person." },
    { group: "Fully Funded", q: "Is funding guaranteed?", a: `No. Places are competitive: ${s.slots.fully_funded} Fully Funded and ${s.slots.partial_funded} Partial Funded. Results are announced on ${day(s.dates.results)}.` },
    { group: "Fully Funded", q: "What happens in Phases 2 and 3?", a: `Phase 2 (${fmtRange(s.dates.phase2_open, s.dates.phase2_close)}): a project essay and a pitch deck of 10–12 slides. Phase 3 (${fmtRange(s.dates.phase3_open, s.dates.phase3_submit_close)}): an interview and a presentation of your project. You share a 3–5 minute project video in your portal, and we email your interview time.` },
    { group: "Mentoring", q: "How much is the mentoring?", a: mentoringFeeConfirmed(s) ? `${pair(mentoringPrice(s).price)}. The fee is per person, including for each member of a team.` : `The fee is announced when registration opens on ${day(s.dates.mentoring_opens)}. It is charged per person, including for each member of a team.` },
    { group: "Mentoring", q: "What do I get in the mentoring, and when?", a: `${MENTORING.total} online sessions: ${MENTORING.format}. They run ${fmtRange(s.dates.mentoring_start, s.dates.mentoring_end)}, and four dates are already fixed: ${MENTORING_STAGES.map(([d]) => day(d)).join("; ")}. ${mentoringTimetable(s)}` },
    { group: "Mentoring", q: "Who runs the mentoring sessions?", a: "Guest speakers lead the 5 speaker sessions, and mentors guide the 10 small-group sessions. Names and profiles are published once each person confirms in writing." },
    { group: "Mentoring", q: "How does the mentoring shortcut work?", a: "Mentees skip Phases 1 and 2 and go straight to Phase 3, where they are evaluated in exactly the same way as everyone else." },
    { group: "Mentoring", q: "What is the cashback?", a: `If a mentee is later selected: ${pair(s.cashback.fully_funded)} for Fully Funded, or ${pair(s.cashback.partial_funded)} for Partial Funded. It is paid within 30 days after results are published and we have verified your identity, enrolment and mentoring payment, by bank transfer to an account in your name. If not selected, you keep the full mentoring programme and no cashback applies.` },
    { group: "Payments", q: "Which currency will I pay in?", a: "Indonesian participants pay the IDR price; international participants pay the USD price. Which one applies is set by the nationality you give in your application and shown in your portal. These are two separate published prices, not exchange-rate conversions; the only conversion is for an international participant who chooses to pay a USD item by card." },
    { group: "Payments", q: "How do I pay?", a: `IDR payments are made online through Midtrans; the methods offered are the ones shown on the Midtrans payment page for our account. For USD items you can request an invoice and pay by international bank transfer, verified by IELSco finance${s.payments.international_cards !== false ? `, or pay by Visa or Mastercard through Midtrans, which charges in IDR at a fixed rate of USD 1 = IDR ${s.payments.usd_idr_card_rate.toLocaleString("en-US")} (your USD price doesn't change; card acceptance depends on Midtrans and your bank)` : ""}. A payment counts only after it is verified.` },
    { group: "Payments", q: "When is my seat confirmed?", a: `When your first payment (the deposit) is verified, subject to available places. You choose the amount: at least IDR ${s.payments.min_installment_idr.toLocaleString("en-US")} (USD ${minInstallmentUsd(s)} at USD 1 = IDR ${s.payments.usd_idr_card_rate.toLocaleString("en-US")}), up to the full fee. Pay it within ${s.dates.deposit_due_days ?? 7} days of registering. The rest can be paid in installments of at least the same amount (a last, smaller payment is fine) by ${day(s.dates.balance_due)}.` },
    { group: "Payments", q: "Can I get a refund?", a: "It depends on what you paid for and when. Read the Refund & Cancellation Policy before paying; you accept it as part of your application." },
    { group: "Travel", q: "Do I need a visa?", a: "It depends on your passport; your application asks for your nationality so you can check before you pay. You are responsible for your passport and visas. On request, we provide a supporting letter and the programme itinerary during pre-departure preparation (8 June – 26 July 2027), but we cannot guarantee any visa decision." },
    { group: "Travel", q: "Do I need travel insurance?", a: "Yes, travel and health cover for the whole programme in all three countries is required. For Indonesian participants, IELSco plans to arrange a group travel insurance policy; participants of other nationalities arrange their own. The minimum cover is confirmed with the insurer and shared during preparation." },
    { group: "Travel", q: "Where do delegates stay?", a: "In hostel or dormitory-style rooms of 4 to 6 people, shared with delegates of the same gender. Minors share rooms only with minors of the same gender and age band." },
    { group: "Travel", q: "What happens if a host or a country falls through?", a: "If a planned university host is not available, we replace that visit with another activity in the same city. If a whole country has to be dropped, we follow the Terms and Conditions and the Refund Policy." },
    { group: "After the programme", q: "What do delegates receive, and where do alumni stay in touch?", a: "Every delegate who completes the programme receives an IELSco certificate. A partner is named on a certificate or award only with its written permission. GIF alumni stay connected inside IELS Circle, the IELSco community." },
    { group: "Sponsorship", q: "Can IELSco help me find a sponsor?", a: "We can prepare documentation (for example an invitation letter and programme description) for you to approach sponsors. We do not guarantee sponsorship." },
  ];
}

// FAQ groups about a pathway the campaign doesn't promote are left out of the public FAQ (stored FAQs too).
export function visibleFaq(items: Faq[], s: Settings): Faq[] {
  return items.filter((f) => !(((f.group === "Fully Funded" || f.group === "Pathways" || f.group === "Funding") && !promoted(s, "fully_funded")) || (f.group === "Mentoring" && !promoted(s, "mentoring"))));
}

// Project Mentoring (Founder, 28 Dec 2026): 15 online sessions, 5 with speakers and 10 small-group sessions with a mentor, between
// mentoring_start and mentoring_end. Four Saturdays are fixed (Company OS TL-166 to TL-169); the other dates are not set yet.
export const MENTORING = { speaker: 5, group: 10, total: 15, format: "5 speaker sessions and 10 small-group mentoring sessions" } as const;
export const mentoringTimetable = (s: Settings) => `The full timetable is published before registration opens on ${day(s.dates.mentoring_opens)}.`;

// The four stages of the programme, each with its fixed Saturday.
export const MENTORING_STAGES = [
  ["2027-03-20", "From a cause you care about to a problem worth solving", "Problem identification, design thinking, research"],
  ["2027-03-27", "From idea to a solution you can test", "Ideation, prototyping, feedback"],
  ["2027-04-03", "Making it work and making it last", "Business model, impact measurement, sustainability"],
  ["2027-04-10", "Pitching your project", "Pitch deck, storytelling, delivery, Q&A"],
] as const;

export const SELECTION_CRITERIA = [
  ["Problem identification", "A real, specific problem, understood with evidence and from the perspective of the people it affects."],
  ["Innovation", "A fresh approach, or a known approach adapted well to a new context."],
  ["Impact", "Clear, measurable change for the people and community you serve."],
  ["Feasibility", "A plan you can actually carry out with realistic resources and steps."],
  ["Sustainability", "How the project keeps going and growing after the programme."],
  ["Leadership and teamwork", "Ownership, initiative and, for teams, how you work together."],
  ["Presentation", "Clarity and persuasiveness of your essay, deck and video pitch."],
] as const;



export type Mentor = { name: string; role: string; org: string; photo?: string; bio?: string };
// Only status "approved" with recorded written consent is ever published. Pending slots hold the place for real quotes.
export type Testimonial = { quote: string; name: string; role: string; consent: boolean; status?: "pending" | "approved"; consent_reference?: string; photo?: string };
// What delegates said on camera in Singapore, November 2026. Fillers and slips are removed; the words and the meaning are theirs.
const VOICE = { consent: true, status: "approved" as const, consent_reference: "Founder confirmation, 25 Nov 2026: names, faces and quotes" };
export const GIF_2026_VOICES: Testimonial[] = [
  { ...VOICE, name: "Muhammad Rayyan Alvaro", role: "SMA Cahaya Rancamaya", photo: "/photos/voices/rayyan.jpg",
    quote: "It's a very good program to bond and build a network. It's a very unique experience, actually. We got the opportunity to study in the NUS environment, and that was really great." },
  { ...VOICE, name: "Denver Wijaya", role: "SMA Wardaya", photo: "/photos/voices/denver.jpg",
    quote: "What I liked the most was visiting NUS, and there's a lot of food here! It's fun, and it's quite challenging. You have to present your idea and a social problem." },
  { ...VOICE, name: "Muhammad Osmar Zaidan Al Wafi", role: "Universitas Lambung Mangkurat", photo: "/photos/voices/osmar.jpg",
    quote: "I think it's very good, because we got to learn at the National University of Singapore and meet NUS graduates. We talked about how to create a project and how to sustain it." },
  { ...VOICE, name: "Agha Mahya Dayuga", role: "Pesantren Teknologi Majapahit", photo: "/photos/voices/agha.jpg",
    quote: "It's really great, you know. I met new friends and learned about new things, like project ideation, and a lot more." },
  { ...VOICE, name: "Muhammad Haidar Naufal Al Amien", role: "SMA Islam Sabilillah Malang", photo: "/photos/voices/al.jpg",
    quote: "I like how they introduced the program to us. The materials were really beneficial, and I like that they want us to have an international impact." },
  { ...VOICE, name: "Xaviera Valentina Tandianto", role: "Satya Wacana Christian University", photo: "/photos/voices/xaviera.jpg",
    quote: "I got a lot of new friends. Awesome, awesome people." },
];

export type ContentKeys = { faq: Faq[]; mentors: Mentor[]; testimonials: Testimonial[]; photos: Photo[] };
export const CONTENT_DEFAULTS: ContentKeys = { faq: defaultFaq(DEFAULT_SETTINGS), mentors: [], testimonials: GIF_2026_VOICES, photos: Object.values(PHOTOS) };

export const ELCO_PRO_FEATURES = [
  "Placement check and a Daily Study Plan",
  "Learn activities for speaking, listening, reading and writing",
  "Elco Chat and Elco Call (spoken practice), with Pro allowances",
  "Feedback checks on your speaking and writing",
  "Look Up, Elco Help, a daily journal, vocabulary and progress tracking",
  "IELSco Daily Speaking Club and 4 mentoring sessions a month when you link your IELSco account",
];
