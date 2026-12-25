// IELSco's five official projects for 2027 (Company OS portfolio: PRJ-0032, PRJ-0033, PRJ-0038, PRJ-0043, PRJ-0037).
// The single list behind Home and /dashboard/programs: every project appears, nothing else does. Edit text and links here.
// Step Up prices and dates: the offer published on 25 Dec 2026 (SU-DEC-004/005); /step-up reads the live values.
import { elcoHref } from "@/lib/elco";
import { ELCOURSE_FULL_NAME, PACKAGES } from "@/components/courses/products";
import { GIF_DASHBOARD_PATH, GIF_PROGRAMME, GIF_SITE_URL } from "@/lib/gif-summer-2027";

export type ProgramId = "iels-circle" | "gif" | "elcourse" | "step-up" | "elco-ai";

export interface ProgramAction {
  label: string;
  href: string;
  external?: boolean;
}

export interface Program {
  id: ProgramId;
  name: string;
  status: string;
  summary: string;
  points: string[];
  /** The first action is where the Home card goes. */
  actions: [ProgramAction, ...ProgramAction[]];
  note?: string;
  /** Natural full colour only, so the five covers share one tone (no navy duotone from images/site). */
  image: string;
  /** "contain" = artwork on a tinted background (Elco); photos fill the cover. */
  imageFit?: "contain";
  /** CSS object-position for tall photos, so faces stay in the crop. */
  imagePosition?: string;
}

// Step Up Cohort 1 early bird: 15% off until 24 January 2027, 23:59 WIB.
const STEPUP_EARLY_BIRD = Date.now() <= Date.parse("2027-01-24T23:59:00+07:00");

export const PROGRAMS: Program[] = [
  {
    id: "iels-circle",
    image: "/images/dashboard/program-circle.webp",
    name: "IELS Circle",
    status: "Free community",
    summary: "Our English speaking community for young people across Southeast Asia, with open sessions every Wednesday and Saturday.",
    points: ["Open speaking sessions every Wednesday and Saturday", "Meet learners with similar goals", "Elco Starter and Pro plans add the speaking club"],
    actions: [{ label: "Open IELS Circle", href: "/dashboard/circle" }],
  },
  {
    id: "gif",
    image: "/images/gif/nus-sign.jpg",
    imagePosition: "50% 62%",
    name: `Global Impact Fellowship (GIF) ${GIF_PROGRAMME.edition}`,
    status: `${GIF_PROGRAMME.dates} · Registration open`,
    summary: "A six-day youth programme through Singapore, Malaysia and Thailand. Build a social-impact project and compete for a USD 5,000 total prize pool.",
    points: ["Six days across Singapore, Malaysia and Thailand", "A social-impact project, developed through a three-stage competition", "Ten finalists pitch at the Grand Finale in Thailand"],
    actions: [
      { label: "Open GIF", href: GIF_DASHBOARD_PATH },
      { label: "GIF website", href: GIF_SITE_URL, external: true },
    ],
  },
  {
    id: "elcourse",
    image: "/images/dashboard/stock/material-video.jpg",
    name: ELCOURSE_FULL_NAME,
    status: `From ${PACKAGES[0].price} a month`,
    summary: "Live online English classes at your level, with a tutor, regular speaking practice and Elco AI between classes.",
    points: PACKAGES.map((p) => `${p.name}: ${p.kind}, ${p.price} a month`),
    actions: [
      { label: "Open Elcourse", href: "/dashboard/courses" },
      { label: "Compare packages", href: "/products/courses" },
    ],
  },
  {
    id: "step-up",
    image: "/images/dashboard/stock/opp-jobs-abroad.jpg",
    name: "Step Up",
    status: STEPUP_EARLY_BIRD ? "Early bird from Rp85,000 until 24 January" : "From Rp100,000",
    summary: "A one-month online programme that prepares you to apply for internships in English: CV and LinkedIn, interviews and application support. Cohort 1 runs 1 to 28 February 2027.",
    points: [
      "Starter, Professional and Elite: Rp100,000, Rp200,000 and Rp500,000 for the whole cohort",
      ...(STEPUP_EARLY_BIRD ? ["Early bird, 15% off: Rp85,000, Rp170,000 and Rp425,000 until 24 January 2027"] : []),
      "Curated internship opportunities and application support",
    ],
    actions: [{ label: "Explore Step Up", href: "/dashboard/step-up" }],
    note: "Step Up prepares you to apply. It doesn't guarantee a placement, a job or a salary.",
  },
  {
    id: "elco-ai",
    image: "/images/elco/poses/talking.svg",
    imageFit: "contain",
    name: "Elco AI",
    status: "Practise any day",
    summary: "Practise English with AI: speaking, games and test preparation for TOEFL ITP, IELTS and TOEIC.",
    points: ["Speaking practice, roleplay and games", "Test preparation: TOEFL ITP, IELTS and TOEIC", "Starter and Pro plans add IELS Circle benefits on IELSco"],
    actions: [
      { label: "Open Elco AI", href: elcoHref("programs"), external: true },
      { label: "Membership and Elco benefits", href: "/dashboard/membership" },
    ],
  },
];
