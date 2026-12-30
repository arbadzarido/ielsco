"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LifeBuoy, Lock } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useOs } from "./OsProvider";
import { Empty, Loading, btn, btnPrimary, muted } from "./ui";
import { HELP, contextualHelp } from "@/content/os/help";
import type { Viewer } from "@/lib/os/tours";
import { fmtDate } from "@/lib/os/meta";
import { cn } from "@/lib/utils";
import { POLICIES, POLICY_VERSION, type PolicyKey } from "@/lib/os/policies";

// Who is looking: an apprentice, a manager (manages a division, or org role manager/founder) and/or People/HR admin.
// Used for menus, tours and help only; the database enforces access on every request.
let adminCache: { key: string; p: Promise<boolean> } | null = null;
export function useViewer(): Viewer | null {
  const { state, supabase } = useOs();
  const me = state.status === "ready" ? state.me : null;
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    if (!me) return;
    if (me.person.org_role === "apprentice") { setAdmin(false); return; }
    if (!adminCache || adminCache.key !== me.person.id) {
      adminCache = { key: me.person.id, p: Promise.resolve(supabase.rpc("os_apprenticeship_admin")).then((r) => r.data === true).catch(() => false) };
    }
    let live = true;
    adminCache.p.then((v) => live && setAdmin(v));
    return () => { live = false; };
  }, [me, supabase]);
  if (!me || admin === null) return null;
  const apprentice = me.person.org_role === "apprentice";
  return { apprentice, manager: !apprentice && (["founder", "manager"].includes(me.person.org_role) || me.divisions.some((d) => d.is_manager)), admin: !apprentice && (admin || me.isAdmin) };
}

const APPRENTICE_PATHS = [/^\/os\/onboarding/, /^\/os\/people-space(\/(apprentice|frame|kpis|cc)(\/.*)?)?\/?$/, /^\/os\/tasks/, /^\/os\/help/, /^\/os\/account/, /^\/os\/my-info/, /^\/os\/d\/[a-z]{2,3}(\/|$)/i];
// Apprentices only open their onboarding, tasks, help and account pages, and their own division's workspace (the
// workspace page shows only the divisions the database opens to them). The database already returns nothing else;
// this keeps them from landing on empty modules.
export function ApprenticeGuard({ children }: { children: ReactNode }) {
  const { state } = useOs();
  const pathname = usePathname();
  const router = useRouter();
  const apprentice = state.status === "ready" && state.me.person.org_role === "apprentice";
  const home = pathname === "/os" || pathname === "/os/";
  useEffect(() => { if (apprentice && home) router.replace("/os/onboarding"); }, [apprentice, home, router]);
  if (!apprentice) return <>{children}</>;
  if (home) return <Loading />;
  const mark = <Watermark label={state.status === "ready" ? `${state.me.person.full_name} (${state.me.person.id})` : ""} />;
  if (!APPRENTICE_PATHS.some((r) => r.test(pathname)))
    return <Empty title="Not part of your apprenticeship" body="During the apprenticeship you use Onboarding, People's Space, your division workspace, My information, My tasks and the Help Center. Your manager can share anything else you need." action={<Link className={btnPrimary} href="/os/onboarding">Go to Onboarding</Link>} />;
  return <>{mark}{children}</>;
}

// The full text of a policy, readable before it is accepted.
export function PolicyText({ k, open }: { k: PolicyKey; open?: boolean }) {
  const p = POLICIES[k];
  return (
    <details className="rounded-lg border border-[#E1E5EB] bg-[#FAFBFC] p-3 text-sm" open={open}>
      <summary className="cursor-pointer font-medium text-[#2F4157]">{p.title} <span className={cn("font-normal", muted)}>(version {POLICY_VERSION})</span></summary>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[#3A4B60]">{p.body.map((b, i) => <li key={i}>{b}</li>)}</ol>
    </details>
  );
}

type Invitation = { id: string; full_name: string; role_title: string; division: string; status: string; starts_on: string | null; ends_on: string | null; duration_days: number; accepted_at: string | null; manager: string | null };
// Invited apprentices can't use the OS yet: they read the confidentiality undertaking and acceptable-use terms, accept
// both (each recorded with its version and time), then accept the invitation, which opens their view-only access.
export function ApprenticeInvitation({ fallback, onAccepted, supabase }: { fallback: ReactNode; onAccepted: () => void; supabase: SupabaseClient }) {
  const [inv, setInv] = useState<Invitation | null | undefined>(undefined);
  const [agree, setAgree] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => supabase.rpc("os_apprenticeship_invitation").then(({ data }) => setInv((data as Invitation | null) ?? null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [supabase]);
  if (inv === undefined) return <Loading />;
  if (!inv) return <>{fallback}</>;
  const accepted = inv.status !== "invited";
  const ready = agree.confidentiality && agree.acceptable_use;
  const accept = async () => {
    setBusy(true); setErr(null);
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : null;
    for (const k of ["confidentiality", "acceptable_use"] as const) {
      const { error } = await supabase.rpc("os_policy_accept", { p_key: k, p_user_agent: ua });
      if (error) { setErr(error.message); setBusy(false); return; }
    }
    const { error } = await supabase.rpc("os_apprenticeship_accept");
    setBusy(false);
    if (error) setErr(error.message); else { await load(); onAccepted(); }
  };
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-[#E1E5EB] bg-white p-6" data-testid="os-apprentice-invitation">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#577E90]">IELSco Apprenticeship</p>
      <h1 className="mt-1 text-xl font-semibold">{accepted ? "Thanks, you're in!" : `Welcome, ${inv.full_name.split(" ")[0]}!`}</h1>
      <p className="mt-2 text-sm text-[#3A4B60]">You&apos;ve been invited to join <b>{inv.division}</b> as an Apprentice ({inv.role_title}){inv.manager ? `, with ${inv.manager} as your manager` : ""}. The apprenticeship lasts about {Math.round(inv.duration_days / 7)} weeks{inv.starts_on ? `, from ${fmtDate(inv.starts_on)}` : ""}.</p>
      {accepted ? (
        <div className="mt-4 space-y-3">
          <p className="rounded-lg bg-[#E7F4EC] p-3 text-sm text-[#22663F]">You accepted on {fmtDate(inv.accepted_at)}. Your Apprentice access is open.</p>
          <button type="button" className={btnPrimary} onClick={() => { window.location.href = "/os/onboarding"; }}>Open the Company OS</button>
        </div>
      ) : (
        <>
          <ul className={cn("mt-4 list-disc space-y-1 pl-5 text-sm", muted)}>
            <li>Apprentice access is view-only: your onboarding, your own profile and information form, your tasks and the Help Center.</li>
            <li>Becoming an Associate isn&apos;t automatic or tied to a date. Your manager or People/HR confirms it once your onboarding is complete.</li>
            <li>Read both texts below. Accepting them is recorded with the date, time and version.</li>
          </ul>
          <div className="mt-4 space-y-3">
            {(["confidentiality", "acceptable_use"] as const).map((k) => (
              <div key={k} className="space-y-2">
                <PolicyText k={k} />
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!agree[k]} onChange={(e) => setAgree((a) => ({ ...a, [k]: e.target.checked }))} data-testid={`os-apprentice-agree-${k}`} />I have read and accept the {POLICIES[k].title.toLowerCase()}.</label>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={!ready || busy} data-testid="os-apprentice-accept" onClick={accept}>{busy ? "Saving…" : "Accept the apprenticeship"}</button>
            <form action="/os/auth/signout" method="post"><button type="submit" className={btn}>Sign out</button></form>
          </div>
          {err && <p role="alert" className="mt-2 text-sm text-[#A12D2F]">{err}</p>}
        </>
      )}
    </div>
  );
}

// Name watermark over confidential screens. It discourages sharing screenshots and helps trace a leak; it cannot
// prevent screenshots or copying.
export function Watermark({ label }: { label: string }) {
  const text = `${label} · ${new Date().toISOString().slice(0, 10)} · IELSco confidential`;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] select-none overflow-hidden opacity-[0.06] print:opacity-20">
      <div className="absolute -left-1/4 -top-1/4 grid h-[150%] w-[150%] -rotate-[24deg] grid-cols-3 gap-x-24 gap-y-20 text-sm font-semibold text-[#2F4157]">
        {Array.from({ length: 60 }, (_, i) => <span key={i} className="whitespace-nowrap">{text}</span>)}
      </div>
    </div>
  );
}

// A small "Help for this page" link on pages that have a matching Help Center article.
export function ContextHelp() {
  const pathname = usePathname();
  const search = useSearchParams();
  const slug = contextualHelp(pathname, search.toString());
  const { state } = useOs();
  const a = slug ? HELP.find((x) => x.slug === slug) : null;
  if (!a || pathname.startsWith("/os/help") || (state.status === "ready" && state.me.person.org_role === "guest")) return null;
  return (
    <div className="mb-2 flex justify-end">
      <Link href={`/os/help?a=${a.slug}`} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-[#577E90] hover:bg-[#EDF0F4] hover:text-[#2F4157]" data-testid="os-context-help">
        <LifeBuoy size={13} aria-hidden="true" />Help: {a.title}
      </Link>
    </div>
  );
}

export function LockedNote({ children }: { children: ReactNode }) {
  return <p className={cn("flex items-center gap-2 rounded-lg bg-[#F5F7FA] px-3 py-2 text-sm", muted)}><Lock size={14} aria-hidden="true" />{children}</p>;
}
