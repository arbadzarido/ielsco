"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, Search, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABEL } from "@/lib/os/types";
import { describeDivisions, groupCandidates, type ViewAsCandidate as Candidate } from "@/lib/os/view-as";
import { useOs } from "./OsProvider";
import { Avatar, ErrorLine, Loading, Sheet, btn, input, muted, ring } from "./ui";

// Founders' "View as": look at Company OS as one manager, team member/associate, apprentice or guest, while staying
// signed in with the founder's own account. The database answers every read as that person (the same RLS that answers
// them), so pages, lists and menus show exactly what they see, hidden pages included. Anything the founder saves is
// still saved as the founder. Starting and ending a preview is audited, and a preview ends by itself after two hours.

/** Whether the signed-in founder may open the picker (also while already previewing, to switch person). */
export function useCanViewAs(): boolean {
  const { state } = useOs();
  if (state.status !== "ready") return false;
  return !!state.me.viewAs || state.me.person.org_role === "founder";
}

export function ViewAsButton({ collapsed }: { collapsed: boolean }) {
  const { state } = useOs();
  const can = useCanViewAs();
  const [open, setOpen] = useState(false);
  if (!can || state.status !== "ready") return null;
  const locked = !state.me.viewAs && !state.me.isAdmin;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="os-view-as-open" title={collapsed ? "View as…" : undefined}
        className={cn("flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-sm text-[#3A4B60] hover:bg-[#EDF0F4] md:min-h-8", ring, collapsed && "justify-center")}>
        <Eye size={16} aria-hidden="true" className="text-[#66768A]" />
        {!collapsed && <span className="truncate">{state.me.viewAs ? "View as someone else" : "View as…"}</span>}
      </button>
      <ViewAsPicker open={open} onClose={() => setOpen(false)} locked={locked} />
    </>
  );
}

function ViewAsPicker({ open, onClose, locked }: { open: boolean; onClose: () => void; locked: boolean }) {
  const { supabase, viewAs, state } = useOs();
  const [list, setList] = useState<Candidate[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const current = state.status === "ready" && state.me.viewAs ? state.me.person.id : null;

  useEffect(() => {
    if (!open || locked) return;
    let live = true;
    setErr(null);
    Promise.resolve(supabase.rpc("os_view_as_candidates")).then(({ data, error }) => {
      if (!live) return;
      if (error) setErr("Couldn't load the people list. Please try again.");
      setList((data ?? []) as Candidate[]);
    });
    return () => { live = false; };
  }, [open, locked, supabase]);

  const groups = useMemo(() => groupCandidates(list ?? [], query), [list, query]);
  const pick = async (id: string) => {
    setBusy(id); setErr(null);
    const e = await viewAs(id);
    if (e) { setErr(e); setBusy(null); }
  };

  return (
    <Sheet open={open} onClose={onClose} title="View Company OS as…">
      <p className={cn("text-sm", muted)}>
        See exactly what one person sees: their menu, their pages and only the records they can open. You stay signed in as yourself.
        Anything you change while viewing is still saved as you. The view ends by itself after two hours.
      </p>
      {locked ? (
        <p className="mt-4 rounded-lg border border-[#F3E3B5] bg-[#FFF9E8] p-3 text-sm text-[#6B5512]">
          Verify your sign-in with two-step verification first (as for Admin), then come back here.
        </p>
      ) : (
        <>
          <div className="relative mt-4">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8593A3]" />
            <input className={cn(input, "pl-9")} placeholder="Search by name or division" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search people" />
          </div>
          <ErrorLine message={err} />
          {!list ? <Loading label="Loading people…" /> : groups.length === 0 ? (
            <p className={cn("mt-4 text-sm", muted)}>{query ? "No one matches that search." : "There is no one else to view as yet."}</p>
          ) : groups.map((g) => (
            <section key={g.role} className="mt-5" aria-label={g.title}>
              <h3 className="pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8593A3]">{g.title}</h3>
              <ul className="divide-y divide-[#EEF1F4] rounded-xl border border-[#E6E9EE]">
                {g.people.map((c) => (
                  <li key={c.person_id}>
                    <button type="button" disabled={!!busy || c.person_id === current} onClick={() => pick(c.person_id)} data-testid={`os-view-as-${c.person_id}`}
                      className={cn("flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#F6F8FA] disabled:opacity-60", ring)}>
                      <Avatar name={c.full_name} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-[#1F2D3D]">{c.full_name}</span>
                        <span className={cn("block truncate text-xs", muted)}>{ROLE_LABEL[c.org_role]}{c.status === "onboarding" ? " · onboarding" : ""} · {describeDivisions(c)}</span>
                      </span>
                      <span className="text-xs font-medium text-[#2F4157]">{c.person_id === current ? "Viewing" : busy === c.person_id ? "Opening…" : "View"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Sheet>
  );
}

/** The bar across the top of every page while a founder is viewing as someone else. */
export function ViewAsBanner() {
  const { state, viewAs } = useOs();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (state.status !== "ready" || !state.me.viewAs) return null;
  const { person, viewAs: va } = state.me;
  const until = new Date(va.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const back = async () => { setBusy(true); const e = await viewAs(null); if (e) { setErr(e); setBusy(false); } };
  return (
    <div role="status" data-testid="os-view-as-banner"
      className="sticky top-14 z-20 flex flex-wrap lg:top-0 items-center gap-x-3 gap-y-1 border-b border-[#E7C66B] bg-[#FFF4D1] px-4 py-2 text-sm text-[#4D3B06]">
      <Eye size={16} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1">
        <strong>Viewing as {person.full_name}</strong> ({ROLE_LABEL[person.org_role]}). You see what they see.
        Changes you make are still saved as you, {va.realPerson.short_name || va.realPerson.full_name}. Ends at {until}.
        {err && <span className="ml-1 text-[#9F1D20]">{err}</span>}
      </span>
      <button type="button" onClick={back} disabled={busy} data-testid="os-view-as-exit" className={cn(btn, "min-h-9 border-[#E0C063] bg-white")}>
        <Undo2 size={15} aria-hidden="true" /> {busy ? "Going back…" : "Back to founder view"}
      </button>
    </div>
  );
}
