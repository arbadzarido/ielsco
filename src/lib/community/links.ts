// Links a community post can carry: internal IELSco pages only (opportunities, programmes, events, stories), so a post
// points at the canonical record instead of copying it. The database re-checks the path (community_link_ok).
const LINKS: [RegExp, string][] = [
  [/^\/dashboard\/opportunities/, "My opportunities"], [/^\/(dashboard\/discover\/)?opportunities/, "Opportunity"], [/^\/(dashboard\/)?step-up/, "Step Up"], [/^\/(dashboard\/)?gif/, "Global Impact Fellowship"],
  [/^\/(ielscourse|dashboard\/courses)/, "Elcourse"], [/^\/dashboard\/programs/, "Programme"], [/^\/(dashboard\/)?events/, "Event"], [/^\/dashboard\/circle/, "IELS Circle"], [/^\/stories/, "Story"], [/^\/programs/, "Programme"],
];
export const linkLabel = (path: string) => LINKS.find(([re]) => re.test(path))?.[1] ?? "IELSco page";
/** Accepts a full ielsco.com URL or a path; returns the path or null. */
export function toIelscoPath(input: string): string | null {
  let v = input.trim();
  if (!v) return null;
  if (/^([a-z0-9-]+\.)*ielsco\.com(\/|$)/i.test(v)) v = `https://${v}`; // "ielsco.com/opportunities/x" as typed

  try {
    const u = new URL(v, "https://www.ielsco.com");
    if (!/(^|\.)ielsco\.com$/.test(u.hostname)) return null;
    const path = u.pathname.replace(/\/$/, "");
    return path && ALLOWED_LINK.test(path) ? path : null;
  } catch { return null; }
}

/** Mirrors community_link_ok in 20270118000000_community_ecosystem.sql. */
export const ALLOWED_LINK = /^\/(opportunities|dashboard\/discover\/opportunities|dashboard\/opportunities|events|step-up|dashboard\/step-up|gif|dashboard\/gif|ielscourse|dashboard\/courses|programs|dashboard\/programs|dashboard\/events|dashboard\/circle|stories)(\/[A-Za-z0-9_-]+)*\/?$/;

/** The opportunity slug a link points at, if any (for the live preview card). */
export const opportunitySlug = (path: string | null | undefined) => path?.match(/^\/opportunities\/([a-z0-9-]{3,80})\/?$/)?.[1] ?? null;
