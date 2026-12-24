// Server-only helpers for the Elco AI Discord bot (IELS Circle server). Never import from a client component: this
// module reads DISCORD_BOT_TOKEN.
//
// Environment (Vercel → ielsco → Settings → Environment Variables):
//   DISCORD_APPLICATION_ID   public, from the Developer Portal (General Information)
//   DISCORD_PUBLIC_KEY       public, from the Developer Portal (General Information), verifies interaction requests
//   DISCORD_BOT_TOKEN        SECRET, Bot → Reset Token. Only ever stored as a Vercel secret.
//   DISCORD_CLIENT_SECRET    SECRET, OAuth2 → Client Secret. Used only for account linking.
//   DISCORD_GUILD_ID         optional, defaults to the IELS Circle server
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const API = "https://discord.com/api/v10";
export const CIRCLE_GUILD_ID = "1367074800387752006";

export function discordConfig() {
  return {
    appId: process.env.DISCORD_APPLICATION_ID ?? "",
    publicKey: process.env.DISCORD_PUBLIC_KEY ?? "",
    botToken: process.env.DISCORD_BOT_TOKEN ?? "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET ?? "",
    guildId: process.env.DISCORD_GUILD_ID || CIRCLE_GUILD_ID,
  };
}

export class DiscordError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Bot-authenticated Discord REST call. Retries once on a 429 using Discord's retry_after. */
export async function discord<T = unknown>(path: string, init: { method?: string; body?: unknown; reason?: string } = {}): Promise<T> {
  const { botToken } = discordConfig();
  if (!botToken) throw new DiscordError(503, "DISCORD_BOT_TOKEN is not set");
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
        "User-Agent": "DiscordBot (https://www.ielsco.com, 1.0)",
        ...(init.reason ? { "X-Audit-Log-Reason": encodeURIComponent(init.reason).slice(0, 500) } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    if (res.status === 429 && attempt === 0) {
      const data = (await res.json().catch(() => ({}))) as { retry_after?: number };
      await new Promise((r) => setTimeout(r, Math.min(10, Number(data.retry_after) || 1) * 1000));
      continue;
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    if (!res.ok) throw new DiscordError(res.status, `${init.method ?? "GET"} ${path.replace(/\/\d{5,}/g, "/:id")} → ${res.status} ${text.slice(0, 200)}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }
  throw new DiscordError(429, "rate limited");
}

/** Service-role Supabase client (discord_links and discord_sync_log have no grants), or null when not configured. */
export function discordDb(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
