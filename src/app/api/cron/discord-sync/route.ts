// GET /api/cron/discord-sync — nightly (vercel.json). Registers Elco AI's slash commands, makes sure the mirrored
// community roles exist on the IELS Circle server, then re-syncs every linked member so revoked roles come off too.
// Auth: Authorization: Bearer $CRON_SECRET (Vercel Cron sends it).
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { discordConfig, discordDb } from "@/lib/discord/api";
import { registerCommands } from "@/lib/discord/commands";
import { ensureManagedRoles, syncMember } from "@/lib/discord/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (secret.length < 16 || given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const cfg = discordConfig();
  if (!cfg.botToken || !cfg.appId) return NextResponse.json({ error: "discord_not_configured" }, { status: 503 });
  const db = discordDb();
  if (!db) return NextResponse.json({ error: "no_service_key" }, { status: 500 });

  const started = Date.now();
  const commands = await registerCommands();
  const roleIds = await ensureManagedRoles(db);
  const { data: links, error } = await db.from("discord_links").select("user_id, discord_user_id").order("last_synced_at", { ascending: true, nullsFirst: true }).limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const tally = { synced: 0, not_in_server: 0, error: 0, added: 0, removed: 0, skipped: 0 };
  for (const l of links ?? []) {
    if (Date.now() - started > 240_000) { tally.skipped++; continue; }
    const r = await syncMember(db, l.user_id, l.discord_user_id, roleIds);
    tally[r.status]++;
    tally.added += r.added.length;
    tally.removed += r.removed.length;
  }
  return NextResponse.json({ ok: true, commands, roles: Object.keys(roleIds).length, ...tally });
}
