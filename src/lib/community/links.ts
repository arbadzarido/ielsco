// Links a community post can carry: internal IELSco pages only (opportunities, programmes, events, stories), so a post
// points at the canonical record instead of copying it. The database re-checks the path (community_link_ok).
const LINKS: [RegExp, string][] = [
  [/^\/(dashboard\/discover\/)?opportunities/, "Opportunity"], [/^\/step-up/, "Step Up"], [/^\/gif/, "Global Impact Fellowship"],
  [/^\/ielscourse/, "IELScourse"], [/^\/(dashboard\/)?events/, "Event"], [/^\/dashboard\/circle/, "IELS Circle"], [/^\/stories/, "Story"], [/^\/programs/, "Programme"],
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

/** Mirrors community_link_ok in 20270116000000_community_feed.sql. */
export const ALLOWED_LINK = /^\/(opportunities|dashboard\/discover\/opportunities|events|step-up|gif|ielscourse|programs|dashboard\/events|dashboard\/circle|stories)(\/[A-Za-z0-9_-]+)*\/?$/;
