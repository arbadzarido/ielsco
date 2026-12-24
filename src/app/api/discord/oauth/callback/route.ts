// GET /api/discord/oauth/callback — Discord sends the member back here. Stores the link and syncs their roles at once.
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { API, discordConfig, discordDb } from "@/lib/discord/api";
import { STATE_COOKIE, redirectUri, settingsUrl } from "@/lib/discord/oauth";
import { syncMember } from "@/lib/discord/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function done(request: Request, status: string) {
  const res = NextResponse.redirect(settingsUrl(request, status));
  res.cookies.set(STATE_COOKIE, "", { path: "/api/discord/oauth", maxAge: 0 });
  return res;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("error")) return done(request, "cancelled");
  const code = params.get("code") ?? "";
  const state = params.get("state") ?? "";
  const saved = (await cookies()).get(STATE_COOKIE)?.value ?? "";
  if (!code || !state || state.length !== saved.length || !timingSafeEqual(Buffer.from(state), Buffer.from(saved))) return done(request, "expired");

  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return done(request, "signed_out");
  const db = discordDb();
  const { appId, clientSecret } = discordConfig();
  if (!db || !appId || !clientSecret) return done(request, "unavailable");

  const tokenRes = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: appId, client_secret: clientSecret, grant_type: "authorization_code", code, redirect_uri: redirectUri(request) }),
    cache: "no-store",
  });
  if (!tokenRes.ok) return done(request, "failed");
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  const meRes = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${access_token}` }, cache: "no-store" });
  if (!meRes.ok) return done(request, "failed");
  const me = (await meRes.json()) as { id: string; username: string };

  const { data: other } = await db.from("discord_links").select("user_id").eq("discord_user_id", me.id).maybeSingle();
  if (other && other.user_id !== auth.user.id) return done(request, "taken");

  const { error } = await db.from("discord_links").upsert(
    { user_id: auth.user.id, discord_user_id: me.id, discord_username: me.username.slice(0, 64), linked_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) return done(request, "failed");
  await db.from("discord_sync_log").insert({ user_id: auth.user.id, discord_user_id: me.id, action: "linked" });
  const r = await syncMember(db, auth.user.id, me.id).catch(() => null);
  return done(request, r?.status === "not_in_server" ? "linked_not_in_server" : "linked");
}
