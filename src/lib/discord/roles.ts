// IELSco → Discord role sync for the IELS Circle server (OD-0032, design in docs/community/COMMUNITY-ECOSYSTEM-AND-DISCORD.md §8).
//
// Rules:
// - Only the roles in SYNCED_ROLES are ever added or removed by the bot. Every other Discord role (staff, levels,
//   interests from onboarding, bots) is left alone.
// - Authority roles (Founder, Community Leader, Circle Moderator) are never synced automatically; people set those.
// - Paid membership never maps to a Discord role (OD-0030).
// - Idempotent: compute the desired set, apply only the difference, log every change.
import type { SupabaseClient } from "@supabase/supabase-js";
import { discord, discordConfig, DiscordError } from "./api";

/** community_roles.code → Discord role name. */
export const SYNCED_ROLES: Record<string, string> = {
  verified_member: "Verified Member",
  mentor: "Mentor",
  programme_ambassador: "Programme Ambassador",
  opportunity_contributor: "Opportunity Contributor",
  alumni: "Alumni",
};
/** Given to every member who linked their IELSco account. */
export const LINKED_ROLE = "IELSco Member";
const COLORS: Record<string, number> = {
  [LINKED_ROLE]: 0x577e90, "Verified Member": 0x2f4157, Mentor: 0xe56668, "Programme Ambassador": 0xf2a541,
  "Opportunity Contributor": 0x3ba776, Alumni: 0x8e6bd8,
};
export const MANAGED_ROLE_NAMES = [LINKED_ROLE, ...Object.values(SYNCED_ROLES)];

type GuildRole = { id: string; name: string; managed: boolean };

/** Returns name → id for every managed role, creating the missing ones (no permissions, not hoisted). */
export async function ensureManagedRoles(db?: SupabaseClient | null): Promise<Record<string, string>> {
  const { guildId } = discordConfig();
  const roles = await discord<GuildRole[]>(`/guilds/${guildId}/roles`);
  const byName: Record<string, string> = {};
  for (const r of roles) if (!r.managed && MANAGED_ROLE_NAMES.includes(r.name)) byName[r.name] = r.id;
  for (const name of MANAGED_ROLE_NAMES) {
    if (byName[name]) continue;
    const created = await discord<GuildRole>(`/guilds/${guildId}/roles`, {
      method: "POST",
      body: { name, permissions: "0", color: COLORS[name] ?? 0, hoist: false, mentionable: false },
      reason: "Elco AI: role mirrored from IELSco community roles",
    });
    byName[name] = created.id;
    await db?.from("discord_sync_log").insert({ discord_user_id: "-", action: "role_created", role_name: name, reason: "missing on server" });
  }
  return byName;
}

export type SyncResult = { status: "synced" | "not_in_server" | "error"; added: string[]; removed: string[]; message?: string };

/** Brings one linked member's managed Discord roles in line with their active IELSco community roles. */
export async function syncMember(db: SupabaseClient, userId: string, discordUserId: string, roleIds?: Record<string, string>): Promise<SyncResult> {
  const { guildId } = discordConfig();
  const ids = roleIds ?? (await ensureManagedRoles(db));
  const result: SyncResult = { status: "synced", added: [], removed: [] };
  try {
    let member: { roles: string[] };
    try {
      member = await discord<{ roles: string[] }>(`/guilds/${guildId}/members/${discordUserId}`);
    } catch (e) {
      if (e instanceof DiscordError && e.status === 404) {
        await db.from("discord_links").update({ last_synced_at: new Date().toISOString(), last_sync_status: "not_in_server" }).eq("user_id", userId);
        return { status: "not_in_server", added: [], removed: [] };
      }
      throw e;
    }
    const { data: grants, error } = await db.from("member_community_roles").select("role_code").eq("user_id", userId).is("revoked_at", null);
    if (error) throw new Error(error.message);
    const desired = new Set<string>([LINKED_ROLE]);
    for (const g of grants ?? []) if (SYNCED_ROLES[g.role_code]) desired.add(SYNCED_ROLES[g.role_code]);

    const current = new Set(member.roles);
    for (const name of MANAGED_ROLE_NAMES) {
      const id = ids[name];
      if (!id) continue;
      const want = desired.has(name);
      const has = current.has(id);
      if (want === has) continue;
      await discord(`/guilds/${guildId}/members/${discordUserId}/roles/${id}`, {
        method: want ? "PUT" : "DELETE",
        reason: want ? "Elco AI: role granted on IELSco" : "Elco AI: role no longer held on IELSco",
      });
      (want ? result.added : result.removed).push(name);
      await db.from("discord_sync_log").insert({ user_id: userId, discord_user_id: discordUserId, action: want ? "add" : "remove", role_name: name, reason: "sync" });
    }
    await db.from("discord_links").update({ last_synced_at: new Date().toISOString(), last_sync_status: "ok" }).eq("user_id", userId);
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.from("discord_sync_log").insert({ user_id: userId, discord_user_id: discordUserId, action: "error", reason: message.slice(0, 300) });
    await db.from("discord_links").update({ last_synced_at: new Date().toISOString(), last_sync_status: `error: ${message}`.slice(0, 200) }).eq("user_id", userId);
    return { status: "error", added: result.added, removed: result.removed, message };
  }
}

/** Removes every managed role from a member (used when they unlink). */
export async function clearManagedRoles(db: SupabaseClient, userId: string | null, discordUserId: string): Promise<void> {
  const { guildId } = discordConfig();
  const ids = await ensureManagedRoles(db);
  let member: { roles: string[] };
  try {
    member = await discord<{ roles: string[] }>(`/guilds/${guildId}/members/${discordUserId}`);
  } catch {
    return;
  }
  for (const name of MANAGED_ROLE_NAMES) {
    const id = ids[name];
    if (!id || !member.roles.includes(id)) continue;
    await discord(`/guilds/${guildId}/members/${discordUserId}/roles/${id}`, { method: "DELETE", reason: "Elco AI: IELSco account unlinked" });
    await db.from("discord_sync_log").insert({ user_id: userId, discord_user_id: discordUserId, action: "remove", role_name: name, reason: "unlinked" });
  }
}
