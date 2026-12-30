"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PolicyText } from "@/components/os/apprentice-gate";
import { useQuery } from "@/components/os/data";
import { GoalsPanel } from "@/components/os/member-goals";
import { useOsMe } from "@/components/os/OsProvider";
import { ErrorLine, Field, Loading, PageTitle, Select, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { fmtDateTime } from "@/lib/os/meta";
import { PEOPLE_FIELDS } from "@/lib/os/people-fields";
import { cn } from "@/lib/utils";

// /os/my-info: the secure form where each team member (Apprentices included) gives IELSco the information it needs to
// run the team. Submitting shows a confirmation only; the person cannot browse the database and the page never reads
// back stored values (sensitive ones are encrypted on the server). Submitting again replaces the earlier answers.
export default function MyInfoPage() {
  const { me } = useOsMe();
  const status = useQuery<{ submitted_at: string | null; consent_version: string | null } | null>((s) => s.rpc("os_people_private_my_status"), []);
  const [v, setV] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  if (status.loading && !status.data && !status.error) return <Loading />;
  const submittedAt = done ?? status.data?.submitted_at ?? null;

  const submit = async () => {
    setBusy(true); setErr(null);
    const r = await fetch("/os/api/people/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...v, consent }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; submitted_at?: string; error?: string };
    setBusy(false);
    if (!r.ok || !j.ok) { setErr(j.error ?? "Couldn't save the form. Please try again."); return; }
    setV({}); setConsent(false); setEditing(false); setDone(j.submitted_at ?? new Date().toISOString());
  };

  return (
    <div className="mx-auto max-w-2xl" data-testid="os-my-info">
      <PageTitle title="My information" description="Your goals, and the information IELSco needs to run the team." />
      <div className="mb-8"><GoalsPanel personId={me.person.id} editable title="My goals" /></div>
      <h2 className="mb-1 text-base font-semibold">Personal information</h2>
      <p className={cn("mb-3 text-sm", muted)}>Only founders and the People manager can see it.</p>
      {submittedAt && !editing ? (
        <div className={cn(panel, "p-5")} data-testid="os-my-info-done">
          <p className="flex items-center gap-2 font-semibold text-[#22663F]"><ShieldCheck size={18} aria-hidden="true" />Received, thank you.</p>
          <p className={cn("mt-1 text-sm", muted)}>Submitted {fmtDateTime(submittedAt)}. For your privacy this page doesn&apos;t show your answers again. To correct something, submit the form again (it replaces your earlier answers) or ask People/HR.</p>
          <button type="button" className={cn(btnPrimary, "mt-4")} onClick={() => setEditing(true)}>Submit updated information</button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off">
          <PolicyText k="people_data_notice" open />
          <div className={cn(panel, "space-y-4 p-4")}>
            {PEOPLE_FIELDS.map((f) => (
              <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`} hint={`${f.why}${f.sealed ? " Encrypted." : ""}`}>
                {(id) => f.type === "select"
                  ? <Select id={id} value={v[f.key] ?? ""} onChange={(x) => setV((o) => ({ ...o, [f.key]: x }))} options={f.options ?? []} placeholder="Choose (optional)" />
                  : <input id={id} className={input} type={f.type === "number" ? "number" : f.type ?? "text"} required={f.required} maxLength={f.max}
                      min={f.type === "number" ? 1 : undefined} max={f.type === "number" ? 16 : undefined}
                      placeholder={f.key === "phone" ? "+62 812 …" : f.key === "linkedin_url" ? "https://www.linkedin.com/in/…" : undefined}
                      value={v[f.key] ?? ""} onChange={(e) => setV((o) => ({ ...o, [f.key]: e.target.value }))} />}
              </Field>
            ))}
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="os-my-info-consent" />
            I have read the notice above and agree that IELSco processes this information for the purposes it describes. I can withdraw this consent by asking People/HR.</label>
          <ErrorLine message={err} />
          <button type="submit" className={btnPrimary} disabled={!consent || busy} data-testid="os-my-info-submit">{busy ? "Sending securely…" : "Submit securely"}</button>
        </form>
      )}
    </div>
  );
}
