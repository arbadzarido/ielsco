// GET /api/discord/oauth/start — begins linking the signed-in IELSco member's Discord account (from /link or Settings).
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { discordConfig } from "@/lib/discord/api";
import { STATE_COOKIE, redirectUri, settingsUrl } from "@/lib/discord/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { appId, clientSecret } = discordConfig();
  if (!appId || !clientSecret) return NextResponse.redirect(settingsUrl(request, "unavailable"));
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    const signIn = new URL("/sign-in", request.url);
    signIn.searchParams.set("next", "/api/discord/oauth/start");
    return NextResponse.redirect(signIn);
  }
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify");
  url.searchParams.set("redirect_uri", redirectUri(request));
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "none");
  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/discord/oauth", maxAge: 600 });
  return res;
}
