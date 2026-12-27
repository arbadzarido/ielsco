"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { decodeClaims, sessionEndsAt } from "@/lib/os/session";
import { PERSON_COLUMNS, type CompanyCode, type OsMe, type OsPerson, type OsPersonDivision } from "@/lib/os/types";

// Loads the signed-in person's Company OS record. Everything here is presentation: RLS decides what each query returns,
// so a person who is not in the OS gets empty results from every table whatever this component shows.
type State =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "not-staff"; email: string | null }
  | { status: "error"; message: string }
  | { status: "ready"; me: OsMe };

interface OsCtx {
  state: State;
  supabase: SupabaseClient;
  reload: () => void;
  /** Founders only: look at Company OS as another person, or go back (null). Reloads the whole OS afterwards. */
  viewAs: (personId: string | null) => Promise<string | null>;
}

interface ViewAsStatus { as_person_id: string; expires_at: string; founder: OsPerson }

const Ctx = createContext<OsCtx | null>(null);

export function OsProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return setState({ status: "signed-out" });

    // A founder previewing someone else: the database answers every read as that person, so show their record and
    // menus. Writes still run as the founder. The status comes first because the founder's own row may not be readable
    // in the preview (an apprentice reads only their division). Null for everyone else.
    const { data: va } = await supabase.rpc("os_view_as_status");
    const preview = va as ViewAsStatus | null;
    let person: OsPerson | null = null;
    let realPerson: OsPerson | null = null;
    if (preview?.as_person_id) {
      const { data: target } = await supabase.from("os_people").select(PERSON_COLUMNS).eq("id", preview.as_person_id).maybeSingle<OsPerson>();
      if (target) { person = target; realPerson = preview.founder; }
      else await supabase.rpc("os_view_as_stop"); // can't show that person: never leave a founder stuck in a preview
    }
    if (!person) {
      const { data: found, error } = await supabase
        .from("os_people")
        .select(PERSON_COLUMNS)
        .eq("user_id", auth.user.id)
        .in("status", ["onboarding", "active"])
        .maybeSingle<OsPerson>();
      // A missing table (migration not applied yet) looks like an error here; say so plainly.
      if (error) return setState({ status: "error", message: error.code === "42P01" || error.code === "PGRST205" ? "The Company OS database isn't set up yet." : error.message });
      if (!found) return setState({ status: "not-staff", email: auth.user.email ?? null });
      person = found;
    }

    const [divs, comps, admin, mfa] = await Promise.all([
      supabase.from("os_person_divisions").select("person_id, division_id, is_manager").eq("person_id", person.id),
      supabase.from("os_person_companies").select("company_code").eq("person_id", person.id),
      supabase.rpc("os_is_founder"),
      supabase.rpc("os_is_founder_needing_mfa"),
    ]);
    if (divs.error || comps.error) return setState({ status: "error", message: (divs.error ?? comps.error)!.message });
    setState({
      status: "ready",
      me: {
        person,
        divisions: (divs.data ?? []) as OsPersonDivision[],
        companies: (comps.data ?? []).map((c) => c.company_code as CompanyCode),
        isAdmin: admin.data === true,
        needsMfa: mfa.data === true,
        viewAs: realPerson && preview ? { realPerson, until: preview.expires_at } : null,
      },
    });
  }, [supabase]);

  useEffect(() => { load(); }, [load]);
  useSessionWatch(supabase, state.status === "ready");

  const viewAs = useCallback(async (personId: string | null) => {
    const { error } = personId ? await supabase.rpc("os_view_as_start", { p_person: personId }) : await supabase.rpc("os_view_as_stop");
    if (error) return error.message;
    // Every list, cache and menu was built for the previous viewer: start the OS afresh from Home.
    window.location.assign("/os");
    return null;
  }, [supabase]);

  return <Ctx.Provider value={{ state, supabase, reload: load, viewAs }}>{children}</Ctx.Provider>;
}

// The server gate only runs on a full page load, so an open tab keeps showing the shell after the database has stopped
// recognising the session (12 hours after the Google sign-in, after a sign-out elsewhere, or when access is removed).
// Every query then comes back empty and pages read "isn't available to you". This re-checks access when the session is
// due to end, when the tab comes back into view, on navigation and every few minutes, and reloads the page once access
// is gone, so the server gate shows the two-step prompt or signs out with the right message.
const RECHECK_MS = 5 * 60_000;
const NAV_RECHECK_MS = 30_000;

function useSessionWatch(supabase: SupabaseClient, active: boolean) {
  const pathname = usePathname();
  const [lastCheck, setLastCheck] = useState(0);

  const check = useCallback(async () => {
    setLastCheck(Date.now());
    const { data, error } = await supabase.rpc("os_access_status");
    // A network or server error is not evidence that access is gone; only a clear "no" reloads.
    if (error || data !== false) return;
    // Guard against a reload loop if the server and this tab ever disagree: at most one reload a minute.
    const last = Number(sessionStorage.getItem("os-session-reload") ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem("os-session-reload", String(Date.now()));
    window.location.reload();
  }, [supabase]);

  // When the session is due to end, check right after that moment.
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    supabase.auth.getSession().then(({ data }) => {
      const end = sessionEndsAt(decodeClaims(data.session?.access_token));
      if (end === null) return;
      timer = setTimeout(check, Math.min(Math.max(end - Date.now() + 2_000, 0), 2 ** 31 - 1));
    });
    return () => clearTimeout(timer);
  }, [active, supabase, check]);

  // Periodically, and whenever the tab becomes visible again (laptops sleep through timers).
  useEffect(() => {
    if (!active) return;
    const interval = setInterval(check, RECHECK_MS);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    const { data: sub } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") check(); });
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); sub.subscription.unsubscribe(); };
  }, [active, supabase, check]);

  // On navigation, at most every 30 seconds.
  useEffect(() => {
    if (active && Date.now() - lastCheck > NAV_RECHECK_MS) check();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on route change only
  }, [pathname, active]);
}

export function useOs(): OsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useOs must be used inside OsProvider");
  return ctx;
}

/** For pages rendered inside the ready shell. */
export function useOsMe(): { me: OsMe; supabase: SupabaseClient; reload: () => void } {
  const { state, supabase, reload } = useOs();
  if (state.status !== "ready") throw new Error("useOsMe used before the OS loaded");
  return { me: state.me, supabase, reload };
}
