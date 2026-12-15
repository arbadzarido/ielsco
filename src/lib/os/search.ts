// Company OS universal search: the deterministic query parser and the shared vocabulary of result types.
//
// Nothing here calls an AI model. A query is split into words; words that name a type ("tasks"), a state ("overdue"),
// a time ("this week"), a file type ("pdf"), a workspace ("elco"), a person or a division become filters the person can
// see and remove. Everything else is matched against the index in the database, with synonyms and aliases OR-ed in.
// When a word could mean two things the parser does not guess: it offers the categories instead.

export type SearchType =
  | "task" | "assignment" | "report" | "project" | "objective" | "milestone" | "document" | "person" | "candidate"
  | "period_report" | "review" | "event" | "meeting" | "partnership" | "request" | "kpi" | "division" | "campaign"
  | "content" | "agreement" | "letter" | "improvement";

export type SearchGroup =
  | "all" | "tasks" | "assignments" | "reports" | "projects" | "documents" | "people" | "recruitment" | "calendar"
  | "partnerships" | "help" | "other";

export const GROUPS: { key: SearchGroup; label: string; types: SearchType[] }[] = [
  { key: "all", label: "All", types: [] },
  { key: "tasks", label: "Tasks", types: ["task"] },
  { key: "assignments", label: "Assignments", types: ["assignment"] },
  { key: "reports", label: "Reports", types: ["report", "period_report", "review", "improvement"] },
  { key: "projects", label: "Projects", types: ["project", "objective", "milestone"] },
  { key: "documents", label: "Documents", types: ["document", "agreement", "letter"] },
  { key: "people", label: "People", types: ["person", "division"] },
  { key: "recruitment", label: "Recruitment", types: ["candidate"] },
  { key: "calendar", label: "Calendar", types: ["event", "meeting"] },
  { key: "partnerships", label: "Partnerships", types: ["partnership"] },
  { key: "help", label: "Help & SOPs", types: [] },
  { key: "other", label: "Other", types: ["request", "kpi", "campaign", "content"] },
];

export const TYPE_LABEL: Record<SearchType, string> = {
  task: "Task", assignment: "Assignment", report: "Report task", project: "Project", objective: "Objective",
  milestone: "Milestone", document: "Document", person: "Person", candidate: "Candidate", period_report: "Period report",
  review: "Review", event: "Event", meeting: "Meeting", partnership: "Partnership", request: "Request", kpi: "KPI",
  division: "Division", campaign: "Campaign", content: "Content", agreement: "Agreement", letter: "Letter",
  improvement: "Manager feedback",
};

export const groupOf = (t: string): SearchGroup => GROUPS.find((g) => g.key !== "all" && (g.types as string[]).includes(t))?.key ?? "other";
export const typesOf = (g: SearchGroup): SearchType[] | null => (g === "all" || g === "help" ? null : GROUPS.find((x) => x.key === g)!.types);

export const COMPANY_LABEL: Record<string, string> = { HQ: "HQ", IEL: "IELSco", ELC: "Elco AI" };
export const FILE_TYPES: { key: string; label: string }[] = [
  { key: "pdf", label: "PDF" }, { key: "docx", label: "Word (DOCX)" }, { key: "xlsx", label: "Excel (XLSX)" },
  { key: "pptx", label: "PowerPoint (PPTX)" }, { key: "gdoc", label: "Google Docs" }, { key: "gsheet", label: "Google Sheets" },
  { key: "gslides", label: "Google Slides" }, { key: "other", label: "Other files" },
];
export type SearchState = "open" | "review" | "blocked" | "closed" | "draft";
export const STATE_LABEL: Record<SearchState, string> = { open: "Open / in progress", review: "In review", blocked: "Blocked or on hold", closed: "Done or closed", draft: "Draft or proposed" };

// ── Vocabulary ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Words that name a category. Plural and common variants included. "people" is a category, not a division.
const TYPE_WORDS: Record<string, SearchGroup> = {
  task: "tasks", tasks: "tasks", todo: "tasks", todos: "tasks", "to-do": "tasks", "to-dos": "tasks",
  assignment: "assignments", assignments: "assignments",
  report: "reports", reports: "reports", feedback: "reports", review: "reports", reviews: "reports",
  project: "projects", projects: "projects", milestone: "projects", milestones: "projects", objective: "projects", objectives: "projects", okr: "projects", okrs: "projects",
  document: "documents", documents: "documents", doc: "documents", docs: "documents", file: "documents", files: "documents",
  contract: "documents", contracts: "documents", mou: "documents", template: "documents", templates: "documents", proposal: "documents", proposals: "documents",
  people: "people", person: "people", member: "people", members: "people", associate: "people", associates: "people", team: "people",
  candidate: "recruitment", candidates: "recruitment", applicant: "recruitment", applicants: "recruitment",
  meeting: "calendar", meetings: "calendar", event: "calendar", events: "calendar", calendar: "calendar",
  partner: "partnerships", partners: "partnerships", partnership: "partnerships", partnerships: "partnerships",
  kpi: "other", kpis: "other", request: "other", requests: "other", campaign: "other", campaigns: "other",
  sop: "help", sops: "help", guide: "help", guides: "help", tutorial: "help", tutorials: "help", handbook: "help", faq: "help",
  // Bahasa Indonesia
  tugas: "tasks", laporan: "reports", proyek: "projects", dokumen: "documents", berkas: "documents", kontrak: "documents",
  rapat: "calendar", acara: "calendar", kandidat: "recruitment", pelamar: "recruitment", mitra: "partnerships", panduan: "help",
};

// Synonyms widen matching only (OR-ed in the full-text query); they never merge entity types.
export const SYNONYMS: Record<string, string[]> = {
  task: ["todo"], todo: ["task"], assignment: ["task"],
  report: ["reports", "recap"], weekly: ["week"], monthly: ["month"],
  partner: ["partnership"], partnership: ["partner"],
  candidate: ["applicant"], applicant: ["candidate"],
  associate: ["member"], member: ["associate"],
  manager: ["lead"],
  sop: ["guide", "procedure", "tutorial", "handbook"], guide: ["sop", "tutorial"], tutorial: ["guide", "sop"], handbook: ["guide", "sop"],
  meeting: ["event", "minutes"], event: ["meeting"],
  doc: ["document"], document: ["doc"], deck: ["presentation", "slides"], presentation: ["deck", "slides"],
  okr: ["objective"], objective: ["okr"], kpi: ["metric", "indicator"],
  delegate: ["delegates", "participant"], delegates: ["delegate", "participant"],
  tugas: ["task"], laporan: ["report"], proyek: ["project"], dokumen: ["document"], rapat: ["meeting"], mitra: ["partner"],
  kontrak: ["contract"], panduan: ["guide", "sop"], bulanan: ["monthly", "month"], mingguan: ["weekly", "week"],
};

const STOP = new Set(["a", "an", "the", "of", "for", "to", "in", "on", "at", "my", "me", "i", "do", "does", "is", "are", "and", "with",
  "by", "from", "about", "show", "find", "all", "please", "can", "that", "this", "it", "be", "how", "what", "where", "who", "which", "when", "why"]);
const HELP_START = /^(how( do i| can i| to)?|what is|what are|where (do|can|is)|why|can i|guide to|tutorial|bagaimana|cara)\b/i;

export const WORKSPACE_WORDS: Record<string, "HQ" | "IEL" | "ELC"> = { hq: "HQ", ielsco: "IEL", iels: "IEL", elco: "ELC", "elco ai": "ELC" };
const FILE_WORDS: Record<string, string[]> = {
  pdf: ["pdf"], docx: ["docx"], word: ["docx"], xlsx: ["xlsx"], excel: ["xlsx"], spreadsheet: ["xlsx", "gsheet"], spreadsheets: ["xlsx", "gsheet"],
  pptx: ["pptx"], powerpoint: ["pptx"], slides: ["pptx", "gslides"], deck: ["pptx", "gslides"], decks: ["pptx", "gslides"],
  "google doc": ["gdoc"], "google docs": ["gdoc"], "google sheet": ["gsheet"], "google sheets": ["gsheet"], "google slides": ["gslides"],
};
const STATE_WORDS: Record<string, SearchState | "overdue"> = {
  overdue: "overdue", late: "overdue", terlambat: "overdue", selesai: "closed", blocked: "blocked", stuck: "blocked", "on hold": "blocked",
  done: "closed", completed: "closed", finished: "closed", closed: "closed",
  open: "open", active: "open", pending: "open", ongoing: "open", "in progress": "open", "to do": "open",
  draft: "draft", drafts: "draft", proposed: "draft", "in review": "review", "waiting for review": "review", "under review": "review", "awaiting review": "review",
};
const TIME_WORDS = ["today", "tomorrow", "yesterday", "this week", "next week", "last week", "this month", "next month", "last month"] as const;
type TimeWord = (typeof TIME_WORDS)[number];

// ── Dates ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export function timeRange(word: string, today: string): { from: string; to: string; label: string } | null {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const monday = addDays(today, -dow);
  const [y, m] = today.split("-").map(Number);
  const month = (dy: number) => { const d = new Date(Date.UTC(y, m - 1 + dy, 1)); return iso(d); };
  switch (word as TimeWord) {
    case "today": return { from: today, to: addDays(today, 1), label: "Today" };
    case "tomorrow": return { from: addDays(today, 1), to: addDays(today, 2), label: "Tomorrow" };
    case "yesterday": return { from: addDays(today, -1), to: today, label: "Yesterday" };
    case "this week": return { from: monday, to: addDays(monday, 7), label: "This week" };
    case "next week": return { from: addDays(monday, 7), to: addDays(monday, 14), label: "Next week" };
    case "last week": return { from: addDays(monday, -7), to: monday, label: "Last week" };
    case "this month": return { from: month(0), to: month(1), label: "This month" };
    case "next month": return { from: month(1), to: month(2), label: "Next month" };
    case "last month": return { from: month(-1), to: month(0), label: "Last month" };
    default: return null;
  }
}

// ── Parsing ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ParseContext = {
  today: string;
  people?: { id: string; full_name: string; short_name?: string | null }[];
  divisions?: { id: string; code: string; name: string }[];
  aliases?: { term: string; expands_to: string[] }[];
};
export type Chip =
  | { kind: "group"; value: SearchGroup; label: string; word: string }
  | { kind: "state"; value: SearchState; label: string; word: string }
  | { kind: "overdue"; label: string; word: string }
  | { kind: "time"; from: string; to: string; label: string; word: string }
  | { kind: "company"; value: string; label: string; word: string }
  | { kind: "owner"; value: string; label: string; word: string }
  | { kind: "division"; value: string; label: string; word: string }
  | { kind: "file"; value: string[]; label: string; word: string };
export type Parsed = {
  raw: string;
  text: string;        // what is left to match by text, after filter words are lifted out
  tsq: string;         // full-text query with prefixes, synonyms and aliases
  chips: Chip[];       // filters read from the query, each removable
  help: boolean;       // reads like a how-to question: Help Center first
  alternatives: SearchGroup[]; // categories worth offering when a word was ambiguous
  looksLikeId: boolean;
};

const clean = (s: string) => s.toLowerCase().replace(/[“”"']/g, "").replace(/\s+/g, " ").trim();
const tokenSafe = (w: string) => w.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
export const ID_PATTERN = /^[a-z]{2,5}-\d{2,}$/i;

export function parseQuery(input: string, ctx: ParseContext): Parsed {
  const raw = input.trim();
  let rest = ` ${clean(raw)} `;
  const chips: Chip[] = [];
  const alternatives = new Set<SearchGroup>();
  const looksLikeId = ID_PATTERN.test(raw.trim());
  const help = HELP_START.test(raw) || /\?\s*$/.test(raw);
  if (looksLikeId) return { raw, text: raw.trim(), tsq: buildTsQuery([raw.trim()], ctx), chips, help: false, alternatives: [], looksLikeId };

  const wordCount = () => rest.trim().split(" ").filter(Boolean).length;
  const take = (phrase: string) => {
    const re = new RegExp(`(^|\\s)${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|$)`);
    if (!re.test(rest)) return false;
    rest = rest.replace(re, " ");
    return true;
  };

  // Multi-word phrases first, then single words, longest first.
  for (const w of TIME_WORDS) if (take(w)) { const r = timeRange(w, ctx.today)!; chips.push({ kind: "time", from: r.from, to: r.to, label: r.label, word: w }); break; }
  for (const w of Object.keys(STATE_WORDS).sort((a, b) => b.length - a.length)) {
    if (chips.some((c) => c.kind === "state" || c.kind === "overdue")) break;
    if (take(w)) {
      const v = STATE_WORDS[w];
      chips.push(v === "overdue" ? { kind: "overdue", label: "Overdue", word: w } : { kind: "state", value: v, label: STATE_LABEL[v], word: w });
    }
  }
  for (const w of Object.keys(FILE_WORDS).sort((a, b) => b.length - a.length)) {
    if (take(w)) { chips.push({ kind: "file", value: FILE_WORDS[w], label: w.toUpperCase().startsWith("GOOGLE") ? w : w.toUpperCase(), word: w }); break; }
  }
  // A category word becomes a filter only when something else is left to search for; alone, it is the search itself.
  for (const w of Object.keys(TYPE_WORDS).sort((a, b) => b.length - a.length)) {
    if (help) { if (new RegExp(`(^|\\s)${w}(?=\\s|$)`).test(rest)) alternatives.add(TYPE_WORDS[w]); continue; }
    const re = new RegExp(`(^|\\s)${w.replace(/[-]/g, "\\-")}(?=\\s|$)`);
    if (!re.test(rest)) continue;
    const g = TYPE_WORDS[w];
    const others = wordCount() - 1 + chips.length;
    if (others > 0 && !chips.some((c) => c.kind === "group")) {
      take(w);
      chips.push({ kind: "group", value: g, label: GROUPS.find((x) => x.key === g)!.label, word: w });
    } else alternatives.add(g);
  }
  // Workspace, person and division names narrow only when they come with something else.
  for (const w of Object.keys(WORKSPACE_WORDS).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(^|\\s)${w}(?=\\s|$)`);
    if (re.test(rest) && wordCount() + chips.length > 1) { take(w); chips.push({ kind: "company", value: WORKSPACE_WORDS[w], label: COMPANY_LABEL[WORKSPACE_WORDS[w]], word: w }); break; }
  }
  if (wordCount() + chips.length > 1) {
    for (const word of rest.trim().split(" ")) {
      if (word.length < 3 || STOP.has(word)) continue;
      const people = (ctx.people ?? []).filter((p) => {
        const names = [p.short_name ?? "", ...p.full_name.split(/\s+/)].map((n) => clean(n)).filter(Boolean);
        return names.includes(word);
      });
      if (people.length === 1 && !chips.some((c) => c.kind === "owner")) {
        take(word); chips.push({ kind: "owner", value: people[0].id, label: `Owner: ${people[0].short_name || people[0].full_name.split(" ")[0]}`, word }); continue;
      }
      if (people.length > 1) alternatives.add("people");
      const div = (ctx.divisions ?? []).find((d) => clean(d.name) === word || clean(d.name).split(" ")[0] === word || clean(d.code) === word);
      if (div && !chips.some((c) => c.kind === "division") && wordCount() + chips.length > 1) {
        take(word); chips.push({ kind: "division", value: div.id, label: div.name, word });
      }
    }
  }

  const text = rest.replace(/\s+/g, " ").trim();
  const words = text.split(" ").filter((w) => w && !STOP.has(w));
  return { raw, text: words.join(" ") || (help ? "" : text), tsq: buildTsQuery(words, ctx), chips, help, alternatives: [...alternatives], looksLikeId };
}

// (word:* | synonym:* | alias & words) & (next …). Safe characters only; to_tsquery syntax cannot be injected.
export function buildTsQuery(words: string[], ctx: Pick<ParseContext, "aliases">): string {
  const aliases = new Map<string, string[]>();
  for (const a of ctx.aliases ?? []) aliases.set(clean(a.term), a.expands_to.map(clean));
  const joined = words.map(clean).join(" ");
  const parts: string[] = [];
  // Multi-word aliases ("global impact fellowship") are matched as a phrase first.
  let remaining = ` ${joined} `;
  for (const [term, exp] of aliases) {
    if (!term.includes(" ")) continue;
    if (remaining.includes(` ${term} `)) {
      remaining = remaining.replace(` ${term} `, " ");
      parts.push(group([term, ...exp]));
    }
  }
  for (const w of remaining.trim().split(" ").filter(Boolean)) {
    const alts = [w, ...(SYNONYMS[w] ?? []), ...(aliases.get(w) ?? [])];
    const g = group(alts);
    if (g) parts.push(g);
  }
  return parts.join(" & ");
}

function group(alternatives: string[]): string {
  const terms = [...new Set(alternatives)].map((a) => {
    const toks = a.split(/[\s-]+/).map(tokenSafe).filter(Boolean);
    if (!toks.length) return "";
    const t = toks.map((x) => (x.length >= 2 ? `${x}:*` : x));
    return t.length === 1 ? t[0] : `(${t.join(" & ")})`;
  }).filter(Boolean);
  if (!terms.length) return "";
  return terms.length === 1 ? terms[0] : `(${terms.join(" | ")})`;
}

// ── Display helpers ───────────────────────────────────────────────────────────────────────────────────────────────────
// Split «marked» snippet text into plain and highlighted parts (the database marks matches; nothing is invented here).
export function snippetParts(s: string | null | undefined): { text: string; hit: boolean }[] {
  if (!s) return [];
  const out: { text: string; hit: boolean }[] = [];
  const re = /«([^»]*)»/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), hit: false });
    out.push({ text: m[1], hit: true });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), hit: false });
  return out;
}

// Highlight query words inside a title.
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const words = clean(query).split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter((w) => w.length >= 2);
  if (!words.length) return [{ text, hit: false }];
  const split = new RegExp(`(${words.join("|")})`, "i");
  const whole = new RegExp(`^(${words.join("|")})$`, "i");
  return text.split(new RegExp(split.source, "ig")).filter(Boolean).map((p) => ({ text: p, hit: whole.test(p) }));
}

export const MATCHED_LABEL: Record<string, string> = {
  id: "ID", title: "title", details: "owner, project or division", description: "description", "document text": "text inside the file", similar: "similar spelling",
};

// Recent searches live on this device only.
const RECENT_KEY = "os.search.recent";
export function loadRecent(personId: string): string[] {
  try { const all = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}"); return Array.isArray(all[personId]) ? all[personId].slice(0, 8) : []; } catch { return []; }
}
export function saveRecent(personId: string, q: string) {
  const v = q.trim(); if (v.length < 2) return;
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}");
    all[personId] = [v, ...((all[personId] as string[] | undefined) ?? []).filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(all));
  } catch { /* storage blocked */ }
}
export function clearRecent(personId: string) {
  try { const all = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}"); delete all[personId]; localStorage.setItem(RECENT_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}
