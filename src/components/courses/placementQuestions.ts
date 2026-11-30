// IELScourse placement check: 20 original multiple-choice questions, four per level (A1 to C1), written for IELSco.
// It gives a starting recommendation, not a certified CEFR result; the tutor confirms the level in the first sessions.
// Scoring: the learner is placed at the highest level, working upwards, where they answer at least 3 of 4 correctly.
import type { Level } from "./cefr";

const LEVELS: Level[] = ["A1", "A2", "B1", "B2", "C1"]; // kept local so Node can run this file in tests without the bundler

export interface Question { id: string; level: Level; prompt: string; context?: string; options: string[]; answer: number }

export const PLACEMENT_QUESTIONS: Question[] = [
  { id: "a1-1", level: "A1", prompt: "She ___ a teacher.", options: ["is", "are", "am", "be"], answer: 0 },
  { id: "a1-2", level: "A1", prompt: "I usually ___ breakfast at 7 a.m.", options: ["having", "have", "has", "to have"], answer: 1 },
  { id: "a1-3", level: "A1", prompt: "Where ___ you from?", options: ["is", "do", "are", "does"], answer: 2 },
  { id: "a1-4", level: "A1", prompt: "Choose the opposite of \"cheap\".", options: ["small", "new", "easy", "expensive"], answer: 3 },

  { id: "a2-1", level: "A2", prompt: "We ___ to the beach last weekend.", options: ["went", "go", "gone", "going"], answer: 0 },
  { id: "a2-2", level: "A2", prompt: "This bag is ___ than that one.", options: ["more heavy", "heavier", "heaviest", "heavy"], answer: 1 },
  { id: "a2-3", level: "A2", prompt: "Have you ever ___ sushi?", options: ["eat", "ate", "eaten", "eating"], answer: 2 },
  { id: "a2-4", level: "A2", prompt: "I'm tired ___ I stayed up late.", options: ["so", "but", "although", "because"], answer: 3 },

  { id: "b1-1", level: "B1", prompt: "If it rains tomorrow, we ___ the match.", options: ["will cancel", "would cancel", "cancelled", "had cancelled"], answer: 0 },
  { id: "b1-2", level: "B1", prompt: "She has lived in Surabaya ___ 2019.", options: ["for", "since", "from", "during"], answer: 1 },
  { id: "b1-3", level: "B1", prompt: "The report ___ by the manager yesterday.", options: ["approved", "has approved", "was approved", "is approving"], answer: 2 },
  {
    id: "b1-4", level: "B1", context: "Although the train was delayed, Maya still arrived on time for her interview.", prompt: "What happened?",
    options: ["Maya was late for the interview.", "The train left early.", "The interview was cancelled.", "Maya arrived on time despite the delay."], answer: 3,
  },

  { id: "b2-1", level: "B2", prompt: "If I ___ about the traffic, I would have left earlier.", options: ["had known", "knew", "have known", "would know"], answer: 0 },
  { id: "b2-2", level: "B2", prompt: "By the time we arrived, the film ___.", options: ["already started", "had already started", "has already started", "was already start"], answer: 1 },
  { id: "b2-3", level: "B2", prompt: "The new policy had a significant ___ on small businesses.", options: ["affect", "effort", "impact", "result"], answer: 2 },
  { id: "b2-4", level: "B2", prompt: "He denied ___ the confidential email.", options: ["to send", "send", "sent", "sending"], answer: 3 },

  { id: "c1-1", level: "C1", prompt: "___ had I sat down than the phone rang.", options: ["No sooner", "Hardly", "Barely", "Scarcely"], answer: 0 },
  {
    id: "c1-2", level: "C1", context: "The study's findings were inconclusive.", prompt: "What does this mean?",
    options: ["The findings were completely wrong.", "The findings did not lead to a clear answer.", "The findings were published late.", "The findings were easy to understand."], answer: 1,
  },
  { id: "c1-3", level: "C1", prompt: "It's high time we ___ a decision about the budget.", options: ["make", "will make", "made", "have made"], answer: 2 },
  { id: "c1-4", level: "C1", prompt: "Her argument was ___ by a lack of reliable evidence.", options: ["underlined", "understated", "undertaken", "undermined"], answer: 3 },
];

export interface PlacementResult { level: Level; score: number; correct: number; total: number; byLevel: Record<Level, number> }

export function scorePlacement(answers: Record<string, number>): PlacementResult {
  const byLevel = Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>;
  let correct = 0;
  for (const q of PLACEMENT_QUESTIONS) if (answers[q.id] === q.answer) { byLevel[q.level]++; correct++; }
  let level: Level = "A1";
  for (const l of LEVELS) {
    if (byLevel[l] >= 3) level = l;
    else break;
  }
  const total = PLACEMENT_QUESTIONS.length;
  return { level, score: Math.round((correct / total) * 100), correct, total, byLevel };
}
