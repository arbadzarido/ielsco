// GET /api/discord/link — the signed-in member's Discord link (for Settings).
// DELETE /api/discord/link — unlinks it and removes the roles the bot gave.
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { discordConfig, discordDb } from "@/lib/discord/api";
import { clearManagedRoles } from "@/lib/discord/roles";
import { isSameSiteRequest } from "@/lib/integrations/elco";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function context() {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  return { user: auth.user, db: discordDb() };
}

export async function GET() {
  const { user, db } = await context();
  if (!user) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const cfg = discordConfig();
  const available = Boolean(db && cfg.appId && cfg.clientSecret);
  if (!db) return NextResponse.json({ available, link: null });
  const { data, error } = await db.from("discord_links").select("discord_username, linked_at, last_synced_at, last_sync_status").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ available: false, link: null });
  return NextResponse.json({ available, link: data });
}

export async function DELETE(request: Request) {
  if (!isSameSiteRequest(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { user, db } = await context();
  if (!user) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const { data: link } = await db.from("discord_links").select("discord_user_id").eq("user_id", user.id).maybeSingle();
  if (!link) return NextResponse.json({ ok: true });
  await clearManagedRoles(db, user.id, link.discord_user_id).catch((e) => console.error("[discord] unlink roles", e));
  await db.from("discord_links").delete().eq("user_id", user.id);
  await db.from("discord_sync_log").insert({ user_id: user.id, discord_user_id: link.discord_user_id, action: "unlinked" });
  return NextResponse.json({ ok: true });
}
