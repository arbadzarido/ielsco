// Company OS apprenticeship: the content of the onboarding dashboard (company, division and role introductions, the
// learning path per division) and the progress maths. Pure; tested in tests/apprenticeship.test.mjs. Who may see and
// change what is enforced in the database (20261226000000_os_apprenticeship.sql), not here.
import { DIVISIONS, divisionById } from "./org.ts";
import { ROLE_BY_KEY } from "./interview-bank.ts";

export const CATEGORIES = [
  { key: "company_intro", label: "Company Introduction" },
  { key: "os_tour", label: "Company OS Tour" },
  { key: "division_orientation", label: "Division Orientation" },
  { key: "role_responsibilities", label: "Role & Responsibilities" },
  { key: "sop_review", label: "SOP Review" },
  { key: "intro_tasks", label: "Introductory Tasks" },
  { key: "manager_checkin", label: "Manager Check-in" },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]["key"];
export const categoryLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? k;

export const STATUS_LABEL: Record<string, string> = {
  invited: "Invited", accepted: "Accepted, waiting for activation", active: "Active", in_review: "In review", converted: "Associate", ended: "Ended",
};

export type Item = { id: string; category: string; title: string; body: string | null; link: string | null; confirmed_by: "self" | "manager"; sort: number; completed_at: string | null; completed_by?: string | null; reflection: string | null; manager_note: string | null; manager_note_at?: string | null };

// Progress counts confirmed steps only: opening a page or a document never counts.
export function progress(items: Pick<Item, "category" | "completed_at">[]) {
  const done = items.filter((i) => i.completed_at).length;
  const byCategory = CATEGORIES.map((c) => {
    const inCat = items.filter((i) => i.category === c.key);
    return { ...c, total: inCat.length, done: inCat.filter((i) => i.completed_at).length };
  }).filter((c) => c.total > 0);
  return { done, total: items.length, percent: items.length ? Math.round((done / items.length) * 100) : 0, byCategory, complete: items.length > 0 && done === items.length };
}

// Days into the apprenticeship and days left (inclusive dates, local calendar).
export function timeline(startsOn: string | null, endsOn: string | null, today = new Date()) {
  if (!startsOn || !endsOn) return null;
  const d = (s: string) => new Date(`${s}T00:00:00`);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const total = Math.max(Math.round((d(endsOn).getTime() - d(startsOn).getTime()) / 864e5), 1);
  const day = Math.min(Math.max(Math.round((t.getTime() - d(startsOn).getTime()) / 864e5) + 1, 0), total);
  return { day, total, left: Math.max(total - day, 0), overdue: t > d(endsOn) };
}

export const COMPANY_INTRO = {
  mission: "IELSco connects young people in Indonesia and Southeast Asia with English, learning and global opportunities.",
  companies: [
    { name: "IELSco", text: "The community and programmes: IELS Circle, IELS Course, the Global Impact Fellowship (GIF), Stories and Careers." },
    { name: "Elco AI", text: "Our AI English coach (elcoai.com): practice, speaking calls, games and exam preparation. Elco, the robot, is our shared mascot." },
  ],
  howWeWork: [
    "Work lives in the Company OS: tasks, documents, requests and calendars, so anyone can see what is done, next and blocked.",
    "Write things down: a short update beats a long meeting. Say early when something is late.",
    "Ask questions in your division channel or to your manager; nobody expects you to know everything in week one.",
    "Respect privacy: what you see about applicants, partners or members stays inside the team.",
  ],
  values: ["Ownership: finish what you start or hand it over clearly.", "Clarity: simple words, concrete next steps.", "Care: for members, delegates and each other.", "Learning: feedback is normal and goes both ways."],
};

export type LearningStep = { title: string; detail: string; href?: string };
// The learning path per division: what to read and do in the first weeks. SOP links go to the Help Center SOP Library.
export const LEARNING_PATHS: Record<string, { focus: string; steps: LearningStep[] }> = {
  "DIV-02": { focus: "Plans, milestones and the weekly project review.", steps: [
    { title: "Read: Project operations and weekly review", detail: "How projects are planned, tracked and reviewed every week.", href: "/os/help?sop=sop-project-operations" },
    { title: "Read: Task management in Company OS", detail: "Statuses, owners, due dates and how to write a good update.", href: "/os/help?sop=guide-task-management" },
    { title: "Shadow a weekly review", detail: "Join one review with your manager and note the decisions and follow-ups." },
    { title: "First task", detail: "Update the milestones of one project with your manager, then post a short status update." },
  ] },
  "DIV-03": { focus: "Distribution, audience growth and creators.", steps: [
    { title: "Read: Distribution and publishing", detail: "Channels, timing and the publishing checklist.", href: "/os/help?sop=sop-distribution" },
    { title: "Read: KOL and UGC creators", detail: "Finding, briefing and tracking creators.", href: "/os/help?sop=sop-kol-ugc" },
    { title: "Study our channels", detail: "Instagram @iels.co and @gif.ielsco, TikTok and LinkedIn: note three posts that worked and why." },
    { title: "First task", detail: "Prepare one week of distribution for an approved post, reviewed by your manager." },
  ] },
  "DIV-04": { focus: "Design requests, revisions and brand consistency.", steps: [
    { title: "Read: Creative production and revisions", detail: "From brief to delivery: queue, revision rounds, approval.", href: "/os/help?sop=sop-creative-production" },
    { title: "Read: Content brief to Creative", detail: "What a complete brief contains, so you can ask the right questions.", href: "/os/help?sop=sop-content-brief" },
    { title: "Learn the brand kit", detail: "Fonts, colours, the locked header and footer, and the Elco robot (never the old owl)." },
    { title: "First task", detail: "Produce one small design from a real brief, with one revision round." },
  ] },
  "DIV-05": { focus: "Recruitment, onboarding and community care.", steps: [
    { title: "Read: Recruitment and onboarding", detail: "How we recruit, select and onboard, and how candidate data is protected.", href: "/os/help?sop=sop-recruitment-onboarding" },
    { title: "Read: Delegate and community support", detail: "How we answer members and delegates, and when to escalate.", href: "/os/help?sop=sop-delegate-community-support" },
    { title: "Privacy first", detail: "Candidate and member data is Restricted. Never copy it outside the Company OS." },
    { title: "First task", detail: "Draft one onboarding message or community update, reviewed by your manager." },
  ] },
  "DIV-06": { focus: "Partnerships from first contact to written confirmation.", steps: [
    { title: "Read: Partnership pipeline", detail: "Categories, stages and what counts as confirmed.", href: "/os/help?sop=sop-partnership-pipeline" },
    { title: "Learn our programmes", detail: "What GIF, IELS Circle, IELS Course and Elco AI offer a partner." },
    { title: "Practise an outreach message", detail: "Write one first-contact email for a fictional partner; your manager reviews it before anything is sent." },
    { title: "First task", detail: "Research three potential partners in your category and add them for your manager to review." },
  ] },
  "DIV-10": { focus: "Content strategy, calendar, briefs and review.", steps: [
    { title: "Read: Content brief to Creative", detail: "How a brief is written and handed to Creative.", href: "/os/help?sop=sop-content-brief" },
    { title: "Read: Distribution and publishing", detail: "What happens after content is approved.", href: "/os/help?sop=sop-distribution" },
    { title: "Learn the voice", detail: "Short, direct hooks with a number, place or benefit; everyday words." },
    { title: "First task", detail: "Write one post caption and one brief for an approved content idea." },
  ] },
};
const GENERIC_PATH = { focus: "Your division's way of working.", steps: [
  { title: "Read: Task management in Company OS", detail: "Statuses, owners, due dates and good updates.", href: "/os/help?sop=guide-task-management" },
  { title: "First task", detail: "Agree one small first task with your manager." },
] };
export const learningPath = (divisionId: string | null | undefined) => LEARNING_PATHS[divisionId ?? ""] ?? GENERIC_PATH;
export const divisionIntro = (divisionId: string | null | undefined) => divisionById(divisionId) ?? null;
export const roleIntro = (roleKey: string | null | undefined) => (roleKey ? ROLE_BY_KEY[roleKey] ?? null : null);
// Handbook division codes an apprentice of a division may read in the SOP library.
export const sopCodesFor = (divisionId: string | null | undefined) => {
  const d = divisionById(divisionId);
  const related: Record<string, string[]> = { CRE: ["CRE", "MKT"], MKT: ["MKT", "CRE", "GRO"], GRO: ["GRO", "MKT"], PPL: ["PPL"], PAR: ["PAR"], OPS: ["OPS"] };
  return d ? related[d.code] ?? [d.code] : [];
};
export const ALL_DIVISION_IDS = DIVISIONS.map((d) => d.id);
