// Company OS Help Center. Written for the 2027 Associate and Apprentice intake from how the Company OS works today.
// Each article names its audience; the Help Center shows a person only the articles for their access level. These are
// how-to guides, never confidential records: anything confidential lives in its module behind RLS.

export type Audience = "everyone" | "apprentice" | "staff" | "manager" | "admin";
export type HelpSection = "getting-started" | "associate" | "manager" | "tutorials" | "sop" | "faq" | "troubleshooting" | "contact";
export type HelpArticle = { slug: string; section: HelpSection; title: string; audience: Audience; summary: string; steps?: string[]; body?: string[]; links?: { label: string; href: string }[]; tour?: string };

export const HELP_SECTIONS: { key: HelpSection; label: string }[] = [
  { key: "getting-started", label: "Getting Started" }, { key: "associate", label: "Associate Guide" }, { key: "manager", label: "Manager Guide" },
  { key: "tutorials", label: "Tutorials" }, { key: "sop", label: "SOP Library" }, { key: "faq", label: "FAQ" },
  { key: "troubleshooting", label: "Troubleshooting" }, { key: "contact", label: "Contact Support" },
];

export const HELP: HelpArticle[] = [
  // ── Getting Started ──
  { slug: "welcome", section: "getting-started", audience: "everyone", title: "Welcome to the Company OS",
    summary: "What the Company OS is and the five things you will use most.",
    body: ["The Company OS is where IELSco and Elco AI work: tasks, documents, requests, calendars and reviews live here so everyone can see what is done, next and blocked.",
      "You only see what your role allows. If something you need is missing, ask your manager rather than a teammate's screenshot."],
    steps: ["Open My tasks every morning.", "Update a task when its status changes, not at the end of the week.", "Use Requests to ask another division for work.", "Keep documents in Documents (files stay in Google Drive).", "Use Help or the tour whenever you are unsure."],
    tour: "associate" },
  { slug: "first-day", section: "getting-started", audience: "apprentice", title: "Your first day as an Apprentice",
    summary: "What to do in your first session, in order.",
    steps: ["Accept the invitation and sign in with the Google account you were invited with.", "Start the welcome tour (about 3 minutes).", "Open Onboarding and read the company introduction; confirm it in your own words.", "Read your role and first-month goals.", "Say hello to your manager and agree a time for the division orientation."],
    links: [{ label: "Open Onboarding", href: "/os/onboarding" }], tour: "apprentice" },
  { slug: "access-levels", section: "getting-started", audience: "everyone", title: "Access levels: what you can see and why",
    summary: "Apprentice, Associate, Manager, People/HR and Founder access.",
    body: ["Apprentice: your onboarding dashboard, this Help Center, your own tasks and anything shared with you explicitly. Finance, partner negotiations, investor material, other divisions, people records and recruitment stay closed.",
      "Associate (team member): your division's workspace, company-wide internal documents, tasks and requests.",
      "Manager: your division plus your team's reviews, recruitment for your division and your apprentices.",
      "People/HR: people operations across divisions, recruitment decisions and apprenticeships.",
      "Founder: everything, with two-step verification.",
      "Access is checked by the database on every request, not by the menu. Becoming an Associate is a decision by People/HR or a founder after your manager's review: finishing the tour or the checklist never does it automatically."] },
  // ── Associate Guide ──
  { slug: "tasks", section: "associate", audience: "everyone", title: "Tasks: owning your work",
    summary: "Statuses, due dates and updates that a manager can read in ten seconds.",
    steps: ["Statuses: Backlog → Ready → In Progress → In Review → Done. Use Blocked with a one-line reason.", "Every task has one PIC (owner). Reviewers check the result.", "If a due date will slip, change it before it passes and say why in a comment.", "Write updates as Done / Next / Blocked."],
    links: [{ label: "My tasks", href: "/os/tasks?view=mine" }, { label: "Guide: Task management", href: "/os/help?sop=guide-task-management" }] },
  { slug: "documents", section: "associate", audience: "staff", title: "Documents: where files live",
    summary: "The register of company documents; files stay in Google Drive.",
    steps: ["Search before creating: there may be a template.", "New document → pick the template, division and sensitivity.", "Internal: whole company. Confidential: your division. Restricted: named people only.", "Never share a Drive file with an outside address without your manager."],
    links: [{ label: "Documents", href: "/os/documents" }] },
  { slug: "requests", section: "associate", audience: "staff", title: "Requests: asking another division",
    summary: "Ask for work, follow approval and delivery, accept the result.",
    steps: ["New request → choose the division and the kind of work.", "Describe the outcome, deadline and links (a brief beats a chat message).", "The division manager approves and assigns a PIC.", "When delivered, accept it or ask for one revision with clear notes."],
    links: [{ label: "Requests", href: "/os/requests" }] },
  { slug: "calendar-meetings", section: "associate", audience: "staff", title: "Calendar and meetings",
    summary: "Division rhythms, meeting notes and decisions.",
    steps: ["Your division's meetings appear in Calendar.", "Write decisions and owners in the meeting note, then turn follow-ups into tasks."],
    links: [{ label: "Calendar", href: "/os/calendar" }] },
  // ── Manager Guide ──
  { slug: "manager-dashboard", section: "manager", audience: "manager", title: "Your manager toolkit",
    summary: "Where to find your division, team work, reviews, requests and apprentices.",
    steps: ["Division workspace: overview, tasks, documents and requests for your division.", "Requests: approve or decline incoming work and assign a PIC.", "Reviews: monthly check-ins and feedback for your team.", "Recruitment → Interviews: review and score your division's candidates.", "Onboarding → Apprentices: follow your apprentices, confirm their steps, write the final review."],
    tour: "manager" },
  { slug: "interview-review", section: "manager", audience: "manager", title: "Reviewing interviews and videos",
    summary: "Score every candidate with the shared rubric, then recommend.",
    steps: ["Recruitment → Interviews → Interview review: choose Video Interview Submissions or Live Group Interviews.", "Filter to your role, open a candidate and watch the full video (or use your group-session notes).", "Score the six criteria 1–5. The weighted score is calculated for you.", "Choose Strong Yes, Yes, Hold / Waitlist or No. Strong Yes, Hold and No need a justification.", "Save a draft any time; Submit when complete. Changing a submitted evaluation needs a reason and keeps the old version.", "If the candidate had a technical problem, tick Technical problem instead of lowering scores."],
    links: [{ label: "Interview review", href: "/os/recruitment/interviews?tab=review" }] },
  { slug: "decisions-capacity", section: "manager", audience: "manager", title: "Recommendations, decisions and role capacity",
    summary: "Managers recommend; People/HR decide; a founder approves; results go out together.",
    steps: ["Your recommendation is input, not the final decision.", "Decisions & capacity shows each role's target (2–4, Creative 5–6) and a side-by-side comparison.", "Targets are not quotas: don't accept someone unsuitable to fill a seat.", "People/HR record Advance / Waitlist / Not Selected; a founder approves and publishes the results."],
    links: [{ label: "Decisions & capacity", href: "/os/recruitment/interviews?tab=decisions" }] },
  { slug: "managing-apprentices", section: "manager", audience: "manager", title: "Managing apprentices",
    summary: "Orientation, first tasks, check-ins and the final review.",
    steps: ["Run the division orientation in week 1 and confirm it on the apprentice's checklist.", "Assign 1–3 small introductory tasks in Tasks (the apprentice is the PIC).", "Hold the week 2 check-in and add a note.", "Write the final review. People/HR or a founder decides the conversion to Associate."],
    links: [{ label: "Apprentices", href: "/os/onboarding" }] },
  { slug: "people-hr-apprenticeships", section: "manager", audience: "admin", title: "People/HR: running apprenticeships",
    summary: "Invite, activate, adjust, convert or end.",
    steps: ["Only candidates with a published Advance decision can be invited.", "Invite with their Google email and a manager; the record starts as Invited.", "They accept in the Company OS; you activate them, which opens Apprentice access.", "Adjust the duration or add requirements per apprentice.", "Convert to Associate only after every requirement and the manager's review."],
    links: [{ label: "Apprentices", href: "/os/onboarding" }] },
  // ── Tutorials ──
  { slug: "tutorial-tour", section: "tutorials", audience: "everyone", title: "Take the guided tour again",
    summary: "Restart the interactive tour of the real Company OS at any time.", tour: "associate" },
  { slug: "tutorial-update-task", section: "tutorials", audience: "everyone", title: "Tutorial: update a task in 30 seconds",
    summary: "Change the status, add a comment, done.",
    steps: ["Open My tasks.", "Click the task.", "Change the status.", "Add a one-line comment: what changed and what is next."], links: [{ label: "My tasks", href: "/os/tasks?view=mine" }] },
  { slug: "tutorial-confirm-step", section: "tutorials", audience: "apprentice", title: "Tutorial: confirm an onboarding step",
    summary: "Steps count only when you confirm them in your own words.",
    steps: ["Open Onboarding.", "Read the step and anything it links to.", "Write one or two sentences in your own words.", "Press Confirm. Manager steps are confirmed by your manager."], links: [{ label: "Onboarding", href: "/os/onboarding" }] },
  // ── FAQ ──
  { slug: "faq-apprentice-length", section: "faq", audience: "everyone", title: "How long is the apprenticeship?",
    summary: "Usually four weeks; People/HR can set a different length per apprentice. Your dashboard shows the dates." },
  { slug: "faq-become-associate", section: "faq", audience: "everyone", title: "When do I become an Associate?",
    summary: "After every onboarding step is done, your manager writes a review, and People/HR or a founder approves the conversion. It is never automatic." },
  { slug: "faq-cant-see", section: "faq", audience: "everyone", title: "Why can't I see a page my teammate can?",
    summary: "Access depends on role and division. Ask your manager; if you need it for a task, they can share the specific item with you." },
  { slug: "faq-scores", section: "faq", audience: "manager", title: "Do candidates see our scores or notes?",
    summary: "No. Candidates only see the published result (Selected, Waitlisted or Not selected). Scores, recommendations and notes stay internal." },
  // ── Troubleshooting ──
  { slug: "trouble-no-access", section: "troubleshooting", audience: "everyone", title: "\"No access\" after signing in",
    summary: "Sign in with the exact Google account you were invited with. Apprentices see an invitation to accept first; People/HR then activate access." },
  { slug: "trouble-video", section: "troubleshooting", audience: "manager", title: "A candidate video won't play",
    summary: "Press Watch video again (links last 10 minutes). On a slow connection wait for all parts to load. If it still fails, tell People/HR; never ask the candidate to send it by WhatsApp." },
  { slug: "trouble-tour", section: "troubleshooting", audience: "everyone", title: "The tour points at nothing",
    summary: "On a phone, open the menu first. You can skip a step, or restart the tour from Help or your account page." },
  // ── Contact ──
  { slug: "contact", section: "contact", audience: "everyone", title: "Contact support",
    summary: "Who to ask.", steps: ["Your work and access: your manager.", "Onboarding, apprenticeship and people questions: the People division (People/HR).", "Something broken in the Company OS: a founder, with a screenshot and the page address."] },
];

const LEVEL: Record<Audience, number> = { everyone: 0, apprentice: 0, staff: 1, manager: 2, admin: 3 };
export type HelpViewer = { apprentice: boolean; manager: boolean; admin: boolean };
// An apprentice sees "everyone" and "apprentice" articles; staff see everything up to their level except apprentice-only ones
// stay visible to managers and People/HR (they support apprentices).
export function visibleArticles(v: HelpViewer, list: HelpArticle[] = HELP) {
  const level = v.apprentice ? 0 : v.admin ? 3 : v.manager ? 2 : 1;
  return list.filter((a) => (a.audience === "apprentice" ? v.apprentice || v.manager || v.admin : LEVEL[a.audience] <= level));
}
export function searchArticles(list: HelpArticle[], q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((a) => { const hay = `${a.title} ${a.summary} ${(a.steps ?? []).join(" ")} ${(a.body ?? []).join(" ")}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

// Contextual help: the article for the page a person is on.
export function contextualHelp(pathname: string, search = ""): string | null {
  if (pathname.startsWith("/os/tasks")) return "tasks";
  if (pathname.startsWith("/os/documents")) return "documents";
  if (pathname.startsWith("/os/requests")) return "requests";
  if (pathname.startsWith("/os/recruitment/interviews")) return /tab=decisions/.test(search) ? "decisions-capacity" : "interview-review";
  if (pathname.startsWith("/os/recruitment/")) return "interview-review";
  if (pathname.startsWith("/os/onboarding")) return "first-day";
  if (pathname.startsWith("/os/w/") || pathname.startsWith("/os/d/") || pathname.startsWith("/os/reviews")) return "manager-dashboard";
  if (pathname.startsWith("/os/calendar")) return "calendar-meetings";
  if (pathname === "/os" || pathname === "/os/") return "welcome";
  return null;
}
