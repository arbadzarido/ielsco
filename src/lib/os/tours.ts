// Guided tours of the real Company OS interface. Each step points at an element marked data-tour="<target>"; a step
// whose element isn't on the page (the person can't open that module) is skipped, so a tour never shows what the
// person can't access. Pure; tested in tests/apprenticeship.test.mjs.

export type TourKey = "associate" | "manager" | "apprentice";
export type TourStep = { target?: string; title: string; body: string; need?: "manager" | "admin" };
export type Viewer = { apprentice: boolean; manager: boolean; admin: boolean };

export const TOURS: Record<TourKey, { title: string; steps: TourStep[] }> = {
  associate: { title: "Company OS tour", steps: [
    { title: "Welcome to the Company OS", body: "This is where IELSco and Elco AI work. Ten quick stops; you can go back, skip or restart it later from Help." },
    { target: "home", title: "Home", body: "Your start page: what needs you today, recent updates and shortcuts." },
    { target: "mytasks", title: "My tasks", body: "Everything you own or review. Open it every morning and keep statuses current." },
    { target: "tasks", title: "All tasks", body: "Your division's and company tasks you can see, with filters. Change status, PIC or deadline right in the row." },
    { target: "documents", title: "Documents", body: "The register of company documents. Files stay in Google Drive; sensitivity decides who can open them." },
    { target: "requests", title: "Requests", body: "Ask another division for work (a design, a partnership intro, a review) and follow it to delivery." },
    { target: "calendar", title: "Calendar", body: "Meetings and deadlines for your divisions and projects." },
    { target: "divisions", title: "Your divisions", body: "Your division workspaces: overview, tasks, documents and requests in one place." },
    { target: "notifications", title: "Notifications", body: "Assignments, mentions, approvals and reminders arrive here." },
    { target: "help", title: "Help Center", body: "Guides, SOPs, FAQs and this tour. Your account page has a Restart tour button too." },
  ] },
  manager: { title: "Manager tour", steps: [
    { title: "Your manager tour", body: "Twelve stops through the tools you use to run your division. You can skip or restart it from Help." },
    { target: "workspace-switcher", title: "Workspaces", body: "Switch between HQ, IELSco and Elco AI." },
    { target: "divisions", title: "Your division workspace", body: "Overview, team work, documents and requests for the divisions you manage." },
    { target: "requests", title: "Requests", body: "Approve or decline incoming work and assign a PIC. Unanswered requests block other divisions." },
    { target: "tasks", title: "Team tasks", body: "Filter by division and PIC to see what is late or blocked, and help early." },
    { target: "mytasks", title: "Your own tasks", body: "Reviews you owe and work you own." },
    { target: "reviews", title: "Reviews", body: "Monthly check-ins and feedback for your team members.", need: "manager" },
    { target: "people", title: "People", body: "Your team's records and roles." },
    { target: "recruitment", title: "Recruitment", body: "Interview review for your division: watch videos, score with the rubric, recommend. Decisions & capacity compares candidates per role.", need: "manager" },
    { target: "onboarding", title: "Apprentices", body: "Follow your apprentices: confirm orientation and check-ins, add notes, write the final review.", need: "manager" },
    { target: "notifications", title: "Notifications", body: "Approvals, assignments and reminders." },
    { target: "help", title: "Help Center", body: "Manager guides, SOPs and FAQs. Restart this tour from here any time." },
  ] },
  apprentice: { title: "Apprentice tour", steps: [
    { title: "Welcome, Apprentice!", body: "A short tour of the parts of the Company OS you will use during your apprenticeship. Finishing it completes your Company OS Tour step." },
    { target: "onboarding", title: "Onboarding", body: "Your dashboard: company and division introductions, your role, your learning path and your checklist." },
    { target: "onboarding-progress", title: "Your progress", body: "Steps count only when you confirm them in your own words, or when your manager confirms them." },
    { target: "mytasks", title: "My tasks", body: "Your introductory tasks arrive here. Keep the status current and add a short update." },
    { target: "help", title: "Help Center", body: "How-to guides, the SOPs for your work and answers to common questions." },
    { target: "notifications", title: "Notifications", body: "Messages from your manager and reminders." },
    { target: "profile", title: "Your account", body: "Your profile and settings. You can restart this tour from here." },
  ] },
};

export const defaultTour = (v: Viewer): TourKey => (v.apprentice ? "apprentice" : v.manager || v.admin ? "manager" : "associate");
export const toursFor = (v: Viewer): TourKey[] => (v.apprentice ? ["apprentice"] : v.manager || v.admin ? ["manager", "associate"] : ["associate"]);

// Steps the viewer may see; `present` says whether a target exists on the page (a missing one is permission-filtered).
export function visibleSteps(key: TourKey, v: Viewer, present: (target: string) => boolean = () => true): TourStep[] {
  if (!toursFor(v).includes(key)) return [];
  return TOURS[key].steps.filter((s) => (!s.need || (s.need === "manager" ? v.manager || v.admin : v.admin)) && (!s.target || present(s.target)));
}
