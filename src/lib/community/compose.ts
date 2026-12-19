// Deep links into the Community composer. The feed reads these params, picks the Circle and channel, and pre-fills the
// text and the IELSco link; the member still reviews and posts it themselves (nothing is posted for them).
export const OPPORTUNITY_CHANNEL: Record<string, string> = {
  internship: "internships-jobs", volunteering: "internships-jobs",
  competition: "competitions-events", conference: "competitions-events",
  scholarship: "scholarships-fellowships", fellowship: "scholarships-fellowships", exchange: "scholarships-fellowships", program: "scholarships-fellowships",
};

export function composeHref(o: { circle: string; channel?: string | null; link?: string | null; text?: string | null }) {
  const q = new URLSearchParams({ compose: "1", circle: o.circle });
  if (o.channel) q.set("channel", o.channel);
  if (o.link) q.set("link", o.link);
  if (o.text) q.set("text", o.text.slice(0, 400));
  return `/dashboard/community?${q.toString()}#compose`;
}

export const discussOpportunityHref = (slug: string, category: string, text?: string) =>
  composeHref({ circle: "opportunities", channel: OPPORTUNITY_CHANNEL[category] ?? "general", link: `/opportunities/${slug}`, text });
