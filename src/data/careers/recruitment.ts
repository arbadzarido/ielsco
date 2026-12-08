// Open recruitment for the IELSco & Elco AI team, 2027 cohort. Source of truth: DOC-0055 Volunteer Staffing &
// Recruitment Workbook (Recruitment_Timeline) and the founder's brief of 1 Nov 2026 (program structure, benefits,
// eligibility, campaign tasks). The application window is enforced again in public.submit_career_application(); change
// both together.
export const RECRUITMENT = {
  cohort: "2027",
  cohortName: "IELSco & Elco AI Open Recruitment 2027",
  opensAt: "2026-11-09T00:00:00+07:00",
  closesAt: "2026-11-29T23:59:59+07:00",
  opensLabel: "9 November 2026",
  closesLabel: "29 November 2026",
  structure: [
    ["3 months", "Probation, with training and real tasks in your division"],
    ["6 months", "Volunteership after a successful probation"],
    ["Fully remote", "Work from anywhere, alongside your studies"],
    ["10–12 hours a week", "Including one weekly team meeting of about 30–60 minutes"],
  ] as [string, string][],
  extras: "Occasional regional gatherings and community activities, announced early.",
  // The one authoritative timeline (revised 4 Dec 2026, founder decision: two phases). The careers page, the
  // applicant's dashboard, Company OS and the PDF guides all use these dates. The availability deadline is also
  // stored in os_recruitment_settings (enforced by the database): change both together.
  timeline: [
    ["9 – 29 Nov", "Applications", "Applications closed on 29 November at 23:59 WIB."],
    ["30 Nov – 3 Dec", "Screening and shortlist", "Every CV and answer was reviewed; shortlisted applicants were emailed on 3 December."],
    ["Sat 5 Dec, 13:00 WIB", "Founder Introduction & Alignment Session", "Hosted by Arbadza Rido, Founder of IELSco, on Zoom (link shared in the official WhatsApp group on the day). Not an interview: missing it doesn't disqualify you."],
    ["5 – Mon 7 Dec", "Managers add interview times", "Division managers add the times they can run 45-minute group interviews (up to 6 candidates each)."],
    ["Until Wed 9 Dec, 12:00 WIB", "Choose your interview format", "In your dashboard: a live group interview on Zoom (tick every slot you can attend) or an individual video interview. Both are assessed in exactly the same way."],
    ["Wed 9 Dec", "Group schedule published", "We pick the slots that suit the most candidates and the manager, then confirm your time in your dashboard."],
    ["9 – 12 Dec", "Group interviews", "45-minute role-based group interviews (up to 6 candidates) with your division manager on Zoom."],
    ["Until Mon 14 Dec, 23:59 WIB", "Video interviews due", "Record one video (up to 7 minutes) with your personal questions and case study, and upload it in your dashboard."],
    ["Until Tue 15 Dec", "Final review", "Managers' evaluations are reviewed by People and the founders."],
    ["Wed 16 Dec", "Results", "Results are sent by email and shown in your dashboard."],
    ["Sat 19 Dec", "Onboarding kick-off", "Welcome session, team introductions and first steps."],
  ] as [string, string, string][],
  phase1: {
    title: "Founder Introduction & Alignment Session",
    startsAt: "2026-12-05T13:00:00+07:00",
    label: "Saturday, 5 December 2026, 13:00 WIB",
    host: "Arbadza Rido, Founder of IELSco",
    where: "Zoom. The link is shared in the official recruitment WhatsApp group on the day.",
  },
  interviewsLabel: "9 – 12 December 2026",
  availabilityDeadlineLabel: "Wednesday 9 December 2026, 12:00 WIB",
  videoDeadlineLabel: "Monday 14 December 2026, 23:59 WIB",
  resultsLabel: "Wednesday 16 December 2026",
  onboardingLabel: "Saturday 19 December 2026",
  // Official links (set by the founder). The applicant guide is the PDF emailed on 4 Dec.
  whatsappGroupUrl: "https://chat.whatsapp.com/INta5A2ri8v3xbHvZif54R?mode=gi_t",
  applicantGuideUrl: "https://hkubzamchahvdpvojepc.supabase.co/storage/v1/object/public/public-asset/recruitment-2027/IELSco-Associate-Applicant-Guide.pdf",
  // The candidate interview guide (8 Dec 2026): both formats, the video questions, upload steps. No case studies in it.
  interviewGuideUrl: "https://hkubzamchahvdpvojepc.supabase.co/storage/v1/object/public/public-asset/recruitment-2027/IELSco-Associate-Interview-Guide.pdf",
  supportEmail: "careers@ielsco.com",
  instagram: {
    ielsco: { handle: "@iels.co", url: "https://www.instagram.com/iels.co/" },
    elco: { handle: "@elco.ai", url: "https://www.instagram.com/elco.ai/" },
    // The published recruitment carousel (MKT-0008, 9 Nov 2026): comment + tag, share to Story and repost use this post.
    campaignPostUrl: "https://www.instagram.com/p/Dfg2nDVGZQw/?xtok=MXBrbGoyb2VvbjBpOQ==" as string | null,
    // The official Add Yours Story template (separate from the carousel post).
    twibbonUrl: "https://www.instagram.com/s/aGlnaGxpZ2h0OjE4MTE5OTIwMjg5NTk4ODc1?story_media_id=4026437413693806376&xtok=Mm9iNzFsYmtlbWJw" as string | null,
    storyTemplate: "/images/careers/2027/campaign/story-announcement.jpg",
  },
  // Official company pages. LinkedIn is for discovery only; it is not a campaign task or a requirement.
  linkedin: {
    ielsco: { label: "IELSco on LinkedIn", url: "https://www.linkedin.com/company/iels-co/" },
    elco: { label: "Elco AI on LinkedIn", url: "https://www.linkedin.com/company/elco-ai/" },
  },
  // The published campaign artwork (MKT-0008, as posted on Instagram): slide 01 is the poster.
  poster: "/images/careers/2027/published/slide-01.webp",
  slides: Array.from({ length: 10 }, (_, i) => `/images/careers/2027/published/slide-${String(i + 1).padStart(2, "0")}.webp`),
  internationalContacts: ["arbadza@ielsco.com", "careers@ielsco.com"],
};

export type RecruitmentPhase = "upcoming" | "open" | "closed";
export function recruitmentPhase(now = Date.now()): RecruitmentPhase {
  if (now < Date.parse(RECRUITMENT.opensAt)) return "upcoming";
  if (now > Date.parse(RECRUITMENT.closesAt)) return "closed";
  return "open";
}

// The application lives in the dashboard (signed in), without the dashboard sidebar.
export const APPLY_PATH = "/dashboard/careers/apply";

// The seven Instagram campaign tasks (founder brief, 9 Nov 2026). Applicants confirm them before submitting; the
// recruitment team checks each one by hand on Instagram (no screenshots, no automated checks) and records the result
// per task in career_applications.campaign_tasks. Keys are stored in the database; don't rename them.
export type CampaignTask = { key: string; title: string; detail: string; link?: "ielsco" | "elco" | "post" | "story" | "twibbon" };
export const CAMPAIGN_TASKS: CampaignTask[] = [
  { key: "follow_ielsco", title: "Follow @iels.co", detail: "Follow the official IELSco Instagram account.", link: "ielsco" },
  { key: "follow_elco", title: "Follow Elco AI", detail: "Follow the official Elco AI Instagram account, @elco.ai.", link: "elco" },
  { key: "comment_mention", title: "Comment and mention a friend", detail: "Comment on the recruitment post and mention at least one friend.", link: "post" },
  { key: "share_story", title: "Share the post to your Story", detail: "Share the recruitment post to your Instagram Story.", link: "post" },
  { key: "twibbon", title: "Post the official Add Yours Story", detail: "Post your Story with the official recruitment Add Yours template.", link: "twibbon" },
  { key: "story_24h", title: "Keep the Story up for 24 hours", detail: "Keep your Story published for at least 24 hours: don't delete or archive it before it expires." },
  { key: "repost", title: "Repost the recruitment post", detail: "Use Instagram's Repost feature on the recruitment post.", link: "post" },
];
// Where each campaign task points: the two accounts, the published carousel post, and the Add Yours template.
export function campaignTaskLink(kind?: CampaignTask["link"]): { href: string; label: string; download?: boolean } | null {
  const ig = RECRUITMENT.instagram;
  if (kind === "ielsco") return { href: ig.ielsco.url, label: ig.ielsco.handle };
  if (kind === "elco") return { href: ig.elco.url, label: ig.elco.handle };
  if (kind === "post") return ig.campaignPostUrl ? { href: ig.campaignPostUrl, label: "Open the recruitment post" } : { href: ig.ielsco.url, label: `Find the post on ${ig.ielsco.handle}` };
  if (kind === "twibbon") return ig.twibbonUrl ? { href: ig.twibbonUrl, label: "Open Add Yours template" } : { href: ig.storyTemplate, label: "Download the recruitment Story", download: true };
  return null;
}

export const TASK_STATUSES = ["pending", "verified", "not_found"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

// What the applicant confirms before submitting. Stored as timestamps (privacy_accepted_at, declaration_accepted_at,
// tasks_confirmed_at) on the application.
export const DECLARATION = [
  "The information and documents in my application are accurate and my own.",
  "I consent to IELSco and Elco AI processing my application data for this recruitment, as described in the privacy notice.",
  "I understand the team may review my public Instagram and LinkedIn profiles, including to check the campaign tasks.",
  "I understand the selection process: group sessions, review and decisions by email, as described on the careers page.",
];

// Applicant-facing application statuses (career_applications.status).
export const STATUS_COPY: Record<string, { label: string; text: string }> = {
  submitted: { label: "Submitted", text: "We've received your application. You can still change it until applications close or review starts." },
  under_review: { label: "Under review", text: "The recruitment team is reviewing your application and checking your campaign tasks." },
  invited: { label: "Shortlisted", text: "You're shortlisted. Join the Founder Introduction session, then choose your interview slots below." },
  shortlisted: { label: "Final review", text: "Your interview is done and your application is in final review. Results are sent by email." },
  accepted: { label: "Accepted", text: "Congratulations! Check your email for your offer and onboarding steps." },
  reserve: { label: "Reserve list", text: "You're on the reserve list. We'll email you if a place opens." },
  rejected: { label: "Not selected", text: "Thank you for applying. We weren't able to offer you a place in this cohort." },
  withdrawn: { label: "Withdrawn", text: "This application was withdrawn." },
};

// The individual video interview (Associate recruitment 2027): one of two equal formats, chosen by the candidate.
// One video, up to 7 minutes in total (target 5–6), in English; several takes and simple cuts are fine. Part 3 is the
// question for the candidate's allocated role (VIDEO_ROLE_QUESTIONS); part 4 is their own case study, shown only to
// them in the dashboard. Assessed on the same rubric as the group interview.
export type VideoSection = { n: string; title: string; seconds: number; prompt: string };
export const VIDEO_SECTIONS: VideoSection[] = [
  { n: "1", title: "Personal introduction", seconds: 60, prompt: "Introduce yourself: your academic or professional background, and something about you that is relevant to your role." },
  { n: "2", title: "Motivation and understanding of IELSco", seconds: 60, prompt: "Why do you want to be part of IELSco? What interests you about your division and role, and what do you hope to contribute and learn?" },
  { n: "3", title: "Your role", seconds: 90, prompt: "Answer the question for your role (shown in your dashboard)." },
  { n: "4", title: "Your case study", seconds: 120, prompt: "Read your own case. Explain how you understand the problem, what you would prioritise, the actions you would take, and why." },
  { n: "5", title: "Commitment and availability", seconds: 60, prompt: "What commitment can you realistically offer? How would you balance IELSco with university, work or other commitments, and what would you do if you could no longer meet an agreed deadline?" },
];
export const VIDEO_MAX_SECONDS = 420;
export const VIDEO_MAX_BYTES = 250 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/x-m4v"];

// Part 3 of the video interview, per allocated role. Each assesses the same competency as that role's live questions
// in Company OS (src/lib/os/interview-bank.ts), phrased for a 90-second recorded answer.
export const VIDEO_ROLE_QUESTIONS: Record<string, string> = {
  project_manager: "A project has several deadlines and nobody is clearly responsible for each part. How would you organise it so that everyone knows what to do next, and how would you keep your manager updated?",
  delegate_experience: "What makes a great experience for a programme participant, from their first question until the programme starts? How would you keep their questions answered, organised and on time?",
  social_growth: "An IELSco Instagram campaign isn't getting engagement. How would you find out why, and what would you test first?",
  kol_ugc: "How would you decide whether a content creator (KOL) is a good fit for Elco AI, and what would you include in their brief?",
  graphic_designer: "You receive a creative brief with an unclear visual direction and a short deadline. How would you approach it, from your first questions to the final design?",
  people_development: "A team member is struggling with their responsibilities and has started missing deadlines. How would you support them while keeping the team on track?",
  people_branding: "How would you help new Associates feel welcome and part of the community in their first month, when everyone works remotely?",
  academic_partnerships: "How would you research and approach a university office that could partner with IELSco on a programme?",
  media_partnerships: "How would you choose and approach a media or community partner for an IELSco event, and what would you agree on before you start?",
  corporate_partnerships: "How would you research a company that could sponsor an IELSco programme, and how would you make your first approach?",
  content_writer: "How would you turn a broad goal, such as \"more students should know about our scholarship guide\", into a practical piece of content and a plan to publish it?",
  content_creator: "How would you plan, film and edit a short video that explains one English-learning tip clearly, without a big budget?",
};

// Allocated Associate roles (keys stored in os_recruitment_candidates.assigned_role). Titles only: the interview
// questions and case cards stay in Company OS.
export const ROLE_TITLES: Record<string, string> = {
  project_manager: "Project Manager", delegate_experience: "Delegate Experience", social_growth: "Social Media & Audience Growth",
  kol_ugc: "KOL & UGC", graphic_designer: "Graphic Designer", people_development: "People Development",
  people_branding: "People Branding & Community Care", academic_partnerships: "Academic Partnerships",
  media_partnerships: "Media Partnerships", corporate_partnerships: "Corporate Partnerships", content_writer: "Content Writer",
  content_creator: "Content Creator",
};
