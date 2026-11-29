"use client";

// Who screens candidates besides founders, managers and the People division: people holding the recruiter grant.
// Founders and the People manager add or remove them (os_recruiter_grant); everyone else only sees the list.
import { useState } from "react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError, useDirectory, useQuery } from "@/components/os/data";
import { PersonSelect } from "@/components/os/pickers";
import { Badge, ErrorLine, Select, btn, input, muted, panel } from "@/components/os/ui";
import { fmtDate, personLabel } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Grant = { id: string; person_id: string; level: string; reason: string; expires_at: string | null; created_at: string };

export function RecruitersPanel() {
  const { me, supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const grants = useQuery<Grant[]>((s) => s.from("os_grants").select("id, person_id, level, reason, expires_at, created_at").eq("resource_type", "recruitment").is("revoked_at", null), []);
  const pd = useQuery<{ person_id: string; is_manager: boolean }[]>((s) => s.from("os_person_divisions").select("person_id, is_manager").eq("division_id", "DIV-05"), []);
  const canManage = me.person.org_role === "founder" || (pd.data ?? []).some((x) => x.person_id === me.person.id && x.is_manager);
  const [f, setF] = useState({ person: "", level: "edit", reason: "Screening candidates for the 2027 intake" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const call = async (args: Record<string, unknown>) => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_recruiter_grant", args);
    setBusy(false);
    if (error) setErr(friendlyError(error.message)); else { grants.reload(); setF({ ...f, person: "" }); }
  };
  return (
    <section className={cn(panel, "mt-6 p-3")} data-testid="os-recruiters">
      <h2 className="text-sm font-semibold">Recruiters</h2>
      <p className={cn("mt-0.5 text-xs", muted)}>Founders, managers and the People division screen candidates. Anyone else needs a recruiter grant, given here by a founder or the People manager.</p>
      <ul className="mt-2 space-y-1 text-sm">
        {(grants.data ?? []).map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-2"><span className="font-medium">{personLabel(people, g.person_id)}</span><Badge tone={g.level === "edit" ? "blue" : "neutral"}>{g.level === "edit" ? "Can screen" : "View only"}</Badge>
            <span className={cn("text-xs", muted)}>{g.reason} · since {fmtDate(g.created_at.slice(0, 10))}{g.expires_at ? ` · until ${fmtDate(g.expires_at.slice(0, 10))}` : ""}</span>
            {canManage && <button type="button" className={cn(btn, "min-h-8 px-2 text-xs")} disabled={busy} onClick={() => call({ p_person: g.person_id, p_level: null, p_reason: null, p_expires: null, p_revoke: true })}>Remove</button>}</li>
        ))}
        {!grants.data?.length && <li className={cn("text-xs", muted)}>No extra recruiters.</li>}
      </ul>
      {canManage && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[220px_140px_1fr_auto]">
          <PersonSelect value={f.person} onChange={(v) => setF({ ...f, person: v })} placeholder="Person" />
          <Select ariaLabel="Access" value={f.level} onChange={(v) => setF({ ...f, level: v })} options={[{ value: "edit", label: "Can screen" }, { value: "view", label: "View only" }]} />
          <input className={input} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} aria-label="Reason" />
          <button type="button" className={btn} disabled={!f.person || !f.reason.trim() || busy} onClick={() => call({ p_person: f.person, p_level: f.level, p_reason: f.reason, p_expires: null, p_revoke: false })}>Add recruiter</button>
        </div>
      )}
      <ErrorLine message={err} />
    </section>
  );
}
