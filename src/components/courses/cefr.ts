// CEFR levels and the four IELScourse learning transitions, in plain language. Shared by the public page, the registration
// form, the placement test and the dashboard. The descriptions are IELSco's own summaries of what learners work on; they are
// not the official CEFR descriptor text.

export type Level = "A1" | "A2" | "B1" | "B2" | "C1";
export type Transition = "A1-A2" | "A2-B1" | "B1-B2" | "B2-C1";
export const LEVELS: Level[] = ["A1", "A2", "B1", "B2", "C1"];

export const LEVEL_NAME: Record<Level, string> = {
  A1: "Beginner", A2: "Elementary", B1: "Intermediate", B2: "Upper intermediate", C1: "Advanced",
};

/** "Sounds like me" statements a learner can use to place themselves. */
export const LEVEL_SELF_CHECK: Record<Level, string> = {
  A1: "I know some words and phrases. I can introduce myself, but I often need people to speak slowly.",
  A2: "I can talk about my day, my family and my plans in simple sentences, and handle simple situations like ordering food.",
  B1: "I can follow most everyday conversations and tell a story or explain an opinion, though I still pause to find words.",
  B2: "I can discuss most topics, follow meetings or lectures, and write clear texts. I want to sound more natural and precise.",
  C1: "I use English comfortably for study or work. I want more nuance, flexibility and accuracy at a high level.",
};

export interface TransitionInfo {
  id: Transition;
  label: string;
  title: string;
  from: string;
  to: string;
  focus: string[];
}

export const TRANSITIONS: TransitionInfo[] = [
  {
    id: "A1-A2", label: "A1 → A2", title: "From first words to everyday English",
    from: "You know some basic words and phrases.",
    to: "You talk about daily life, routines, shopping and plans, and understand simple conversations.",
    focus: ["Core grammar: present, past and future in simple sentences", "Everyday vocabulary you use every week", "Asking and answering questions with confidence"],
  },
  {
    id: "A2-B1", label: "A2 → B1", title: "From simple sentences to independent English",
    from: "You manage simple, familiar situations.",
    to: "You describe experiences, give reasons and opinions, and handle travel, study and work situations on your own.",
    focus: ["Connecting ideas: because, although, if, so", "Telling stories and explaining what happened", "Listening to natural-speed English"],
  },
  {
    id: "B1-B2", label: "B1 → B2", title: "From getting by to speaking with confidence",
    from: "You follow everyday English but hesitate in longer conversations.",
    to: "You discuss ideas fluently, follow meetings and lectures, and write clear, structured texts.",
    focus: ["Fluency and longer turns in discussion", "Accuracy with complex grammar", "Structured writing: emails, essays, reports"],
  },
  {
    id: "B2-C1", label: "B2 → C1", title: "From confident to advanced",
    from: "You use English well in most situations.",
    to: "You express yourself precisely and flexibly for academic and professional purposes.",
    focus: ["Nuance, tone and natural expressions", "Academic and professional English", "Advanced accuracy in speaking and writing"],
  },
];

export const transition = (id: Transition) => TRANSITIONS.find((t) => t.id === id)!;

/** The transition a learner at a given level joins. C1 learners join the top transition to consolidate and refine. */
export function transitionFor(level: Level): Transition {
  return level === "A1" ? "A1-A2" : level === "A2" ? "A2-B1" : level === "B1" ? "B1-B2" : "B2-C1";
}
