// IELSco Batch 3 — Reflection & Feedback. Twenty questions in six sections (A–F).
// The database validates answers against the same spec (b3_feedback_spec() in
// supabase/migrations/20261224000000_batch3_offboarding.sql); tests/batch3.test.mjs keeps the two in step.

export type QuestionType = "rating" | "nps" | "choice" | "multi" | "text";

export type Question = {
  id: string;
  type: QuestionType;
  required: boolean;
  label: string;
  hint?: string;
  options?: readonly string[];
  /** Low and high anchors for rating scales. */
  scale?: readonly [string, string];
};

export type Section = { key: string; title: string; intro: string; questions: Question[] };

const RATING_ANCHORS = ["Very poor", "Excellent"] as const;

export const SKILL_OPTIONS = [
  "Communication", "Leadership", "Project management", "Teamwork", "Writing", "Design",
  "Public speaking", "Negotiation", "Data and research", "Time management", "Problem solving", "English",
] as const;

export const VOICE_OPTIONS = ["Always", "Often", "Sometimes", "Rarely", "Never"] as const;
export const TRANSITION_OPTIONS = ["Positively", "No real effect", "Somewhat negatively", "Very negatively", "Not sure"] as const;
export const STAY_OPTIONS = ["Alumni network", "GIF committee", "Mentoring newer members", "Events and sessions", "Not right now"] as const;
export const FOLLOW_UP_OPTIONS = ["Yes, you can contact me", "No, please don't"] as const;

export const SECTIONS: Section[] = [
  {
    key: "A", title: "Your role and experience",
    intro: "Start with the big picture. There are no right answers.",
    questions: [
      { id: "q01", type: "rating", required: true, label: "Overall, how would you rate your Batch 3 experience?", scale: RATING_ANCHORS },
      { id: "q02", type: "text", required: true, label: "What did your work mostly involve?", hint: "A few lines is enough." },
      { id: "q03", type: "text", required: false, label: "What are you most proud of from this term?" },
    ],
  },
  {
    key: "B", title: "Leadership and communication",
    intro: "Be honest about how you were led. This goes to the founder only.",
    questions: [
      { id: "q04", type: "rating", required: true, label: "How clear were your goals and responsibilities?", scale: ["Not clear at all", "Very clear"] },
      { id: "q05", type: "rating", required: true, label: "How well did your manager and the founders support you?", scale: ["Not at all", "Very well"] },
      { id: "q06", type: "text", required: false, label: "What should the leaders have done differently?" },
    ],
  },
  {
    key: "C", title: "Teamwork and culture",
    intro: "How it felt to work with the people around you.",
    questions: [
      { id: "q07", type: "rating", required: true, label: "How well did your division work together?", scale: ["Not well", "Very well"] },
      { id: "q08", type: "choice", required: true, label: "Did you feel your voice was heard?", options: VOICE_OPTIONS },
      { id: "q09", type: "text", required: false, label: "Tell us about a moment when the team worked well, or didn't." },
    ],
  },
  {
    key: "D", title: "Learning and growth",
    intro: "What you take away from the term.",
    questions: [
      { id: "q10", type: "multi", required: true, label: "Which skills grew the most?", hint: "Pick up to five.", options: SKILL_OPTIONS },
      { id: "q11", type: "rating", required: true, label: "How much did this term help your career?", scale: ["Not at all", "A lot"] },
      { id: "q12", type: "text", required: false, label: "What did you hope to learn but didn't get to?" },
    ],
  },
  {
    key: "E", title: "Organisation, transition and systems",
    intro: "IELSco changed a lot this term. Tell us how that landed for you.",
    questions: [
      { id: "q13", type: "choice", required: true, label: "How did the leadership transition affect your work?", options: TRANSITION_OPTIONS },
      { id: "q14", type: "rating", required: true, label: "How well were changes explained to you?", scale: ["Very poorly", "Very well"] },
      { id: "q15", type: "text", required: false, label: "Which tools, systems or processes got in your way?" },
      { id: "q16", type: "text", required: true, label: "What should IELSco stop, start or keep doing?", hint: "Criticism is welcome. It helps the next team." },
    ],
  },
  {
    key: "F", title: "Looking ahead",
    intro: "Last few. Then your certificate is ready.",
    questions: [
      { id: "q17", type: "nps", required: true, label: "How likely are you to recommend IELSco to a friend?", scale: ["Not likely", "Very likely"] },
      { id: "q18", type: "multi", required: false, label: "Would you like to stay involved?", options: STAY_OPTIONS },
      { id: "q19", type: "text", required: false, label: "Anything you want to tell the founder directly?", hint: "Say it plainly. Nothing you write here affects your certificate." },
      { id: "q20", type: "choice", required: false, label: "Can we contact you to follow up on your answers?", options: FOLLOW_UP_OPTIONS },
    ],
  },
];

export const QUESTIONS: Question[] = SECTIONS.flatMap((s) => s.questions);
export const REQUIRED_IDS = QUESTIONS.filter((q) => q.required).map((q) => q.id);
export const TEXT_MAX = 4000;
export const MULTI_MAX = 5;

export type Answers = Record<string, string | number | string[] | null | undefined>;

export function isAnswered(q: Question, v: Answers[string]): boolean {
  if (v === null || v === undefined) return false;
  if (q.type === "multi") return Array.isArray(v) && v.length > 0;
  if (q.type === "rating" || q.type === "nps") return typeof v === "number";
  return typeof v === "string" && v.trim().length > 0;
}

/** Client-side check before sending. The database repeats every rule, so this is for clear messages only. */
export function validateAnswers(a: Answers): { ok: true; clean: Record<string, string | number | string[]> } | { ok: false; missing: string[]; invalid: string[] } {
  const missing: string[] = [];
  const invalid: string[] = [];
  const clean: Record<string, string | number | string[]> = {};
  for (const q of QUESTIONS) {
    const v = a[q.id];
    if (!isAnswered(q, v)) { if (q.required) missing.push(q.id); continue; }
    switch (q.type) {
      case "rating": if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 5) invalid.push(q.id); else clean[q.id] = v as number; break;
      case "nps": if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 10) invalid.push(q.id); else clean[q.id] = v as number; break;
      case "choice": if (!q.options?.includes(v as string)) invalid.push(q.id); else clean[q.id] = v as string; break;
      case "multi": {
        const arr = v as string[];
        if (arr.length > MULTI_MAX || arr.some((x) => !q.options?.includes(x)) || new Set(arr).size !== arr.length) invalid.push(q.id);
        else clean[q.id] = arr;
        break;
      }
      case "text": {
        const t = (v as string).trim();
        if (t.length > TEXT_MAX) invalid.push(q.id); else clean[q.id] = t;
        break;
      }
    }
  }
  return missing.length || invalid.length ? { ok: false, missing, invalid } : { ok: true, clean };
}
