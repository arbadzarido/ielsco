// What crawlers without JavaScript need from the public site (25 Dec 2026 SEO audit). A loading.tsx on a public route sends
// the page's text in hidden streamed blocks, answers missing pages with 200 and turns redirects into client-side ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

const APP = "src/app";
const files = readdirSync(APP, { recursive: true }).map((f) => String(f).split(sep).join("/"));
const PRIVATE = /^(dashboard|os|school\/dashboard)\//;

test("only signed-in areas have a loading boundary", () => {
  assert.deepEqual(files.filter((f) => f.endsWith("loading.tsx") && !PRIVATE.test(f)), []);
});

test("the stories index is server-rendered (no useSearchParams bail-out)", () => {
  assert.doesNotMatch(readFileSync("src/components/stories/IelscoStoriesIndex.tsx", "utf8"), /=\s*useSearchParams\(/);
});

test("AI search crawlers and Googlebot get metadata in the initial head", () => {
  const re = new RegExp(readFileSync("next.config.ts", "utf8").match(/HTML_LIMITED_BOTS = \/(.+)\/i;/)[1], "i");
  for (const ua of ["Googlebot/2.1", "bingbot/2.0", "GPTBot/1.2", "OAI-SearchBot/1.0", "ChatGPT-User/1.0", "ClaudeBot/1.0", "PerplexityBot/1.0", "Applebot/0.1", "LinkedInBot/1.0", "WhatsApp/2.0"]) assert.match(ua, re);
  assert.doesNotMatch("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", re);
});

test("the sitemap follows Careers visibility", () => {
  assert.match(readFileSync(join(APP, "sitemap.ts"), "utf8"), /CAREERS_PUBLIC \?/);
});

test("GIF pages are their own canonical and the sitemap lists no redirecting page", () => {
  assert.match(readFileSync("apps/gif/src/app/layout.tsx", "utf8"), /canonical: "\.\/"/);
  assert.doesNotMatch(readFileSync("apps/gif/src/app/sitemap.ts", "utf8"), /"\/apply"/);
});

test("ai.ielsco.com, and only that host, redirects to Elco", () => {
  const line = readFileSync("next.config.ts", "utf8").split(/\r?\n/).find((l) => l.includes("https://www.elcoai.com/:path*"));
  assert.match(line, /permanent: true/);
  const host = new RegExp(JSON.parse(`"${line.match(/value: "([^"]+)"/)[1]}"`));
  assert.match("ai.ielsco.com", host);
  for (const h of ["ielsco.com", "www.ielsco.com", "circle.ielsco.com", "os.ielsco.com", "xai.ielsco.com"]) assert.doesNotMatch(h, host);
});
