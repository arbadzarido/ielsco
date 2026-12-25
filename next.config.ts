import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from "next";

// Crawlers that get <title>, description and canonical in the initial <head>. Next streams metadata of dynamic pages into the
// body and lets React move it, which readers without JavaScript (AI search crawlers) never see. Setting this replaces Next's
// default list, so its entries are repeated first.
const HTML_LIMITED_BOTS = /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Googlebot|GoogleOther|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|PerplexityBot|Perplexity-User|DuckAssistBot|meta-externalagent|Amazonbot|CCBot|MistralAI-User/i;

const nextConfig: NextConfig = {
  htmlLimitedBots: HTML_LIMITED_BOTS,
  // 1. LOGIC LAMA: Env Variables
  // Production project (public anon key). IELSCO_LOCAL_SUPABASE_* points a local run at a disposable database instead;
  // those names exist only on developer machines, so production builds are unaffected.
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.IELSCO_LOCAL_SUPABASE_URL || "https://hkubzamchahvdpvojepc.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.IELSCO_LOCAL_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhrdWJ6YW1jaGFodmRwdm9qZXBjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI5NjU4MTgsImV4cCI6MjA4ODMyNTgxOH0.fYIyGlDuGk4vCE4eus1W0u2LhaMg_aKG0ZUbK7F3AsA",
  },

  // 2. LOGIC LAMA: Remote Patterns
  images: {
    // Cost: optimised images are re-generated when the cache entry expires (default 4h on Next 16). Static site images
    // never change under the same URL, so keep them 30 days: fewer transformations and cache writes.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: '*.googleusercontent.com' },
      // Approved Member Stories media (public bucket "member-stories").
      { protocol: 'https', hostname: 'hkubzamchahvdpvojepc.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },

  // Short, guessable paths for pages whose routes are nested. Permanent (308) so links and search engines settle on the
  // real URL. Main site only: on circle./school. the proxy rewrites paths into those sections.
  async redirects() {
    const main = [{ type: "host" as const, value: "^(?:www\\.)?ielsco\\.com$|^localhost$" }];
    return [
      // Elco's first address. Every path goes to the same path on its own site.
      { source: "/:path*", destination: "https://www.elcoai.com/:path*", permanent: true, has: [{ type: "host" as const, value: "^ai\\.ielsco\\.com$" }] },
      { source: "/schools", destination: "/school", permanent: true, has: main },
      { source: "/programs", destination: "/products", permanent: true, has: main },
      // GIF Summer 2027 lives at gif.ielsco.com (docs/gif-platform/EVENTS-GIF-REDIRECT.md). Only the overview page moves;
      // the GIF 2026 pages under /events/gif/* (batch2, itinerary, mentoring, project, talk, …) stay.
      { source: "/events/gif", destination: "https://gif.ielsco.com", permanent: true, has: main },
      // Tutoring focus pages, retired 25 Dec 2026 with the Rp90,000 single session.
      { source: "/dashboard/programs/courses/:track", destination: "/dashboard/courses", permanent: false, has: main },
      { source: "/courses", destination: "/products/courses", permanent: true, has: main },
      { source: "/resources", destination: "/products/resources", permanent: true, has: main },
      // Old URLs Google still reports as 404 (Search Console, Dec 2026).
      { source: "/register/speaking-club", destination: "https://circle.ielsco.com/", permanent: true, has: main },
      { source: "/products/schools", destination: "https://school.ielsco.com/", permanent: true, has: main },
      { source: "/partners/media-community", destination: "/partners", permanent: true, has: main },
      // IELS Lounge is retired; IELS Circle is the community now (the page still gets search impressions).
      { source: "/iels-lounge", destination: "https://circle.ielsco.com/", permanent: true, has: main },
      // Short legal paths the school sign-in page used to link to (404 in Search Console).
      { source: "/terms", destination: "/terms-of-service", permanent: true, has: main },
      { source: "/privacy", destination: "/privacy-policy", permanent: true, has: main },
      // 2026 cohort divisions that the 2027 structure renamed or retired.
      { source: "/careers/business", destination: "/careers/partnerships", permanent: true, has: main },
      { source: "/careers/talent", destination: "/careers/people", permanent: true, has: main },
      { source: "/careers/finance", destination: "/careers", permanent: true, has: main },
    ];
  },

  // Company OS internal presentations are read from disk by /os/api/files/[key] (staff only); ship them with that route.
  outputFileTracingIncludes: { "/os/api/files/[key]": ["./src/content/os/files/**"] },

  // 3. OPTIMASI RAM (Penting buat RAM 8GB lo)
  // swcMinify Dihapus karena sudah default di Next.js 15/16
  experimental: {
    optimizePackageImports: ['@prisma/client', 'lucide-react'],
  },

  // 4. Webpack Fallback
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
      };
    }
    return config;
  },
};

export default withSentryConfig(nextConfig, {
  org: "iels",
  project: "javascript-nextjs",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  automaticVercelMonitors: true,
  disableLogger: true,
});