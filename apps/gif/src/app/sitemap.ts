import type { MetadataRoute } from "next";
import { LEGAL_SLUGS } from "@/lib/legal-docs";

const SITE = (process.env.GIF_SITE_URL || "https://gif.ielsco.com").replace(/\/+$/, "");
// Self-Funded campaign (24 Nov 2026): Fully Funded, Mentoring, Selection and the pathway comparison are left out (noindex).
// So are /apply (redirects to the IELSco dashboard), the application status lookup and the photo credits: no search intent.
const PAGES = ["", "/about", "/program", "/competition", "/self-funded", "/sponsorship", "/partners", "/previous-gif", "/faq"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES, ...LEGAL_SLUGS.map((d) => `/${d}`)].map((p) => ({ url: `${SITE}${p}`, changeFrequency: "weekly", priority: p === "" ? 1 : 0.6 }));
}
