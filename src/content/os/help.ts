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
  { slug: "search", section: "getting-started", audience: "everyone", title: "Search: find anything in the Company OS",
    summary: "Press Ctrl+K (⌘K on Mac) or / to search tasks, projects, documents, people, reports, calendar and help in one place.",
    steps: ["Open search with Ctrl+K, ⌘K, the / key, or Search at the top of the sidebar (the magnifier on a phone).",
      "Type a few words, a person's name or an ID such as TSK-0342. Results appear as you type, best first, grouped by type.",
      "Words like tasks, overdue, blocked, this week, pdf, Elco or a division name become filters shown under the box; remove one with its ×.",
      "Pick a category or open Filters to narrow by workspace, division, project, owner, status, date or file type, and to sort by deadline or most recent.",
      "Use ↑ ↓ to move, Enter to open (Ctrl+Enter for a new tab), → or Related to see linked tasks, documents and people, Esc to close."],
    body: ["Search only shows what you can already open. Restricted work, other divisions' private records, candidates and reviews stay hidden exactly as they are elsewhere in the OS.",
      "Documents are found by their name and details, and by the text inside the file once it has been read (Google Docs, Sheets and Slides, PDF, Word, Excel and PowerPoint). A result says \"name and details only\" when the file could not be read, for example a scanned PDF.",
      "Questions such as \"how do I submit a report\" show Help and SOP answers first. Your recent searches are kept on this device only."] },
  { slug: "tasks", section: "associate", audience: "everyone", title: "Tasks: owning your work",
    summary: "Statuses, due dates and updates that a manager can read in ten seconds.",
    steps: ["Statuses: Backlog → Ready → In Progress → Done. In Review means a reviewer has a question to answer. Use Blocked with a one-line reason.", "Every task has one PIC (owner). When you are sure the work is complete, set it to Done yourself.", "Need feedback, a check or a decision? Use Request review on the task and ask a specific question.", "If a due date will slip, change it before it passes and say why in a comment.", "Write updates as Done / Next / Blocked."],
    links: [{ label: "My tasks", href: "/os/tasks?view=mine" }, { label: "Guide: Task management", href: "/os/help?sop=guide-task-management" }] },
  { slug: "quality-control", section: "associate", audience: "everyone", title: "Done or In Review: when to ask for a review",
    summary: "You decide when your work is finished. Ask for a review when you have a real question, and name what the reviewer should check.",
    steps: ["Sure it is complete? Set the task to Done. Nobody is notified and nobody has to approve it.", "Not sure, or you need a decision? Open the task, choose Request review and write one specific question. Add a link to the work.", "The reviewer is suggested for you: your manager or supervisor, or both founders when you are a manager. You can choose someone else. Reviewers are always founders or managers: associates and apprentices can't review tasks.", "The reviewer accepts it, asks for a revision, answers your question, or escalates it. You get one notification with the decision.", "Some tasks say “Review required before done”. Only their reviewer can complete them.", "Changed your mind? Withdraw the request on the task and say why."],
    body: ["Good questions: “Does this brief follow the approved campaign direction?” or “The task and the project document disagree: which one applies?” A request that only says “please review” is refused, because the reviewer can't tell what to check.", "Every task shows its Sources of truth: approved policies and decisions first, then strategy, SOPs and project records. Drafts are marked as not approved. When two approved records disagree, the OS shows both and a person decides.", "The task keeps its history: who finished it and how, every question, answer and revision, also after it is reopened."],
    links: [{ label: "Review queues", href: "/os/assignments?tab=reviews" }, { label: "My work", href: "/os/assignments?tab=mine" }] },
  { slug: "reviewing-work", section: "manager", audience: "manager", title: "Reviewing your team's work",
    summary: "Answer the question that was asked, with feedback someone can act on.",
    steps: ["Open Assignments → Reviews. Requests for you are sorted by when an answer is due: one day for P1, two for P2, otherwise three.", "Read the question first, then the evidence and the Sources of truth on the task.", "Accept it, or request a revision and say exactly what to change.", "Only a question? Choose Only answer: hand the task back, or keep it in review.", "Needs a higher decision? Escalate. The question and the discussion go along; founders see it in Founder review.", "Tick “Needs review before done” on a task only when it must be checked, such as legal, financial or public material."],
    body: ["Quality figures at the bottom of Reviews show review times and revisions. Read them with care: many revisions usually mean the instructions or an SOP need work."],
    links: [{ label: "Reviews", href: "/os/assignments?tab=reviews" }] },
  { slug: "os-or-chat", section: "associate", audience: "everyone", title: "Company OS or chat?",
    summary: "One rule for where work, feedback and approvals live, so nothing is lost in a chat thread.",
    steps: ["Requests for work from another division: a Request in the Company OS.", "Feedback, review comments and revision requests: on the task, request or content item.", "Approvals: given on the item (Approve / Request changes). If an urgent approval happens in chat, the approver records it on the item the same day.", "Final files: linked on the item (the file stays in Google Drive).", "Chat (WhatsApp, Discord): a heads-up, a quick question, a reminder or a link to the item. Never the only place a decision lives.", "Who approves content: the Marketing manager approves routine posts; public statements, claims about results, partner names and anything that spends money go to a founder."],
    body: ["If it is not in the Company OS, it did not happen for the record: reports, reviews and workload all read from it."],
    links: [{ label: "Assignments and reports", href: "/os/assignments" }, { label: "Requests", href: "/os/requests" }] },
  { slug: "work-model", section: "associate", audience: "everyone", title: "How work fits together: objectives, projects, tasks, reports",
    summary: "Company objectives → division objectives → projects → workstreams → tasks → reports, and what each word means.",
    steps: ["Objective: a result the company or a division wants this period (OKRs).", "Project: a piece of work with an end, such as an event or a campaign. Workstreams are the parts of a project.", "Task: one person's piece of work with a deadline. An Assignment is a task with a formal submission and review; a Report is a task whose deliverable is a report.", "Every new task says why it matters (purpose), what will exist when it is done (expected outcome), what it links to (project, objective, request or recurring responsibility), who owns it and when it is due.", "Category says what kind of work it is: Recurring ops, Project, Strategic, Urgent or Development. Priority (P1–P4) says how soon. They are separate on purpose: urgent ≠ important.", "Origin records where the task came from: Founder, Manager, Self, Recurring, Project or System. You cannot choose an origin you don't have.", "Associates propose their own tasks; the manager approves or declines with a reason. You can start meanwhile, but a proposal only counts in workload once approved.", "Before a task is created the OS checks for similar open tasks. If it is really different work, tick \"This is different work\"."],
    links: [{ label: "My work", href: "/os/assignments?tab=mine" }], tour: "associate" },
  { slug: "workload", section: "associate", audience: "everyone", title: "How workload is counted",
    summary: "Points = category weight × effort size. Why a long list of small tasks doesn't count for more.",
    steps: ["Effort sizes: XS (under an hour) 0.5 · S (half a day) 1 · M (1–2 days) 2 · L (3–5 days) 3 · XL (over a week) 5.", "Category weights: Recurring ops 1.0 · Project 1.5 · Strategic 2.0 · Urgent 1.5 · Development 0.75.", "Planned points are every approved task due in the month; completed points are finished tasks, with full credit when on time or when a blocker was recorded, and 85 % when late without a reason.", "Very small (XS) work counts for at most a fifth of your monthly target, so splitting work into many tiny tasks adds nothing.", "Capacity band: under 60 % of target = under capacity, up to 85 % = within, up to 100 % = near, above = over. The default target is 24 points a month; your manager can set yours.", "Workload, delivery and performance are separate numbers. Nobody is ranked against anyone."],
    links: [{ label: "My work", href: "/os/assignments?tab=mine" }] },
  { slug: "scorecard", section: "associate", audience: "staff", title: "Your monthly scorecard, SWOT and action plan",
    summary: "How the scorecard is drafted from evidence, who decides it, and how you add context or challenge it.",
    steps: ["Dimensions and weights (Associates): Delivery 30 · Quality 20 · Impact 20 · Ownership 15 · Collaboration 10 · Learning 5. Managers: Delivery 25 (half is their team's delivery) · Quality 15 · Impact 20 · Ownership 15 · Collaboration 20 · Learning 5.", "The OS drafts each dimension from recorded work and shows the evidence and a confidence. With no evidence it says \"Insufficient evidence\" instead of guessing.", "Impact is never counted from activity: your manager judges it. Without it the draft is partial and cannot reach Excellent.", "Bands: under 50 Needs Attention · 50–69 Developing · 70–84 On Track · 85–94 Strong · 95–100 Excellent.", "Your manager finalises an Associate's scorecard; a founder finalises a manager's.", "You add a reflection and any context the OS could not see, and can challenge a point (your reviewer is told). Then acknowledge it.", "The SWOT and action plan (keep doing, improve, 2–4 goals, support, review date) come from the same evidence.", "Only you, your manager, founders and People can open it. Nobody is ranked, and a blocker you recorded is never held against you."],
    links: [{ label: "My performance", href: "/os/performance" }] },
  { slug: "period-reports", section: "associate", audience: "staff", title: "Weekly and monthly reports without retyping",
    summary: "Your report starts from your recorded tasks; you add only the context.",
    steps: ["Open Assignments → Reports and pick the month or week.", "Finished, still open, blocked and coming next are filled in from your tasks.", "Add what mattered, blockers, next priorities and the support you need.", "Submit to your manager. They acknowledge it and can leave a comment."],
    links: [{ label: "Reports", href: "/os/assignments?tab=reports" }] },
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
  { slug: "plan-division-work", section: "manager", audience: "manager", title: "Plan your division's work",
    summary: "Suggestions from objectives, milestones, blocked work, recurring responsibilities and overdue tasks. Nothing is created until you choose.",
    steps: ["Open Assignments → Overview and choose Plan <division>'s work.", "Each suggestion says why it is there. Accept or edit opens a task form you can change; Assign lets you pick the owner.", "Defer hides it for two weeks; Reject hides it for good.", "Approve or decline task proposals in Assignments → Reviews; declining needs a reason the person will see.", "Submissions waiting more than 48 hours for your review turn red and appear in Notifications."],
    links: [{ label: "Overview", href: "/os/assignments" }, { label: "Reviews", href: "/os/assignments?tab=reviews" }] },
  { slug: "feedback-matrix", section: "manager", audience: "manager", title: "Your feedback: the decision matrix",
    summary: "Every suggestion from the Division Workflow & Company OS Improvement Reports, word for word, with what was decided.",
    body: ["Each row keeps your original words and adds the problem, the proposed solution, benefit, complexity, priority and a decision: Implement now, Later, Already exists, Not recommended or Needs clarification.", "Needs clarification means a founder must answer a question first; the note says which."],
    links: [{ label: "Decision matrix", href: "/os/improvements" }] },
  { slug: "reward-readiness", section: "manager", audience: "admin", title: "Reward readiness (simulation)",
    summary: "Founders only: who would meet a readiness rule for recognition, without any amounts or promises.",
    body: ["Performance → Reward readiness lists people with finalised scorecards and checks a rule: at least 3 finalised months, an average of 70 or more, last month 70 or more, and no open concern.", "It is a simulation for founders to test a future policy. It stores no money, no payout formula and nothing the person sees."],
    links: [{ label: "Reward readiness", href: "/os/performance?tab=readiness" }] },
  { slug: "manager-report", section: "manager", audience: "admin", title: "Managers' monthly report",
    summary: "Founders only: every manager's month from the OS, the tasks still open at month end, and your assessment.",
    steps: ["Open Performance → Managers' monthly report and pick the month.", "Each manager's card shows tasks done (and on time), what was due and done, open, overdue and blocked work, submissions, reviews, documents, recruitment evaluations, login days, their team's delivery and their scorecard.", "The OS compiles it every night for the current month, and for the month before during the first three days of a new month. Recompile from the OS refreshes it any time. Your assessment is never changed by compiling.", "Write your rating (1–5) and assessment on each card. Add the work the OS can't see, such as WhatsApp, calls or Drive files that weren't registered.", "Close month freezes the figures as they are. Reopen month lets them refresh again.", "Copy table or CSV puts the whole month, with your assessment, into Google Sheets or Excel."],
    body: ["Managers don't see this page or your assessment. They see their own scorecard.", "Reminders: every Monday each manager is told about their overdue tasks and tasks due within 7 days. In the last 3 days of the month they are told which tasks due by the end of the month are still open. On the 1st, founders are told the report is ready. Each reminder is sent once."],
    links: [{ label: "Managers' monthly report", href: "/os/performance?tab=managers" }] },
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
