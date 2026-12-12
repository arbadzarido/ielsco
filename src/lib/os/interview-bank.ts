// IELSco Associate Recruitment 2027 — group interview kit (founder brief, 6 Dec 2026).
// One role-based question bank per active Associate role, six unique case-study variants per role (a session has at
// most six candidates, so nobody in a session shares a case), the 45-minute session plan and the scoring rubric.
// Used by Company OS (managers) and the manager PDF guide. Applicants never receive this module: a video-interview
// candidate gets only their own case text, copied into their record by People.

export type DivisionId = "DIV-02" | "DIV-03" | "DIV-04" | "DIV-05" | "DIV-06" | "DIV-10";
export type Question = { area: "About you" | "Motivation" | "Role" | "Problem-solving" | "Commitment"; text: string; look: string };
export type Role = { key: string; title: string; division: DivisionId; summary: string; questions: Question[]; cases: string[] };

// Asked across every role (pick 1–2 per candidate); the role banks add the role-specific ones.
export const GENERAL_QUESTIONS: Question[] = [
  { area: "About you", text: "In 60 seconds: who are you, what are you studying, and what is one thing you've done that you're proud of?", look: "Clear, structured self-introduction; a concrete example." },
  { area: "Motivation", text: "Why IELSco and Elco AI, and why now? What do you understand about what we're building?", look: "Knows we connect Southeast Asian youth with English and global opportunities; a personal reason." },
  { area: "Motivation", text: "What do you hope to have learned or achieved after your first three months as an Associate?", look: "Realistic, specific goals linked to the role." },
  { area: "Commitment", text: "We ask for 10–12 hours a week. Walk us through a normal week: where would those hours come from?", look: "Honest, specific plan; names real commitments (classes, organisations, work)." },
  { area: "Commitment", text: "Tell us about a time you couldn't meet a deadline. What did you do, and when did you tell people?", look: "Owns it, communicates early, learns from it." },
];

const g = (area: Question["area"], text: string, look: string): Question => ({ area, text, look });

export const ROLES: Role[] = [
  // ── Operations (Renita) ──
  {
    key: "project_manager", title: "Project Manager", division: "DIV-02",
    summary: "Keeps programme plans (GIF and internal projects) on track: milestones, owners, risks and follow-ups in Company OS.",
    questions: [
      g("Role", "How do you break a big project into tasks so that everyone knows what to do next?", "Milestones → tasks → owners → deadlines; uses a shared tool."),
      g("Role", "What makes a status update useful to a manager who has only two minutes to read it?", "Done / next / blocked / decisions needed; short."),
      g("Role", "How do you keep track of risks in a project? Give one example of a risk you spotted early.", "Writes risks down, has an owner and a mitigation."),
      g("Role", "Which tools have you used to manage tasks (Notion, Trello, Sheets…)? What did you like or dislike?", "Practical familiarity; reasons, not brand names."),
      g("Problem-solving", "Two teammates disagree on a deadline that affects your project. What do you do?", "Facts first, finds the dependency, escalates if needed, records the decision."),
      g("Commitment", "Project work spikes before events. How would you handle a busy week at university at the same time?", "Plans ahead, tells the team early, asks for help."),
    ],
    cases: [
      "A project has six overdue tasks and none of them has a clear PIC. The event is in 10 days. What do you do first?",
      "The GIF delegate kit must be ready in 5 days, but the designer is sick and the printer needs 3 days. How do you rescue the timeline?",
      "Your manager asks for a project update in 30 minutes, but half the team hasn't updated their tasks in Company OS. What do you send?",
      "A partner moves a webinar forward by one week. Which three things would you check or change first in the plan?",
      "Two volunteers both believe they own the same task and have done duplicate work. How do you sort it out and prevent it next time?",
      "A weekly meeting keeps overrunning by 30 minutes and decisions aren't written down. What would you change from next week?",
    ],
  },
  {
    key: "delegate_experience", title: "Delegate Experience", division: "DIV-02",
    summary: "Looks after applicants and delegates from their first question to onboarding: FAQs, messages, schedules and feedback.",
    questions: [
      g("Role", "What does a good experience look like for a GIF delegate between paying and departing?", "Clear info, timely replies, no surprises, someone to ask."),
      g("Role", "How would you write a reply to an anxious parent asking whether the programme is safe?", "Calm, specific, honest, points to official info, offers a call."),
      g("Role", "How do you keep track of dozens of individual questions so nobody is forgotten?", "One tracker, statuses, response-time target."),
      g("Role", "What would you put in an FAQ for first-time international travellers?", "Documents, money, safety, contacts, schedule."),
      g("Problem-solving", "The same question keeps coming in 20 times a day. What do you do?", "Answer once publicly (FAQ/announcement), fix the root cause."),
      g("Commitment", "Delegates sometimes message at night or on weekends. How would you set boundaries and still respond on time?", "Response-time promise, office hours, urgent channel."),
    ],
    cases: [
      "A delegate says their passport expires two months after the trip and they're worried. How do you respond and what do you check?",
      "Ten delegates haven't submitted a required form and the deadline is tomorrow. What do you do today?",
      "A delegate complains publicly in the group chat that nobody answered their email. How do you handle it?",
      "A delegate cancels two weeks before departure and asks about a refund. What are your first steps?",
      "Two delegates in the same room group have a conflict on day one of the programme. What do you do?",
      "The onboarding call link was wrong and half the delegates missed the first 15 minutes. How do you recover?",
    ],
  },
  // ── Growth (Diandra) ──
  {
    key: "social_growth", title: "Social Media & Audience Growth", division: "DIV-03",
    summary: "Distributes IELSco and Elco AI content, grows and understands the audience, runs small experiments and reports what works.",
    questions: [
      g("Role", "Which metrics would you look at to judge whether an Instagram post worked, and why?", "Reach vs engagement vs saves/shares/follows; ties to the goal."),
      g("Role", "Who do you think IELSco's audience is, and where do they spend time online?", "Students/young professionals in SEA; IG, TikTok, LinkedIn."),
      g("Role", "How would you design a simple growth experiment? Give one example.", "One change, a metric, a time box, a comparison."),
      g("Role", "What makes people come back to a community, not just follow it once?", "Value, belonging, regular rhythm, replies."),
      g("Problem-solving", "A post goes viral but brings followers who aren't our audience. Good or bad? What would you do?", "Looks at quality, adjusts content/targeting."),
      g("Commitment", "Social media doesn't stop at weekends. How would you plan your posting and monitoring?", "Scheduling tools, rota, clear hours."),
    ],
    cases: [
      "An Instagram account has inconsistent reach and almost no organic growth. What would you prioritise in the next two weeks?",
      "Our Reels get views but very few new followers. What do you test first?",
      "Comments on our posts are mostly unanswered after 24 hours. How would you set up a simple routine to fix it?",
      "We want 500 new followers from Indonesian university students in a month. What three actions would you start with?",
      "A competitor's post about scholarships gets ten times our engagement on the same topic. What do you learn from it, and what do you do?",
      "Our TikTok has 30 videos but no clear pattern of what works. How would you find out what to make more of?",
    ],
  },
  {
    key: "kol_ugc", title: "KOL & UGC", division: "DIV-03",
    summary: "Finds and coordinates KOLs and UGC creators for Elco AI and IELSco: briefs, follow-ups and results.",
    questions: [
      g("Role", "How do you decide whether a KOL is a good fit for Elco AI? Name three things you'd check.", "Audience fit, engagement quality, values/reputation, past work."),
      g("Role", "What should a good UGC brief contain?", "Goal, key message, do/don't, format, deadline, usage rights."),
      g("Role", "Micro-KOLs or big KOLs for a small budget: which would you choose and why?", "Reasoned trade-off; engagement over reach."),
      g("Role", "How would you measure whether a KOL campaign worked?", "Codes/links, sign-ups, engagement, cost per result."),
      g("Problem-solving", "A creator delivers content that ignores half the brief. What do you do?", "Polite, specific feedback referencing the brief; one revision; learn."),
      g("Commitment", "Coordinating many creators needs fast replies. How would you manage that next to your studies?", "Tracker, batching, clear windows."),
    ],
    cases: [
      "A KOL agreed to post on Friday but hasn't posted and isn't replying. The campaign launches Monday. What do you do?",
      "We have budget for either one big KOL or eight micro-creators. How do you decide?",
      "A UGC video is good but mentions a competitor's product in the background. What do you do?",
      "Three creators sent content that all looks the same. How would you rewrite the brief for the next round?",
      "A KOL asks for double the fee after seeing the brief. How do you respond?",
      "After a campaign, sign-ups barely moved even though views were high. What would you investigate?",
    ],
  },
  // ── Creative (Ramdhani) ──
  {
    key: "graphic_designer", title: "Graphic Designer", division: "DIV-04",
    summary: "Designs posts, carousels, event identities and templates for IELSco and Elco AI, following the brand guidelines.",
    questions: [
      g("Role", "Walk us through how you go from a brief to a finished design.", "Clarify brief → references → drafts → feedback → final + files."),
      g("Role", "What makes a social media carousel easy to read on a phone?", "Hierarchy, contrast, one idea per slide, consistent layout."),
      g("Role", "How do you work with brand guidelines without making every design look the same?", "Uses system (colours, type, grid) creatively."),
      g("Role", "How do you organise your files so a teammate can find and reuse them?", "Naming, folders, source files, exports."),
      g("Problem-solving", "You receive feedback you disagree with. How do you respond?", "Asks why, explains reasoning, tests options, respects the decision."),
      g("Commitment", "Design requests often come with short deadlines. How do you plan your week to handle that?", "Buffers, asks priorities, communicates capacity."),
    ],
    cases: [
      "A manager requests a design with an unclear brief and an urgent deadline. How do you handle it?",
      "You must make a 10-slide carousel in one day and you only have text, no photos. What's your approach?",
      "Your design is approved, but the next day the founder asks for big changes two hours before posting. What do you do?",
      "Three people give you conflicting feedback on the same poster. How do you resolve it?",
      "You need to design an event identity that works on Instagram, a Zoom background and a printed banner. Where do you start?",
      "A teammate's design breaks the brand guidelines and it's going live in an hour. What do you do?",
    ],
  },
  // ── People (Yasmine) ──
  {
    key: "people_development", title: "People Development", division: "DIV-05",
    summary: "Supports recruitment, onboarding, training and engagement so Associates feel supported and grow.",
    questions: [
      g("Role", "What makes a good onboarding experience for a new remote team member in their first week?", "Welcome, clear first tasks, a buddy, tools access, check-in."),
      g("Role", "How would you screen 50 applications fairly in a short time?", "Criteria first, consistent notes, evidence-based, second opinion."),
      g("Role", "How can a remote team keep people engaged without adding more meetings?", "Recognition, async rituals, clear goals, light check-ins."),
      g("Role", "What would you include in a simple training session for new Associates?", "Purpose, tools, ways of working, practice, Q&A."),
      g("Problem-solving", "An Associate tells you privately that they feel ignored by their manager. What do you do?", "Listen, confidentiality, facts, support, involve People manager."),
      g("Commitment", "People work can be sensitive and unpredictable. How would you handle confidentiality and timing?", "Discretion, boundaries, escalates appropriately."),
    ],
    cases: [
      "A manager reports that a team member keeps missing deadlines. How do you approach the situation?",
      "Five new Associates joined last week and two haven't opened Company OS yet. What do you do?",
      "Feedback says onboarding was confusing because information was spread across many chats. What would you change?",
      "An Associate wants to switch division after one month. How do you handle the request?",
      "Engagement in the weekly team meeting has dropped to half the team. What would you try first?",
      "Two Associates had a heated argument in a group chat. As People, what are your first steps?",
    ],
  },
  {
    key: "people_branding", title: "People Branding & Community Care", division: "DIV-05",
    summary: "Tells the stories of the people behind IELSco and looks after members and Associates so they feel welcome.",
    questions: [
      g("Role", "How would you tell the story of an Associate's work so that others want to join?", "Real person, specific outcome, honest, consent."),
      g("Role", "What makes someone feel welcome in an online community in their first week?", "Personal greeting, clear next step, someone to talk to."),
      g("Role", "How do you collect feedback from members in a way that people actually answer?", "Short, timely, specific, close the loop."),
      g("Role", "What should we never post about a member or Associate?", "Without consent; private info; mistakes; minors' details."),
      g("Problem-solving", "A member posts a negative comment about their experience. How do you respond?", "Acknowledge, take it private, fix, follow up."),
      g("Commitment", "Community care means being consistently present. How would you fit that around your studies?", "Fixed check-in times, rota, tools."),
    ],
    cases: [
      "A new member joined the community but hasn't said anything in two weeks. How would you welcome them back?",
      "We want a monthly 'Associate spotlight'. How would you pick the person and gather the story?",
      "An Associate shares a personal struggle in a group chat. How do you respond, publicly and privately?",
      "Our community survey got only 8 responses out of 300 members. What would you do differently next time?",
      "A spotlight post is ready, but the featured person now asks to remove a detail. What do you do?",
      "Members say the weekly Circle feels 'cliquey'. What would you try to make newcomers feel included?",
    ],
  },
  // ── Business / Partnerships (Shafira) ──
  {
    key: "academic_partnerships", title: "Academic Partnerships", division: "DIV-06",
    summary: "Researches universities and their international offices and drafts outreach for programmes like GIF.",
    questions: [
      g("Role", "How would you find the right person to contact at a university we don't know?", "International office, faculty, LinkedIn, alumni; verifies."),
      g("Role", "What makes a cold outreach email to a university likely to get a reply?", "Short, specific value, relevant, clear ask."),
      g("Role", "How would you qualify which universities to approach first?", "Fit criteria: region, students, programmes, past partners."),
      g("Role", "What would you track in a partnership pipeline?", "Stage, contact, last touch, next step, owner, date."),
      g("Problem-solving", "A university says they're interested 'next semester'. What do you do now?", "Records, sets reminder, keeps warm, asks for timing."),
      g("Commitment", "Outreach needs steady follow-up for weeks. How would you keep that consistent?", "Weekly block, tracker, templates."),
    ],
    cases: [
      "A university international office showed interest but hasn't replied for two weeks after our proposal. What's your next step?",
      "You have 3 days to list 20 suitable universities in Thailand for GIF. How do you approach it?",
      "A lecturer wants to partner but says the university's formal process takes three months. What would you do in the meantime?",
      "Your first 15 outreach emails got no replies. What would you change?",
      "A university asks for an MoU draft and you've never written one. What are your first steps?",
      "Two universities from the same city want exclusive partnership with us. How do you handle it?",
    ],
  },
  {
    key: "media_partnerships", title: "Media Partnerships", division: "DIV-06",
    summary: "Builds media and community partnerships that promote IELSco events and programmes, and tracks deliverables.",
    questions: [
      g("Role", "What is a media partnership, and what does each side usually get?", "Exposure exchange; logos, posts, tickets; clear deliverables."),
      g("Role", "How would you choose media partners for a scholarship webinar?", "Audience fit, reach quality, reliability."),
      g("Role", "What should be written down before a media partnership starts?", "Deliverables, dates, assets, contacts, approval process."),
      g("Role", "How would you show a partner that the collaboration worked?", "Report: reach, clicks, sign-ups, screenshots."),
      g("Problem-solving", "A media partner posts with the wrong date. What do you do?", "Quick, polite correction request; correct assets; check others."),
      g("Commitment", "Event weeks bring many partner messages. How would you manage them?", "Tracker, templates, priority order."),
    ],
    cases: [
      "A media partner agreed to promote our event but hasn't posted, and the event is in 3 days. What do you do?",
      "You need 10 media partners for an event in two weeks and have none yet. Where do you start?",
      "A media partner asks for a paid fee, which we didn't plan. How do you respond?",
      "After the event, a partner asks for a report we never prepared. What do you send?",
      "Two partners received different versions of the poster and one is outdated. How do you fix it?",
      "A partner's audience reacted negatively to our post on their page. What are your next steps?",
    ],
  },
  {
    key: "corporate_partnerships", title: "Corporate Partnerships", division: "DIV-06",
    summary: "Reaches potential sponsors for GIF and programmes, prepares proposals and tracks what each sponsor receives.",
    questions: [
      g("Role", "Why would a company sponsor a student programme like GIF? Give two reasons.", "Brand, talent pipeline, CSR, market access."),
      g("Role", "What should a sponsorship proposal include?", "Who we are, audience, packages, benefits, timeline, contact."),
      g("Role", "How do you qualify a prospect before spending time on a proposal?", "Fit, budget cycle, decision-maker, past sponsorships."),
      g("Role", "How do you keep a sponsor happy after they've paid?", "Deliver on time, report, thank, involve them."),
      g("Problem-solving", "A sponsor wants benefits we can't deliver. What do you say?", "Honest, offers alternatives, no over-promising."),
      g("Commitment", "Corporate deals take weeks of follow-ups. How do you stay consistent?", "Pipeline, reminders, weekly blocks."),
    ],
    cases: [
      "A potential sponsor is interested but hasn't replied after receiving our proposal. What's your next step?",
      "A company asks for our audience numbers before a call, and some data is missing. What do you send?",
      "A sponsor's deadline is in two days but our deck isn't ready. What do you do?",
      "A company offers products (in-kind) instead of money. How do you evaluate the offer?",
      "You have 10 prospects and time for only 4 proposals this week. How do you choose?",
      "A sponsor complains their logo was too small on the event banner. How do you respond?",
    ],
  },
  // ── Marketing (Rasya) ──
  {
    key: "content_writer", title: "Content Writer", division: "DIV-10",
    summary: "Writes captions, scripts, articles and educational content for IELSco and Elco AI in our voice.",
    questions: [
      g("Role", "How do you write a hook that makes someone stop scrolling? Give an example for IELSco.", "Short, concrete, benefit or number; example given."),
      g("Role", "What's the difference between writing for an Instagram caption and an article?", "Length, structure, scanning, CTA."),
      g("Role", "How would you turn a long scholarship guide into three social posts?", "Pick key points, one idea per post, CTA."),
      g("Role", "How do you check that your writing is accurate before publishing?", "Sources, dates, names, second reader."),
      g("Problem-solving", "Your caption gets edited heavily by your manager. What do you learn from it?", "Looks for patterns, asks why, updates approach."),
      g("Commitment", "Content calendars have fixed deadlines. How do you make sure you deliver drafts on time?", "Plans ahead, drafts early, flags risks."),
    ],
    cases: [
      "A campaign gets good reach but very low engagement. What would you investigate and change in the copy?",
      "You must write a caption announcing GIF Thailand in under 100 words. What goes in, and in what order?",
      "A brief says 'make it fun' but the topic is visa requirements. How do you approach it?",
      "Your article draft is 1,500 words; the editor wants 600 without losing key info. How do you cut it?",
      "Two content pillars (scholarships and English tips) compete for the same week. How would you plan the posts?",
      "A post you wrote has a factual mistake that a follower points out. What do you do?",
    ],
  },
  {
    key: "content_creator", title: "Content Creator", division: "DIV-10",
    summary: "Plans and produces short-form video and visual content end to end, in the brand voice and campaign goals.",
    questions: [
      g("Role", "Walk us through how you plan, shoot and edit a 30-second Reel.", "Idea/hook → script → shot list → edit → captions → post."),
      g("Role", "What makes the first three seconds of a video work?", "Hook, motion, text, curiosity."),
      g("Role", "How would you make an educational video about English feel entertaining?", "Format, story, humour, relatability."),
      g("Role", "Which tools do you use for editing, and what's your workflow for subtitles?", "CapCut/Premiere etc.; accurate subtitles."),
      g("Problem-solving", "A video took you six hours but performed badly. What do you do next?", "Analyses, compares, iterates, faster next time."),
      g("Commitment", "Video production can take longer than planned. How do you manage your time?", "Simple formats, batching, buffers."),
    ],
    cases: [
      "Our videos get views but almost no shares. What would you change in the next three videos?",
      "You must make a recap video of a Zoom event with only screen recordings. What's your plan?",
      "A trend is going viral today, but the brand guidelines limit what we can post. How do you decide whether and how to join?",
      "You have one day to produce three short videos for a campaign launch. How do you plan it?",
      "A speaker in your video asks you to remove their face after it's posted. What do you do?",
      "Feedback says our videos 'look too much like ads'. What would you change?",
    ],
  },
];

export const ROLE_BY_KEY = Object.fromEntries(ROLES.map((r) => [r.key, r])) as Record<string, Role>;
export const rolesFor = (division: string | null) => ROLES.filter((r) => r.division === division);
export const caseFor = (role: string | null | undefined, index: number | null | undefined) => {
  const r = role ? ROLE_BY_KEY[role] : undefined;
  if (!r) return null;
  const i = ((index ?? 0) % r.cases.length + r.cases.length) % r.cases.length;
  return { label: `${r.title} · Case ${String.fromCharCode(65 + i)}`, text: r.cases[i] };
};

// Default role from the careers role ids (1st choice, 2nd choice) and the allocated division.
const CAREERS_ROLE: Record<string, string> = {
  O1: "project_manager", O2: "delegate_experience", G2: "social_growth", G3: "kol_ugc", C2: "social_growth",
  K1: "graphic_designer", K2: "graphic_designer", P2: "people_development", P1: "people_branding", C1: "people_branding",
  R1: "academic_partnerships", R2: "media_partnerships", R3: "corporate_partnerships", G1: "content_writer", G4: "content_creator",
  L1: "content_writer", L2: "project_manager",
};
const DIVISION_DEFAULT: Record<DivisionId, string> = {
  "DIV-02": "project_manager", "DIV-03": "social_growth", "DIV-04": "graphic_designer", "DIV-05": "people_development",
  "DIV-06": "academic_partnerships", "DIV-10": "content_writer",
};
export function defaultRole(division: string | null, role1: string | null, role2: string | null): string | null {
  if (!division || !(division in DIVISION_DEFAULT)) return null;
  for (const id of [role1, role2]) {
    const k = id ? CAREERS_ROLE[id] : undefined;
    if (k && ROLE_BY_KEY[k].division === division) return k;
  }
  return DIVISION_DEFAULT[division as DivisionId];
}

// 45-minute group session (max 6 candidates).
export const SESSION_PLAN: [string, string, string][] = [
  ["00:00–03:00", "Welcome and rules", "Introduce yourself, the format, the 60-second rule and that there are no follow-up questions."],
  ["03:00–08:00", "Candidate introductions", "Each candidate: up to 45 seconds (name, university, allocated role)."],
  ["08:00–28:00", "General and role questions", "Two rounds. Each candidate answers one general and one role question, 60 seconds each, in a fixed order."],
  ["28:00–38:00", "Individual case studies", "Read each candidate their own case card; 60 seconds to answer. No two candidates share a case."],
  ["38:00–42:00", "Commitment", "One commitment question for everyone, 30–40 seconds each."],
  ["42:00–45:00", "Close", "Thank everyone, explain next steps (results 16 Dec), no feedback on performance."],
];

// Standard rubric: every criterion scored 1–5; the weighted total is a guide for the final review, not a decision.
// One rubric for group, individual and video interviews. `assess` is what the manager looks for; one/three/five anchor
// the 1–5 scale. Weights total 100; the weighted score is out of 5 and is a guide, never the decision on its own.
export const RUBRIC: { key: string; label: string; weight: number; assess: string[]; one: string; three: string; five: string }[] = [
  { key: "motivation_alignment", label: "Motivation & Organizational Alignment", weight: 15,
    assess: ["Do they understand why they want to join?", "Do their expectations fit IELSco's work and culture?"],
    one: "Generic or unclear reasons; little idea what IELSco does.", three: "Clear personal reason; basic understanding of IELSco.", five: "Specific, genuine reasons tied to our mission and the role." },
  { key: "communication", label: "Communication & Clarity", weight: 15,
    assess: ["Can they explain ideas clearly and in order?", "Did they understand and answer the question asked?", "Accent and perfect grammar don't count: is it clear enough for the role?"],
    one: "Hard to follow, even allowing for nerves or connection.", three: "Understandable and organised; enough for the role.", five: "Clear, structured and concise within the time." },
  { key: "role_understanding", label: "Role Understanding & Relevant Skills", weight: 20,
    assess: ["Do they understand what their allocated role does?", "Do they show relevant skills or the potential to learn them?"],
    one: "Doesn't know what the role involves.", three: "Understands the main tasks; some relevant examples.", five: "Understands the role well, with relevant examples or ideas." },
  { key: "problem_solving", label: "Study Case & Problem-Solving", weight: 25,
    assess: ["Did they find the main problem in their case?", "Did they prioritise and suggest practical actions?", "Did they explain their reasoning?"],
    one: "No clear approach; jumps to unrelated ideas.", three: "Sensible first steps; covers the main issue.", five: "Prioritises well, practical steps, considers people and impact." },
  { key: "ownership", label: "Ownership & Initiative", weight: 15,
    assess: ["Do they take responsibility in their examples?", "Do they act instead of waiting for instructions?"],
    one: "Blames others; no sign of follow-through.", three: "Takes responsibility in examples.", five: "Clear examples of owning tasks, communicating early, learning." },
  { key: "commitment", label: "Commitment & Availability", weight: 10,
    assess: ["Can they realistically give the expected hours?", "Are their availability and expectations reasonable?"],
    one: "Unrealistic or unclear availability.", three: "Realistic hours with some uncertainty.", five: "Clear, honest plan for 10–12 hours a week." },
];

export const SCORE_MEANING: { value: string; label: string }[] = [
  { value: "1", label: "1 · Significantly below expectations" }, { value: "2", label: "2 · Below expectations" },
  { value: "3", label: "3 · Meets basic expectations" }, { value: "4", label: "4 · Strong" }, { value: "5", label: "5 · Excellent" },
];

// Stored values are unchanged from the first interview rubric; labels follow the review guide.
export const RECOMMENDATIONS_V2: { value: string; label: string; short: string; help: string; justify: boolean }[] = [
  { value: "strongly_recommended", label: "Strong Yes", short: "Strong Yes", help: "Clearly shows strong potential and role fit.", justify: true },
  { value: "recommended", label: "Yes", short: "Yes", help: "Meets the expected standard and should advance.", justify: false },
  { value: "further_consideration", label: "Hold / Waitlist", short: "Hold", help: "Potential is there; needs more review or depends on capacity.", justify: true },
  { value: "not_recommended", label: "No", short: "No", help: "Doesn't yet meet the minimum expectations for the role.", justify: true },
];
export const recommendationLabel = (v: string | null | undefined) => RECOMMENDATIONS_V2.find((r) => r.value === v)?.label ?? null;

// The organisation's final decision, separate from any manager's recommendation.
export const FINAL_DECISIONS: { value: string; label: string; help: string }[] = [
  { value: "advance", label: "Advance to Apprenticeship", help: "Selected: they start the apprenticeship after results are published." },
  { value: "waitlist", label: "Waitlist", help: "Not now; may be offered a place if capacity opens." },
  { value: "not_selected", label: "Not Selected", help: "Doesn't continue in this recruitment." },
];
export const decisionLabel = (v: string | null | undefined) => (v ? FINAL_DECISIONS.find((d) => d.value === v)?.label ?? v : "Pending");

export function weightedScore(ratings: Record<string, string | number | undefined>): number | null {
  let total = 0, w = 0;
  for (const c of RUBRIC) {
    const v = Number(ratings[c.key]);
    if (v >= 1 && v <= 5) { total += v * c.weight; w += c.weight; }
  }
  return w === 100 ? Math.round((total / 100) * 100) / 100 : null;
}

// The asynchronous video interview prompts live with the applicant-facing data (src/data/careers/recruitment.ts).
export { VIDEO_SECTIONS, VIDEO_ROLE_QUESTIONS } from "../../data/careers/recruitment.ts";
