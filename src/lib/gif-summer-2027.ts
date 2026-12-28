// GIF Summer 2027 facts for the main IELSco website (header, footer, home, Events, Products, the recruitment popup and the
// dashboard banner/card). A plain module on purpose (no imports): server components and `node --test` read it.
// The programme itself lives at gif.ielsco.com (apps/gif); these values mirror its settings (apps/gif/src/lib/settings.ts)
// and must be updated together with them.

export const GIF_SITE_URL = "https://gif.ielsco.com";
// The IELSco Dashboard is the single place for GIF participants (21 Nov 2026): registration, applications, submissions and
// payments start at /dashboard/gif (signed in with the IELSco account), which opens the GIF forms through single sign-on
// and keeps status and payments in sync. gif.ielsco.com is for programme information and recruitment.
export const GIF_DASHBOARD_PATH = "/dashboard/gif";
export const GIF_DASHBOARD_URL = `https://www.ielsco.com${GIF_DASHBOARD_PATH}`;
export const GIF_APPLY_URL = GIF_DASHBOARD_PATH;
// Older imports. No GIF registration uses Google Forms any more.
export const GIF_REGISTER_URL = GIF_APPLY_URL;
// The old Early Bird (guidebook pricing) ended at 23:59 WIB on 20 November 2026; nothing shows it after that.
export const EARLY_BIRD_END = "2026-11-20T23:59:00+07:00";

export const GIF_PROGRAMME = {
  name: "Global Impact Fellowship",
  edition: "Summer 2027",
  dates: "27 July – 1 August 2027",
  shortDates: "27 Jul – 1 Aug 2027",
  route: ["Singapore", "Malaysia", "Thailand"] as const,
  startsAt: "2027-07-27T00:00:00+07:00",
  endsAt: "2027-08-01T23:59:59+07:00",
  // Facts only (apps/gif content): six days, three countries in that order, a project idea developed with peers and mentors.
  description: "A six-day international youth programme from Singapore through Malaysia to Thailand. Develop a social-impact project through a three-stage competition; ten finalists pitch and exhibit at the Grand Finale in Thailand, with a USD 5,000 total prize pool.",
  logo: "/images/logos/events/gif.png", // official GIF logo (238×87, same file as gif.ielsco.com brand/gif-logo.png)
} as const;

// The three ways to join. Partial Funded is a result of the Fully Funded selection, not a pathway of its own. Dates follow the
// 2027 master timeline in Company OS (TL-163, TL-164): Self-Funded is open until 5 Jun 2027, Fully Funded runs 18 Jan – 28 Feb
// 2027. All three are public again since 28 Dec 2026; Self-Funded comes first because it is the one open now.
// unconfirmed: set it to keep a pathway from ever showing "Open now" (goes with pathways_open in apps/gif settings).
export type GifPathway = { key: "fully_funded" | "self_funded" | "mentoring"; name: string; line: string; opensAt: string; closesAt: string; unconfirmed?: boolean; promoted: boolean };
export const GIF_PATHWAYS: GifPathway[] = [
  { key: "self_funded", name: "Self-Funded", line: "Your seat is confirmed on your first payment. No essay or interview.", opensAt: "2026-11-20T00:00:00+07:00", closesAt: "2027-06-05T23:59:59+07:00", promoted: true },
  { key: "fully_funded", name: "Fully Funded", line: "A three-phase selection for 10 Fully Funded and 10 Partial Funded places.", opensAt: "2027-01-18T00:00:00+07:00", closesAt: "2027-02-28T23:59:59+07:00", promoted: true },
  { key: "mentoring", name: "Project Mentoring", line: "15 online sessions (5 with speakers, 10 in small groups), then the final phase of the funding selection.", opensAt: "2027-01-18T00:00:00+07:00", closesAt: "2027-03-13T23:59:59+07:00", promoted: true },
];
export const GIF_PUBLIC_PATHWAYS = GIF_PATHWAYS.filter((p) => p.promoted);
export const GIF_FULLY_FUNDED_PROMOTED = GIF_PATHWAYS.some((p) => p.key === "fully_funded" && p.promoted);

export const pathwayOpen = (p: GifPathway, now = Date.now()) => !p.unconfirmed && now >= Date.parse(p.opensAt) && now <= Date.parse(p.closesAt);
export const pathwayStatus = (p: GifPathway, now = Date.now()) => {
  if (pathwayOpen(p, now)) return "Open now";
  if (now >= Date.parse(p.opensAt)) return now > Date.parse(p.closesAt) ? "Closed" : "Opening soon";
  const d = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(new Date(p.opensAt));
  return `Opens ${d}`;
};
export const gifApplyHref = (p?: GifPathway["key"]) => (p ? `${GIF_DASHBOARD_PATH}?pathway=${p}` : GIF_DASHBOARD_PATH);
// "Apply now" goes straight to the pathway when exactly one is open.
export const applyKey = (list: GifPathway[], now = Date.now()) => { const open = list.filter((p) => pathwayOpen(p, now)); return open.length === 1 ? open[0].key : undefined; };
