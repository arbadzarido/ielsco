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

const APPRENTICE_PATHS = [/^\/os\/onboarding/, /^\/os\/tasks/, /^\/os\/help/, /^\/os\/account/];
// Apprentices only open their onboarding, tasks, help and account pages. The database already returns nothing else;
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
  if (!APPRENTICE_PATHS.some((r) => r.test(pathname)))
    return <Empty title="Not part of your apprenticeship" body="During the apprenticeship you use Onboarding, My tasks and the Help Center. Your manager can share anything else you need." action={<Link className={btnPrimary} href="/os/onboarding">Go to Onboarding</Link>} />;
  return <>{children}</>;
}

type Invitation = { id: string; full_name: string; role_title: string; division: string; status: string; starts_on: string | null; ends_on: string | null; duration_days: number; accepted_at: string | null; manager: string | null };
// Invited apprentices can't use the OS yet: they see their invitation, accept it, then wait for People/HR to activate them.
export function ApprenticeInvitation({ fallback, onAccepted, supabase }: { fallback: ReactNode; onAccepted: () => void; supabase: SupabaseClient }) {
  const [inv, setInv] = useState<Invitation | null | undefined>(undefined);
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => supabase.rpc("os_apprenticeship_invitation").then(({ data }) => setInv((data as Invitation | null) ?? null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [supabase]);
  if (inv === undefined) return <Loading />;
  if (!inv) return <>{fallback}</>;
  const accepted = inv.status === "accepted";
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-[#E1E5EB] bg-white p-6" data-testid="os-apprentice-invitation">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#577E90]">IELSco Apprenticeship</p>
      <h1 className="mt-1 text-xl font-semibold">{accepted ? "Thanks, you're in!" : `Welcome, ${inv.full_name.split(" ")[0]}!`}</h1>
      <p className="mt-2 text-sm text-[#3A4B60]">You&apos;ve been invited to join <b>{inv.division}</b> as an Apprentice ({inv.role_title}){inv.manager ? `, with ${inv.manager} as your manager` : ""}. The apprenticeship lasts about {Math.round(inv.duration_days / 7)} weeks{inv.starts_on ? `, from ${fmtDate(inv.starts_on)}` : ""}.</p>
      {accepted ? (
        <p className={cn("mt-4 rounded-lg bg-[#E7F4EC] p-3 text-sm text-[#22663F]")}>You accepted on {fmtDate(inv.accepted_at)}. People/HR will activate your access; you&apos;ll get a message, then sign in again here.</p>
      ) : (
        <>
          <ul className={cn("mt-4 list-disc space-y-1 pl-5 text-sm", muted)}>
            <li>You&apos;ll have Apprentice access: onboarding, your tasks and the Help Center. Other parts of the Company OS open when you become an Associate.</li>
            <li>What you see inside the Company OS is confidential. Don&apos;t share screenshots or data outside IELSco.</li>
            <li>Becoming an Associate depends on completing the onboarding and your manager&apos;s review; it isn&apos;t automatic.</li>
          </ul>
          <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="os-apprentice-agree" />I understand and accept the apprenticeship and its confidentiality.</label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={!agree} data-testid="os-apprentice-accept"
              onClick={async () => { const { error } = await supabase.rpc("os_apprenticeship_accept"); if (error) setErr(error.message); else { await load(); onAccepted(); } }}>Accept the apprenticeship</button>
            <form action="/os/auth/signout" method="post"><button type="submit" className={btn}>Sign out</button></form>
          </div>
          {err && <p role="alert" className="mt-2 text-sm text-[#A12D2F]">{err}</p>}
        </>
      )}
    </div>
  );
}

// A small "Help for this page" link on pages that have a matching Help Center article.
export function ContextHelp() {
  const pathname = usePathname();
  const search = useSearchParams();
  const slug = contextualHelp(pathname, search.toString());
  const a = slug ? HELP.find((x) => x.slug === slug) : null;
  if (!a || pathname.startsWith("/os/help")) return null;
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
