"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { Watermark } from "@/components/os/apprentice-gate";
import { useChoice } from "@/components/os/dialogs";
import { friendlyError } from "@/components/os/data";
import { useOsMe } from "@/components/os/OsProvider";
import { Badge, Empty, ErrorLine, Field, KeyValue, Loading, PageTitle, RowList, Sheet, btn, btnDanger, btnPrimary, input, muted } from "@/components/os/ui";
import { fmtDate, fmtDateTime } from "@/lib/os/meta";
import { ROLE_LABEL, type OrgRole } from "@/lib/os/types";
import { PEOPLE_FIELDS } from "@/lib/os/people-fields";
import { cn } from "@/lib/utils";

type Row = Record<string, unknown> & { person_id: string };
type Person = { id: string; full_name: string; org_role: string; status: string };
type Revealed = { phone: string | null; personal_email: string | null; birth_date: string | null; emergency_contact: string | null };

// /os/people-db: the confidential internal people database (Apprentices, Associates, Managers, Founders). Founders and
// the People manager only; the server refuses everyone else (RLS on os_people_private plus a check in the API route).
// Encrypted fields stay hidden until "Reveal", which is logged. No export, no bulk download.
export default function PeopleDbPage() {
  const { me, supabase } = useOsMe();
  const ask = useChoice();
  const [data, setData] = useState<{ rows: Row[]; people: Person[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/os/api/people/private", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.status === 403) { setDenied(true); return; }
    if (!r.ok) { setErr(j.error ?? "Couldn't load."); return; }
    setData(j);
  }, []);
  useEffect(() => { load(); }, [load]);

  const byPerson = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.person_id, r])), [data]);
  const list = useMemo(() => (data?.people ?? []).filter((p) => !q || p.full_name.toLowerCase().includes(q.toLowerCase())), [data, q]);
  if (denied) return <div><PageTitle title="People database" /><Empty title="Restricted" body="Only founders and authorised People managers can open the internal people database." /></div>;
  if (!data) return err ? <ErrorLine message={err} /> : <Loading />;

  const cur = open ? byPerson.get(open) : undefined;
  const person = open ? data.people.find((p) => p.id === open) : undefined;
  const isFounder = me.person.org_role === "founder";
  const submitted = data.rows.filter((r) => r.submitted_at).length;

  const close = () => { setOpen(null); setRevealed(null); setEdit({}); setMsg(null); };
  const reveal = async () => {
    const r = await fetch("/os/api/people/private/reveal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ person: open }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setRevealed(j); else setMsg(j.error ?? "Couldn't reveal.");
  };
  const saveAdmin = async () => {
    if (!open || !Object.keys(edit).length) return;
    const patch = Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, v === "" ? null : v]));
    const { error } = await supabase.from("os_people_private").update(patch).eq("person_id", open);
    if (error) { setMsg(friendlyError(error.message)); return; }
    await supabase.rpc("os_people_private_log", { p_person: open, p_action: "edit" });
    setEdit({}); setMsg("Saved. The change is in the history."); load();
  };
  const erase = async () => {
    if (!open || !person) return;
    const k = await ask({ title: `Erase ${person.full_name}'s personal information?`, body: "This deletes their row from the people database (a deletion request or end of retention). Their Company OS account stays. The before-values are not kept: only the fact of erasure and your reason are recorded. This can't be undone.", options: [{ key: "erase", label: "Erase permanently", danger: true }] });
    if (k !== "erase") return;
    const reason = window.prompt("Reason (for example: deletion request from the person on 18 Dec)") ?? "";
    const { error } = await supabase.rpc("os_people_private_erase", { p_person: open, p_reason: reason });
    if (error) { setMsg(friendlyError(error.message)); return; }
    close(); load();
  };

  return (
    <div data-testid="os-people-db">
      <Watermark label={`${me.person.full_name} (${me.person.id})`} />
      <PageTitle title="People database" description={<span className="inline-flex items-center gap-1.5"><Lock size={13} aria-hidden="true" />Confidential. Founders and the People manager only. Every view and reveal is recorded. Exports are disabled.</span>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className={cn(input, "max-w-xs")} placeholder="Find a person" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a person" />
        <span className={cn("text-sm", muted)}>{submitted} of {data.people.length} have submitted the form</span>
      </div>
      <RowList rows={list} rowKey={(p) => p.id} testId="os-people-db-list"
        columns={[
          { key: "name", label: "Name", primary: true, render: (p) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(p.id)}>{p.full_name}</button> },
          { key: "role", label: "Role", render: (p) => ROLE_LABEL[p.org_role as OrgRole] ?? p.org_role },
          { key: "uni", label: "University", render: (p) => String(byPerson.get(p.id)?.university ?? "—") },
          { key: "form", label: "Form", render: (p) => byPerson.get(p.id)?.submitted_at ? <Badge tone="green">Submitted</Badge> : <Badge>Not yet</Badge> },
          { key: "contract", label: "Agreement", render: (p) => { const r = byPerson.get(p.id); return r?.contract_signed_on ? `Signed ${fmtDate(String(r.contract_signed_on))}` : r?.contract_sent_on ? "Sent" : "—"; } },
        ]} />
      <Sheet open={!!open} onClose={close} title={person?.full_name ?? "Person"} wide
        footer={<>{isFounder && cur && <button type="button" className={btnDanger} onClick={erase}>Erase…</button>}<button type="button" className={btn} onClick={close}>Close</button></>}>
        {!cur ? <Empty compact title="No submission yet" body="This person hasn't submitted the secure form (My information)." /> : (
          <div className="space-y-5 text-sm">
            <KeyValue items={PEOPLE_FIELDS.filter((f) => !f.sealed).map((f) => ({ label: f.label, value: cur[f.key] == null || cur[f.key] === "" ? "—" : String(cur[f.key]) }))} />
            <div className="rounded-lg border border-[#E1E5EB] p-3">
              <p className="mb-2 font-medium">Encrypted fields</p>
              {revealed ? (
                <KeyValue items={[{ label: "WhatsApp", value: revealed.phone ?? "—" }, { label: "Personal email", value: revealed.personal_email ?? "—" },
                  { label: "Date of birth", value: revealed.birth_date ?? "—" }, { label: "Emergency contact", value: revealed.emergency_contact ?? "—" }]} />
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <span className={muted}>{["phone", "personal_email", "birth_date", "emergency"].filter((k) => cur[`${k}_filled`]).length} of 4 filled{cur.is_minor ? " · under 18: guardian consent needed" : ""}</span>
                  <button type="button" className={btn} onClick={reveal} data-testid="os-people-db-reveal">Reveal (recorded)</button>
                </div>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["batch", "Batch", "text"], ["contract_sent_on", "Agreement sent", "date"], ["contract_signed_on", "Agreement signed", "date"], ["certificate_issued_on", "Certificate issued", "date"], ["retain_until", "Keep until", "date"]] as const).map(([k, l, t]) => (
                <Field key={k} label={l}>{(id) => <input id={id} type={t} className={input} value={edit[k] ?? String(cur[k] ?? "")} onChange={(e) => setEdit((o) => ({ ...o, [k]: e.target.value }))} />}</Field>
              ))}
              <Field label="Admin notes" className="sm:col-span-2">{(id) => <textarea id={id} rows={3} className={input} value={edit.admin_notes ?? String(cur.admin_notes ?? "")} onChange={(e) => setEdit((o) => ({ ...o, admin_notes: e.target.value }))} />}</Field>
            </div>
            <div className="flex items-center gap-3"><button type="button" className={btnPrimary} disabled={!Object.keys(edit).length} onClick={saveAdmin}>Save</button>{msg && <span className={muted}>{msg}</span>}</div>
            <p className={cn("text-xs", muted)}>Consent {String(cur.consent_version ?? "—")} on {cur.consent_at ? fmtDateTime(String(cur.consent_at)) : "—"} · last updated {cur.updated_at ? fmtDateTime(String(cur.updated_at)) : "—"}</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}
