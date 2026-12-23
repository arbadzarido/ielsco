// Content workflow helpers shared by the server routes and the pages. Pure (imported by tests with the .ts extension).
//   Folder name:  [PROJECT]_[YYYY-MM-DD]_[PLATFORM]_[Content-Title]_[REQUEST-ID]
//   e.g.          IELSCIRCLE_2026-12-05_INSTAGRAM_Community-Introduction_REQ-0012
// The request ID makes every name unique, so a folder is found again instead of being created twice.

export const PROJECT_CODES: Record<string, string> = { circle: "IELSCIRCLE", gif: "GIF", elco: "ELCOAI", course: "IELSCOURSE" };
export const PLATFORMS = ["Instagram", "TikTok", "LinkedIn", "Threads", "YouTube", "X", "Website", "WhatsApp", "Email", "Other"] as const;
export const CONTENT_TYPES = ["Carousel", "Single post", "Reel / short video", "Story", "Poster", "Article", "Deck", "Certificate", "Other"] as const;
export const DISTRIBUTION_KINDS = [
  { value: "story", label: "Partner Instagram Story" }, { value: "feed", label: "Partner feed post" }, { value: "collab", label: "Collaboration post" },
  { value: "kol", label: "KOL post" }, { value: "ugc", label: "UGC creator post" }, { value: "other", label: "Other" },
] as const;
export const DISTRIBUTION_STATUSES = ["requested", "confirmed", "declined", "published", "cancelled"] as const;

// ── Where a post goes ─────────────────────────────────────────────────────────────────────────────────────────────
// @iels.co and @elco.ai are the main accounts; @gif.ielsco and @ielsco.inside mostly post collabs that invite those two.
// There is one TikTok and one Threads account for both brands.
export const ACCOUNTS: Record<string, string[]> = {
  Instagram: ["@iels.co", "@elco.ai", "@gif.ielsco", "@ielsco.inside"], TikTok: ["@iels_co"], LinkedIn: ["IELSco page", "Elco AI page"], Threads: ["@iels_co"], Other: [],
};
export const CHANNEL_STATUSES = ["planned", "scheduled", "posted", "skipped"] as const;
export interface ChannelRow { channel: string; account: string; collab?: string[] | null; status: (typeof CHANNEL_STATUSES)[number]; at?: string | null; url?: string | null }

/** Trimmed rows, one leading @ on collaborators, no duplicates and never the posting account itself. */
export function cleanPlan(rows: ChannelRow[]): ChannelRow[] {
  return rows.map((r) => {
    const collab = r.channel === "Instagram" ? [...new Set((r.collab ?? []).map((a) => a.trim().replace(/^@*/, "")).filter(Boolean).map((a) => `@${a}`))].filter((a) => a !== r.account) : [];
    return { channel: r.channel.trim(), account: r.account.trim(), collab, status: r.status, at: r.at || null, url: r.url?.trim() || null };
  });
}
export function planProblem(rows: ChannelRow[]): string | null {
  for (const r of rows) {
    if (!r.channel || !r.account) return "Give every channel an account.";
    if (r.url && !r.url.startsWith("https://")) return `${r.channel}: the live link must start with https://`;
    if (r.status === "posted" && !r.url) return `${r.channel}: add the live link before marking it posted.`;
    if (r.status === "scheduled" && !r.at) return `${r.channel}: add the scheduled time.`;
  }
  const keys = rows.map((r) => `${r.channel}|${r.account}`);
  return new Set(keys).size === keys.length ? null : "The same channel and account is listed twice.";
}

/** Upper-case letters and digits only, for the project part of a name. */
export function projectCode(portfolioKey: string | null | undefined, projectName: string | null | undefined): string {
  if (portfolioKey && PROJECT_CODES[portfolioKey]) return PROJECT_CODES[portfolioKey];
  const c = (projectName ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 16);
  return c || "GENERAL";
}
/** "Community Introduction!" → "Community-Introduction" (letters, digits and hyphens, at most 60 characters). */
export function titleSlug(title: string): string {
  return title.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || "Content";
}
export function contentFolderName(o: { project: string; date: string | null; platform: string | null; title: string; requestId: string }): string {
  return [o.project, o.date ?? "NODATE", (o.platform ?? "OTHER").toUpperCase().replace(/[^A-Z0-9]+/g, ""), titleSlug(o.title), o.requestId].join("_");
}
/** A file's archived name: the folder name, the round and the original name, so a file found anywhere leads back. */
export function deliverableName(requestId: string, round: number, original: string): string {
  return `${requestId}_R${round}_${original.replace(/[\\/]/g, "-")}`;
}

// ── Distribution planning ─────────────────────────────────────────────────────────────────────────────────────────
export interface PlanPillar { id: number; brand: string; code: string; name: string; frequency_per_week: number | null; platforms: string[] }
export interface PlannedItem { date: string; platform: string | null; pillar_id: number | null; status: string }
export interface Slot { date: string; pillarId: number; pillar: string; brand: string; platform: string }

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Weeks (Mon–Sun) that touch a month, as [start, end] ISO dates clipped to the month. */
export function monthWeeks(month: string): [string, string][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)), last = new Date(Date.UTC(y, m, 0));
  const out: [string, string][] = [];
  let d = new Date(first);
  while (d <= last) {
    const dow = (d.getUTCDay() + 6) % 7;
    const end = new Date(d); end.setUTCDate(d.getUTCDate() + (6 - dow));
    out.push([iso(d), iso(end > last ? last : end)]);
    d = new Date(end); d.setUTCDate(end.getUTCDate() + 1);
  }
  return out;
}

/** Suggested slots for a month from each pillar's weekly frequency, spread over the week and its platforms. */
export function suggestSlots(month: string, pillars: PlanPillar[]): Slot[] {
  const slots: Slot[] = [];
  for (const [start, end] of monthWeeks(month)) {
    const days: string[] = [];
    for (let d = new Date(`${start}T00:00:00Z`); iso(d) <= end; d.setUTCDate(d.getUTCDate() + 1)) days.push(iso(d));
    const partial = days.length / 7;
    for (const p of pillars) {
      const n = Math.round((p.frequency_per_week ?? 0) * partial);
      for (let i = 0; i < n; i++) {
        const date = days[Math.min(days.length - 1, Math.floor(((i + 0.5) * days.length) / n))];
        slots.push({ date, pillarId: p.id, pillar: `${p.code} · ${p.name}`, brand: p.brand, platform: p.platforms[i % Math.max(1, p.platforms.length)] ?? "Instagram" });
      }
    }
  }
  return slots.sort((a, b) => a.date.localeCompare(b.date));
}

export interface Gap { week: string; pillar: string; brand: string; planned: number; expected: number }
export interface Conflict { date: string; platform: string; count: number }
/** Pillars below their weekly frequency, and days with more than `maxPerDay` items on one platform. */
export function checkPlan(month: string, pillars: PlanPillar[], items: PlannedItem[], maxPerDay = 2): { gaps: Gap[]; conflicts: Conflict[]; unplanned: number } {
  const live = items.filter((i) => i.status !== "Cancelled" && i.date.startsWith(month));
  const gaps: Gap[] = [];
  for (const [start, end] of monthWeeks(month)) {
    const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1;
    for (const p of pillars) {
      const expected = Math.round((p.frequency_per_week ?? 0) * (days / 7));
      if (!expected) continue;
      const planned = live.filter((i) => i.pillar_id === p.id && i.date >= start && i.date <= end).length;
      if (planned < expected) gaps.push({ week: `${start} – ${end}`, pillar: `${p.code} · ${p.name}`, brand: p.brand, planned, expected });
    }
  }
  const byDay = new Map<string, number>();
  for (const i of live) { const k = `${i.date}|${i.platform ?? "—"}`; byDay.set(k, (byDay.get(k) ?? 0) + 1); }
  const conflicts = [...byDay.entries()].filter(([, n]) => n > maxPerDay).map(([k, n]) => { const [date, platform] = k.split("|"); return { date, platform, count: n }; });
  return { gaps, conflicts, unplanned: live.filter((i) => i.pillar_id === null).length };
}
