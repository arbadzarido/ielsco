"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Award, BadgeCheck, Briefcase, CalendarDays, Flame, GraduationCap, Heart, MessageSquare, Mic, Rocket, Shield, Sparkles, Star, Target, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { focusRing } from "@/components/dashboard/ui";
import { communityApi } from "@/lib/connect/api";
import type { CommunityIdentity, IdentityBadge, IdentityPrefs } from "@/lib/connect/types";
import { setSoundEnabled } from "@/lib/feedback/preferences";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  sparkles: Sparkles, mic: Mic, users: Users, target: Target, "graduation-cap": GraduationCap, calendar: CalendarDays, rocket: Rocket,
  flame: Flame, star: Star, "message-square": MessageSquare, heart: Heart, briefcase: Briefcase,
};
export const badgeIcon = (name: string): LucideIcon => ICONS[name] ?? Award;
const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(iso));

/** Small labels after a name: community roles (blue) and the IELSco membership name (gold), when the member shows them. */
export function IdentityChips({ roles, tier, max = 2 }: { roles?: string[]; tier?: string | null; max?: number }) {
  if (!roles?.length && !tier) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap items-center gap-1 align-middle">
      {(roles ?? []).slice(0, max).map((r) => (
        <span key={r} className="inline-flex items-center gap-0.5 rounded-md bg-[#E8F0F6] px-1.5 py-0.5 text-[11px] font-semibold text-[#2F5D7C]"><Shield size={10} aria-hidden="true" />{r}</span>
      ))}
      {tier && <span className="rounded-md bg-[#FBF3E2] px-1.5 py-0.5 text-[11px] font-semibold text-[#8A5A00]" title="IELSco membership">{tier}</span>}
    </span>
  );
}

export function BadgeTile({ b, small }: { b: IdentityBadge; small?: boolean }) {
  const Icon = ICONS[b.icon] ?? Award;
  return (
    <li className={cn("flex items-start gap-3 rounded-xl border border-[#E3E7ED] bg-white p-3", b.featured && "border-[#C9A24B]/60 bg-[#FFFBF2]")} title={b.description}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F1F4F7] text-[#2F4157]"><Icon size={18} aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{b.title}</span>
        {!small && <span className="block text-xs text-[#2F4157]/65">{b.description}</span>}
        <span className="block text-xs text-[#2F4157]/50">Earned {when(b.earned_at)}</span>
      </span>
    </li>
  );
}

/** Identity block on a member's profile: roles, membership and badges, limited to what they chose to show. */
export function IdentityPanel({ supabase, userId }: { supabase: SupabaseClient; userId: string }) {
  const [id, setId] = useState<CommunityIdentity | null | undefined>(undefined);
  useEffect(() => { communityApi.identity(supabase, userId).then(setId).catch(() => setId(null)); }, [supabase, userId]);
  if (!id || (!id.roles.length && !id.tier && !id.badges.length)) return null;
  return (
    <section className="space-y-3" data-testid="identity-panel">
      {(id.roles.length > 0 || id.tier) && (
        <div className="flex flex-wrap gap-2">
          {id.roles.map((r) => <span key={`${r.code}-${r.scope}`} className="inline-flex items-center gap-1 rounded-full bg-[#E8F0F6] px-3 py-1 text-sm font-semibold text-[#2F5D7C]"><Shield size={14} aria-hidden="true" />{r.title}{r.scope ? ` · ${r.scope}` : ""}</span>)}
          {id.tier && <span className="inline-flex items-center gap-1 rounded-full bg-[#FBF3E2] px-3 py-1 text-sm font-semibold text-[#8A5A00]"><BadgeCheck size={14} aria-hidden="true" />{id.tier} member</span>}
        </div>
      )}
      {id.badges.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[#577E90]">Badges</h3>
          <ul className="grid gap-2 sm:grid-cols-2">{id.badges.slice(0, 6).map((b) => <BadgeTile key={b.code} b={b} small />)}</ul>
          {id.badges.length > 6 && <p className="mt-1 text-sm text-[#2F4157]/60">and {id.badges.length - 6} more</p>}
        </div>
      )}
    </section>
  );
}

/** Settings: what other members see, featured badges, and the saved sound choice. */
export function CommunityIdentitySettings({ supabase }: { supabase: SupabaseClient }) {
  const [id, setId] = useState<CommunityIdentity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { communityApi.identity(supabase).then(setId).catch((e) => setError((e as Error).message)); }, [supabase]);
  if (error) return <p role="alert" className="text-sm text-[#B4383A]">{error}</p>;
  if (!id?.prefs) return <p className="text-base text-[#2F4157]/60">Loading…</p>;
  const prefs = id.prefs;
  const save = async (next: IdentityPrefs) => {
    setSaved(false); setError(null);
    setId({ ...id, prefs: next });
    try { setId(await communityApi.setIdentityPrefs(supabase, next)); setSaved(true); } catch (e) { setError((e as Error).message); }
  };
  const toggleFeature = (code: string) => {
    const f = prefs.featured_badges.includes(code) ? prefs.featured_badges.filter((c) => c !== code) : [...prefs.featured_badges, code].slice(-3);
    void save({ ...prefs, featured_badges: f });
  };
  const row = (k: "show_roles" | "show_tier" | "show_badges", title: string, body: string, disabled = false) => (
    <label className={cn("flex items-start gap-3", disabled ? "opacity-60" : "cursor-pointer")}>
      <input type="checkbox" disabled={disabled} checked={prefs[k]} onChange={(e) => save({ ...prefs, [k]: e.target.checked })} className="mt-1 h-5 w-5 shrink-0 accent-[#2F4157]" data-testid={`identity-${k}`} />
      <span><span className="block font-semibold">{title}</span><span className="block text-base text-[#2F4157]/60">{body}</span></span>
    </label>
  );
  return (
    <div className="space-y-5" data-testid="identity-settings">
      <div className="flex flex-wrap gap-2">
        {id.roles.length ? id.roles.map((r) => <span key={`${r.code}-${r.scope}`} className="inline-flex items-center gap-1 rounded-full bg-[#E8F0F6] px-3 py-1 text-sm font-semibold text-[#2F5D7C]"><Shield size={14} aria-hidden="true" />{r.title}{r.scope ? ` · ${r.scope}` : ""}</span>)
          : <span className="text-base text-[#2F4157]/65">Community Member. Roles such as Mentor or Circle Moderator are given by the IELS team.</span>}
        {id.tier && <span className="inline-flex items-center gap-1 rounded-full bg-[#FBF3E2] px-3 py-1 text-sm font-semibold text-[#8A5A00]"><BadgeCheck size={14} aria-hidden="true" />{id.tier} member</span>}
      </div>
      {id.benefits && (
        <p className="text-sm text-[#2F4157]/70">Your membership includes{id.benefits.speaking_club_per_month == null ? " unlimited Speaking Club sessions" : ` ${id.benefits.speaking_club_per_month} Speaking Club sessions`}{id.benefits.mentoring_per_month ? ` and ${id.benefits.mentoring_per_month} mentoring session${id.benefits.mentoring_per_month === 1 ? "" : "s"}` : ""} a month, until {when(id.benefits.ends_at)}. Only you see this.</p>
      )}
      <div className="space-y-4">
        {row("show_roles", "Show my community roles", "Shown next to your name in discussions and on your profile.")}
        {row("show_tier", "Show my membership", id.tier_feature_on ? "Shows your IELSco membership name. Billing details are never shown." : "Membership names aren't available yet.", !id.tier_feature_on)}
        {row("show_badges", "Show my badges on my profile", "Badges are earned from real activity on IELSco.")}
      </div>
      <div>
        <h3 className="mb-1 font-semibold">Your badges</h3>
        {id.badges.length === 0 ? <p className="text-base text-[#2F4157]/60">No badges yet. Start a discussion, check in to IELS Circle or connect with members to earn your first.</p> : (
          <>
            <p className="mb-2 text-sm text-[#2F4157]/60">Pick up to 3 to feature first on your profile.</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {id.badges.map((b) => (
                <li key={b.code}>
                  <button type="button" onClick={() => toggleFeature(b.code)} aria-pressed={prefs.featured_badges.includes(b.code)} className={cn("w-full text-left", focusRing, "rounded-xl")}>
                    <ul><BadgeTile b={{ ...b, featured: prefs.featured_badges.includes(b.code) }} /></ul>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {saved && <p className="text-sm text-[#0B6E64]" role="status">Saved.</p>}
    </div>
  );
}

/** Saves the sound choice to the member's account too, so it follows them to other devices. */
export async function saveSoundChoice(supabase: SupabaseClient, on: boolean) {
  setSoundEnabled(on);
  try {
    const cur = await communityApi.identity(supabase);
    if (cur?.prefs) await communityApi.setIdentityPrefs(supabase, { ...cur.prefs, sound: on ? "on" : "off" });
  } catch { /* the device setting still applies */ }
}
