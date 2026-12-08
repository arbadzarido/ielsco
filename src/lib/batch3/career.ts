// Batch 3 career preferences and opportunity categories. The database checks the same lists
// (b3_save_career in 20261224000000_batch3_offboarding.sql); tests/batch3.test.mjs keeps them in step.

export const INDUSTRIES = [
  "Education", "Technology", "Finance and banking", "Consulting", "Marketing and media", "Creative and design",
  "Government and public policy", "NGO and development", "Healthcare and pharma", "Law", "Hospitality and tourism",
  "Manufacturing and energy", "Research and academia", "Other",
] as const;

export const CAREER_PATHS = [
  "Company employee", "Startup", "Public sector", "NGO or international organisation", "Further study", "Start my own business", "Not sure yet",
] as const;

export const ARRANGEMENTS = ["Remote", "Hybrid", "On-site"] as const;
export const RELOCATION = ["Yes", "Open to it", "No"] as const;
export const AVAILABILITY = ["Now", "Within 1 month", "In 1-3 months", "In 3-6 months", "After I graduate", "Not available yet"] as const;
export const CURRENT_STATUS = ["Student", "Fresh graduate", "Employed full time", "Part time or freelance", "Looking for work", "Other"] as const;
export const CURRENCIES = ["IDR", "SGD", "MYR", "THB", "USD", "EUR", "CNY", "AUD", "JPY", "GBP"] as const;
export const PERIODS = ["month", "year"] as const;

export type OpportunityKey =
  | "internship" | "gif_summer_delegate" | "gif_summer_committee" | "gif_winter_delegate" | "gif_winter_committee"
  | "consultation" | "collaboration";

export const OPPORTUNITIES: { key: OpportunityKey; title: string; body: string }[] = [
  { key: "internship", title: "International or remote internship",
    body: "Through a network of 100+ companies across Asia-Pacific. Allowances depend on the company. SGD 600–900 a month is an indicative range, not an offer." },
  { key: "gif_summer_delegate", title: "GIF Summer delegate (Singapore, Malaysia, Thailand)",
    body: "Delegate places. Planning figures: about 25 fully funded and 75 partially funded or self-funded places. These are indicative and may change." },
  { key: "gif_summer_committee", title: "GIF Summer committee role", body: "Help run the programme as part of the committee." },
  { key: "gif_winter_delegate", title: "GIF Winter delegate (China)", body: "Delegate places for the winter programme. Numbers and funding are still being planned." },
  { key: "gif_winter_committee", title: "GIF Winter committee role", body: "Help run the winter programme as part of the committee." },
  { key: "consultation", title: "Career consultation with the founder", body: "A one-to-one conversation, subject to the founder's availability." },
  { key: "collaboration", title: "Future collaboration", body: "Projects, partnerships or events we might build together later." },
];

export const OPPORTUNITY_LABEL: Record<OpportunityKey, string> = Object.fromEntries(OPPORTUNITIES.map((o) => [o.key, o.title])) as Record<OpportunityKey, string>;

export const CONSENTS = [
  { key: "contact", label: "Contact me when an opportunity matches my preferences." },
  { key: "share", label: "Share my profile with a partner company when there is a match. You will ask me first for each company." },
  { key: "gif", label: "Contact me about GIF delegate places or committee roles." },
  { key: "consultation", label: "I'd like a career consultation with the founder." },
] as const;
export type ConsentKey = (typeof CONSENTS)[number]["key"];

export const NO_GUARANTEE =
  "Registering your preferences does not guarantee an internship, place, role, salary, funding or consultation. We use it to match you when something fits.";

export const MATCH_STATUSES = ["suggested", "contacted", "introduced", "accepted", "closed"] as const;

export type CareerPrefs = {
  industries: string[]; roles: string[]; career_path: string | null; work_arrangements: string[];
  locations: string[]; countries: string[]; relocation: string | null;
  open_international: boolean; open_apac: boolean; open_europe: boolean;
  comp_currency: string | null; comp_min: number | null; comp_max: number | null; comp_floor: number | null; comp_period: string | null;
  availability: string | null; available_from: string | null; current_status: string | null;
  skills: string[]; goal_short: string | null; goal_long: string | null;
  linkedin_url: string | null; cv_url: string | null; portfolio_url: string | null; notes: string | null;
  opportunity_interests: OpportunityKey[];
  consents: Record<ConsentKey, boolean>;
  acknowledged: boolean;
};

export const EMPTY_PREFS: CareerPrefs = {
  industries: [], roles: [], career_path: null, work_arrangements: [], locations: [], countries: [], relocation: null,
  open_international: false, open_apac: false, open_europe: false,
  comp_currency: "IDR", comp_min: null, comp_max: null, comp_floor: null, comp_period: "month",
  availability: null, available_from: null, current_status: null, skills: [], goal_short: null, goal_long: null,
  linkedin_url: null, cv_url: null, portfolio_url: null, notes: null, opportunity_interests: [],
  consents: { contact: false, share: false, gif: false, consultation: false }, acknowledged: false,
};

/** Comma- or newline-separated text to a clean, de-duplicated list (max `max` items, 80 chars each). */
export function toList(text: string, max = 10): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const t = raw.trim().slice(0, 80);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export const isHttpsUrl = (v: string | null | undefined) => !v || /^https:\/\/[^\s/$.?#][^\s]*$/i.test(v);
export const isLinkedInUrl = (v: string | null | undefined) => !!v && /^https:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^\s/?#]+\/?(\?[^\s]*)?$/i.test(v);
