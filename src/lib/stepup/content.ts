// Step Up programme content shared by the public page (/step-up), the participant dashboard (/dashboard/step-up) and the
// Company OS module (/os/step-up). Source: Step Up Programme Design v0.1 and PRD v0.1 (Company OS DOC-0163, DOC-0164).
// Prices, dates and package benefits are NOT here: they come from the database (stepup_packages, stepup_cohorts).

export const STEPUP_PATH = "/step-up";
export const STEPUP_DASHBOARD = "/dashboard/step-up";

export const WEEKS = [
  {
    n: 1, title: "English and career foundation",
    learn: ["Workplace English foundations", "How international internships hire", "Introducing yourself professionally (workshop)"],
    task: "English self-assessment, career interest map and a written career goal",
  },
  {
    n: 2, title: "Industry and professional skills",
    learn: ["A guest speaker from the industry participants choose most", "Professional email writing", "Meeting and collaboration English (workshop)"],
    task: "Industry vocabulary set and a short practical assignment for your chosen industry",
  },
  {
    n: 3, title: "Application preparation",
    learn: ["CV and cover letter in English", "LinkedIn basics", "Interview English and the STAR method (workshop)"],
    task: "CV draft, updated LinkedIn profile and one recorded video interview answer",
  },
  {
    n: 4, title: "Opportunity matching and applications",
    learn: ["How to apply, follow up and prepare for interviews", "Matched opportunities for Professional and Elite", "Readiness review with your mentor"],
    task: "Apply to at least two opportunities and track them in your dashboard",
  },
] as const;

// The six learning areas, each drawn from the WEEKS curriculum above (no component outside the programme plan).
export const LEARN = [
  { key: "english", t: "English for professional communication", d: "Workplace English, professional emails and the English of meetings and collaboration.", weeks: "Weeks 1 and 2" },
  { key: "goals", t: "Career exploration and goal setting", d: "How international internships hire, your career interest map and a written goal: role, industry and country.", weeks: "Week 1" },
  { key: "workplace", t: "Professional and workplace skills", d: "Introducing yourself professionally, industry vocabulary and a guest speaker from the industry you choose.", weeks: "Weeks 1 and 2" },
  { key: "cv", t: "CV and LinkedIn", d: "A one-page CV and cover letter in English and a LinkedIn profile that recruiters can read in seconds.", weeks: "Week 3" },
  { key: "interview", t: "Interview preparation", d: "Interview English, the STAR method and a recorded video answer you get feedback on.", weeks: "Week 3" },
  { key: "readiness", t: "Internship readiness", d: "How to apply, follow up and prepare, then real applications tracked in your dashboard.", weeks: "Week 4" },
] as const;

export const OUTCOMES = [
  "A written career goal: target role, industry and country",
  "A one-page CV and a LinkedIn profile in professional English",
  "Practised English answers to common interview questions, including a recorded video answer",
  "At least two real applications, tracked in your Step Up dashboard",
  "A plan for your next 30 days",
];

export const JOURNEY = [
  ["Register", "Choose a package and tell us your English level, career goals and internship preferences. Your answers save as you go."],
  ["Pay securely", "Pay with Midtrans: bank transfer, QRIS, e-wallets or cards. Your place is confirmed only after the payment is verified."],
  ["Prepare for four weeks", "Live sessions, workshops, practical tasks and daily English practice, with your schedule shown in your own time zone."],
  ["Apply with support", "Apply to curated, verified opportunities and track every application, interview and offer in one dashboard."],
] as const;

export const ELIGIBILITY = [
  "University students and fresh graduates (up to two years after graduation)",
  "Intermediate English or above is helpful, but not required: the programme is in English and helps you improve",
  "About 4 to 6 hours a week for live sessions and tasks",
  "18 or older (younger participants follow IELSco's minors policy with a guardian's consent)",
];

export const FAQ = [
  { q: "Will I get an internship?", a: "We can't promise one. Step Up prepares you, gives you access to curated opportunities and supports your applications, but employers decide who they hire. Some opportunities may not match every preference you give us." },
  { q: "Where do the opportunities come from?", a: "From employers who have agreed to receive Step Up candidates and from open vacancies we check on the employer's own website. We only show you opportunities that are confirmed or verified. We never present a lead or an unconfirmed company as a vacancy." },
  { q: "How much time does it take?", a: "About 4 to 6 hours a week: one live core session, workshops for Professional and Elite, and practical tasks. Everything is online, and session times are shown in your own time zone." },
  { q: "Do I need good English already?", a: "No. Intermediate English helps, but the programme is designed to improve your professional English. Tell us your level when you register." },
  { q: "What's the difference between the packages?", a: "All packages include the live core sessions, materials, community, templates and the opportunity board. Professional adds workshops, CV and LinkedIn review, a group mock interview, a matched shortlist and Elco Pro. Elite adds one-to-one consultation and mock interview, personalised matching with application review, and support after the programme." },
  { q: "When is the early-bird price available?", a: "Until the early-bird deadline shown on this page. After it, the standard price applies. The price you pay is fixed when you start your payment." },
  { q: "Can I get a refund?", a: "The refund rules are in the programme terms you read and accept before you pay." },
  { q: "Will my data be shared with employers?", a: "Only with your permission, for a specific application. We use your answers to prepare you and to match opportunities." },
];

// Registration form options (only fields with an operational purpose; see PRD §Registration).
export const EDUCATION = ["University student (year 1 to 2)", "University student (year 3 or above)", "Final-year student", "Fresh graduate (up to 2 years)", "Working professional", "Other"];
export const ENGLISH_LEVELS = [
  ["A2", "Basic: I understand simple everyday English"],
  ["B1", "Intermediate: I can handle familiar topics"],
  ["B2", "Upper intermediate: I can discuss work topics with some effort"],
  ["C1", "Advanced: I'm comfortable in professional English"],
] as const;
export const CONFIDENCE = ["Very nervous", "A bit nervous", "Fairly confident", "Confident"];
export const INDUSTRIES = ["Technology", "Business", "Marketing", "Finance", "Education", "Hospitality", "Human Resources", "Operations", "Creative industries", "Other"];
export const ROLES = ["Marketing Intern", "Business Development Intern", "Data Analyst Intern", "Software Development Intern", "HR Intern", "Research Intern", "Content Creator Intern", "Operations Intern"];
export const WORK_MODES = [["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "On-site"]] as const;
export const COUNTRIES = ["Indonesia", "Singapore", "Malaysia", "Thailand", "Philippines", "Vietnam", "Japan", "South Korea", "Australia", "Anywhere (remote)"];
export const AVAILABILITY = ["Under 10 hours a week", "10 to 20 hours a week", "20 to 30 hours a week", "Full time"];
export const DURATIONS = ["1 to 2 months", "3 months", "4 to 6 months", "More than 6 months"];

export const REG_STATUS: Record<string, string> = {
  draft: "Registration in progress", submitted: "Registered, waiting for payment", paid: "Paid: you're in", completed: "Completed",
  withdrawn: "Withdrawn", cancelled: "Cancelled",
};
export const ORDER_STATUS: Record<string, string> = {
  created: "Starting", pending: "Waiting for payment", paid: "Paid", failed: "Failed", expired: "Expired", cancelled: "Cancelled",
  refunded: "Refunded", partially_refunded: "Partly refunded",
};
export const APP_STATUS: Record<string, string> = {
  recommended: "Recommended", saved: "Saved", application_pending: "Preparing", applied: "Applied", shortlisted: "Shortlisted",
  interview_scheduled: "Interview scheduled", interview_completed: "Interview done", offer_received: "Offer received", offer_accepted: "Offer accepted",
  internship_started: "Internship started", internship_completed: "Internship completed", not_selected: "Not selected", withdrawn: "Withdrawn",
};
export const APP_STATUSES = Object.keys(APP_STATUS);
export const READINESS: Record<string, string> = { not_assessed: "Not assessed yet", in_progress: "In progress", career_ready: "Career Ready", needs_work: "Needs more work" };
export const VERIFICATION: Record<string, string> = {
  confirmed_partner: "Confirmed partner", verified_public: "Verified public vacancy", external: "External listing (unchecked)", lead: "Employer lead", pipeline: "Internal pipeline",
};
export const SESSION_KINDS: Record<string, string> = {
  core: "Core session", workshop: "Workshop", speaker: "Guest speaker", mock_interview: "Mock interview", consultation: "Consultation", other: "Other",
};

export const idr = (n: number | null | undefined) => (n == null ? "–" : `Rp${Math.round(n).toLocaleString("en-US")}`);

export interface StepUpPackage { code: "starter" | "professional" | "elite" | "guarantee"; name: string; tagline: string | null; price_idr: number; benefits: string[]; elco_pro_months: number; sort: number }
export interface StepUpCohort {
  id: string; code: string; name: string; starts_on: string; ends_on: string; registration_opens_at: string | null; registration_closes_at: string | null;
  early_bird_ends_at: string | null; early_bird_percent: number; capacity: number; elite_cap: number; status: string; community_url?: string | null; welcome_note?: string | null;
}
// Guarantee Track (the fourth package). Shown only while the package is active in the database.
export const GUARANTEE_TERMS_PATH = `${STEPUP_PATH}/guarantee-terms`;
export const GUARANTEE = { slots: 35, courseFee: 425_000, guaranteeFee: 1_075_000, payMinSgd: 600, payMaxSgd: 900, offerWindowDays: 60, partners: 143, placed: 113 } as const;
/** The Guarantee Track has one fixed price; the other packages can have an early-bird price. */
export const hasEarlyBird = (code: StepUpPackage["code"]) => code !== "guarantee";

/** The early-bird price shown to visitors; the server recomputes it when the order is created. */
export function earlyBirdActive(c: Pick<StepUpCohort, "early_bird_ends_at" | "early_bird_percent"> | null | undefined, now = Date.now()) {
  return !!c?.early_bird_ends_at && c.early_bird_percent > 0 && now <= Date.parse(c.early_bird_ends_at);
}
export const earlyBirdPrice = (price: number, pct: number) => Math.round((price * (100 - pct)) / 100 / 1000) * 1000;
