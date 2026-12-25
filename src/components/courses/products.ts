// Elcourse packages: the single source of truth for names, prices and what each month includes. The public page, the
// registration form, the order summary and the learner dashboard all read from here. The database (course_plans, migration
// 20261219000000) holds the same prices and is what checkout charges; tests/ielscourse-journey.test.mjs keeps them equal.
//
// Structure approved by the founder on 30 Nov 2026: every package includes the same 8 public group class sessions a month.
// Studio and One ADD 4 sessions on top; they never replace the public classes.
import { WHATSAPP_URL } from "@/data/courses";

export type ProductId = "collective" | "studio" | "one";

export const COLLECTIVE_MONTHLY_IDR = 199000;
export const STUDIO_MONTHLY_IDR = 399000;
export const ONE_MONTHLY_IDR = 549000;
export const PUBLIC_SESSIONS_PER_MONTH = 8;
export const EXTRA_SESSIONS_PER_MONTH = 4;
export const PUBLIC_CLASS_TIMES = "Thursday 19:00 and Saturday 14:00 WIB";

export const IELSCOURSE_TAGLINE = "Learn English. Practice Daily. Connect Globally.";

export interface Package {
  id: ProductId;
  name: string;
  kind: string;
  priceIdr: number;
  price: string;
  /** One line that answers "who is this for". */
  forWho: string;
  /** What is added on top of the 8 public sessions (null for Collective). */
  extra: { sessions: number; label: string; detail: string } | null;
  points: string[];
  cta: string;
}

export const PACKAGES: Package[] = [
  {
    id: "collective", name: "Collective", kind: "Public Group Classes", priceIdr: COLLECTIVE_MONTHLY_IDR, price: "Rp199,000",
    forWho: "Structured classes and regular speaking practice at the lowest price.",
    extra: null,
    points: ["8 public group class sessions a month", "Structured General English curriculum", "Group conversation practice", "Elco AI while you are an active member", "IELS Circle included"],
    cta: "Choose Collective",
  },
  {
    id: "studio", name: "Studio", kind: "Semi-Private Small Group", priceIdr: STUDIO_MONTHLY_IDR, price: "Rp399,000",
    forWho: "The same public classes, plus a small group where the tutor knows your work.",
    extra: { sessions: EXTRA_SESSIONS_PER_MONTH, label: "4 semi-private sessions", detail: "in a group of 3 to 5 students" },
    points: ["4 extra semi-private sessions a month", "3 to 5 students per semi-private group", "More personal tutor attention", "Structured learning plan", "Elco AI while you are an active member", "IELS Circle included"],
    cta: "Choose Studio",
  },
  {
    id: "one", name: "One", kind: "Private 1-on-1 Tutoring", priceIdr: ONE_MONTHLY_IDR, price: "Rp549,000",
    forWho: "The same public classes, plus private sessions built around your goal.",
    extra: { sessions: EXTRA_SESSIONS_PER_MONTH, label: "4 private 1-on-1 sessions", detail: "with a dedicated mentor" },
    points: ["4 extra private 1-on-1 sessions a month", "Personalised learning with a dedicated mentor", "Personal learning roadmap and feedback", "Book private sessions at hours that suit you", "1 month of Elco AI included", "IELS Circle included"],
    cta: "Choose One",
  },
];

export const pkg = (id: ProductId) => PACKAGES.find((p) => p.id === id)!;

/** One-to-one help on IELSco = Elcourse One (the Rp90,000 single tutor session was retired on 25 Dec 2026). */
export const ONE_SUMMARY = `${EXTRA_SESSIONS_PER_MONTH} private 1-on-1 sessions and ${PUBLIC_SESSIONS_PER_MONTH} group classes a month, ${pkg("one").price} a month`;

/** "8 public sessions" or "8 public + 4 private sessions": the line every surface uses for what a month contains. */
export function monthContents(id: ProductId) {
  const p = pkg(id);
  return p.extra ? `${PUBLIC_SESSIONS_PER_MONTH} public group sessions + ${p.extra.label}` : `${PUBLIC_SESSIONS_PER_MONTH} public group sessions`;
}
export const sessionsPerMonth = (id: ProductId) => PUBLIC_SESSIONS_PER_MONTH + (pkg(id).extra?.sessions ?? 0);

export const COMPARISON_ROWS: { feature: string; collective: string; studio: string; one: string }[] = [
  { feature: "Public group classes", collective: "8 a month", studio: "8 a month", one: "8 a month" },
  { feature: "Extra sessions", collective: "None", studio: "4 semi-private a month", one: "4 private 1-on-1 a month" },
  { feature: "Sessions in a month", collective: "8", studio: "12", one: "12" },
  { feature: "Extra-session group size", collective: "Not included", studio: "3 to 5 students", one: "Just you" },
  { feature: "Tutor feedback", collective: "In class", studio: "More individual", one: "Personal, every session" },
  { feature: "Learning plan", collective: "General curriculum for your level", studio: "Small-group learning plan", one: "Personal roadmap" },
  { feature: "Public class times", collective: "Thu 19:00 + Sat 14:00 WIB", studio: "Thu 19:00 + Sat 14:00 WIB", one: "Thu 19:00 + Sat 14:00 WIB" },
  { feature: "Extra-session times", collective: "Not included", studio: "Booked around your group's free hours", one: "Booked around your free hours" },
  { feature: "Elco AI", collective: "While your month is active", studio: "While your month is active", one: "1 month included" },
  { feature: "IELS Circle", collective: "Included", studio: "Included", one: "Included" },
  { feature: "Price", collective: "Rp199,000 a month", studio: "Rp399,000 a month", one: "Rp549,000 a month" },
];

// Naming (Founder decision OD-0050, 21 Dec 2026): the first mention on any page, poster or caption uses the full name;
// after that "Elcourse" alone is fine. Never "IELS Course", "IELScourse" or "ELCourse".
export const ELCOURSE_FULL_NAME = "Elcourse: Live English Classes (A1–C1)";

export const PRODUCT_LABEL: Record<ProductId, string> = { collective: "Elcourse Collective", studio: "Elcourse Studio", one: "Elcourse One" };

export function helpMeChooseUrl() {
  return `${WHATSAPP_URL}?text=${encodeURIComponent("Hi IELSco, I'm not sure whether Elcourse Collective, Studio or One fits me. My goal and level: ")}`;
}
export function waitlistUrl(p: ProductId) {
  const msg = `Hi IELSco, please add me to the waiting list for the next Elcourse ${pkg(p).name} class. My level and preferred days and times: `;
  return `${WHATSAPP_URL}?text=${encodeURIComponent(msg)}`;
}
