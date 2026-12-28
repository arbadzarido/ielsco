import type { MetadataRoute } from "next";
import { LEGAL_SLUGS } from "@/lib/legal-docs";

const SITE = (process.env.GIF_SITE_URL || "https://gif.ielsco.com").replace(/\/+$/, "");
// All three pathways are public again (28 Dec 2026). Left out: /apply (redirects to the IELSco dashboard), the application status lookup and the photo credits: no search intent.
const PAGES = ["", "/about", "/program", "/competition", "/self-funded", "/opportunities", "/fully-funded", "/mentoring", "/selection-process", "/sponsorship", "/partners", "/previous-gif", "/faq"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES, ...LEGAL_SLUGS.map((d) => `/${d}`)].map((p) => ({ url: `${SITE}${p}`, changeFrequency: "weekly", priority: p === "" ? 1 : 0.6 }));
}
