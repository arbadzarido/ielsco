// GET /api/cron/discord-daily — 12:00 UTC (19:00 WIB) every day (vercel.json). Elco AI's own posts in #general-chat:
// the Daily Roast speaking prompt, one opportunity drop, and on Mondays the Elco Streak shout-out. Each kind is posted
// at most once per period (discord_posts). Auth: Authorization: Bearer $CRON_SECRET.
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { discordConfig, discordDb } from "@/lib/discord/api";
import { channelId, postDailyRoast, postOpportunityDrop, postWeeklyShoutout } from "@/lib/discord/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const CHANNEL = process.env.DISCORD_DAILY_CHANNEL || "general-chat";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (secret.length < 16 || given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!discordConfig().botToken) return NextResponse.json({ error: "discord_not_configured" }, { status: 503 });
  const db = discordDb();
  if (!db) return NextResponse.json({ error: "no_service_key" }, { status: 500 });

  const channel = await channelId(CHANNEL);
  if (!channel) return NextResponse.json({ error: `channel #${CHANNEL} not found` }, { status: 404 });

  const result: Record<string, string> = {};
  const run = async (key: string, job: () => Promise<string>) => {
    try {
      result[key] = await job();
    } catch (e) {
      result[key] = `error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
      console.error(`[discord-daily] ${key}`, result[key]);
    }
  };
  await run("roast", () => postDailyRoast(db, channel));
  await run("opportunity", () => postOpportunityDrop(db, channel));
  // Monday in Jakarta (the cron runs at 19:00 WIB).
  if (new Date(Date.now() + 7 * 3600_000).getUTCDay() === 1) await run("shoutout", () => postWeeklyShoutout(db, channel));
  return NextResponse.json({ ok: true, ...result });
}
