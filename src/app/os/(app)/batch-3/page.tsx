"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Minus } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { useQuery } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Loading, PageTitle, RowList, Section, Select, Sheet, Stat, Tabs, btn, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { fmtDate, fmtDateTime } from "@/lib/os/meta";
import { QUESTIONS, SECTIONS } from "@/lib/batch3/questions";
import { ARRANGEMENTS, AVAILABILITY, INDUSTRIES, MATCH_STATUSES, OPPORTUNITIES, OPPORTUNITY_LABEL, type OpportunityKey } from "@/lib/batch3/career";
import { cn } from "@/lib/utils";

type Member = { id: string; full_name: string; email: string; division: string; role: string; position: string; status: string; exclusion_reason: string | null; notes: string | null };
type Feedback = { member_id: string; answers: Record<string, unknown>; version: number; submitted_at: string; updated_at: string };
type Career = Record<string, unknown> & { member_id: string; industries: string[]; roles: string[]; countries: string[]; locations: string[]; work_arrangements: string[];
  availability: string | null; comp_currency: string | null; comp_min: number | null; comp_max: number | null; comp_floor: number | null; comp_period: string | null;
  opportunity_interests: OpportunityKey[]; updated_at: string; consent_contact_at: string | null; consent_share_at: string | null; consent_gif_at: string | null; consent_consultation_at: string | null };
type Cert = { id: string; member_id: string; issued_on: string; issued_at: string; revoked_at: string | null };
type Li = { member_id: string; profile_url: string; role_text: string; contributions: string; projects: string | null; skills: string[]; achievements: string | null; status: string; founder_note: string | null; created_at: string; updated_at: string; decided_at: string | null; completed_at: string | null };
type Mail = { id: number; member_id: string; kind: string; to_email: string; sender: string; status: string; detail: string | null; sent_at: string | null; logged_at: string };
type Match = { id: string; member_id: string; category: OpportunityKey; title: string; status: string; note: string | null; updated_at: string };

const TABS = ["members", "feedback", "careers", "linkedin", "emails"] as const;
type Tab = (typeof TABS)[number];
const Yes = ({ on }: { on: boolean }) => (on ? <Check className="h-4 w-4 text-[#2E7D5B]" aria-label="Yes" /> : <Minus className="h-4 w-4 text-[#B8C2CF]" aria-label="No" />);

// /os/batch-3: closing IELSco Batch 3. Founders and site admins only (every table is RLS-private to them).
export default function Batch3Workspace() {
  const { me, supabase } = useOsMe();
  const params = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as Tab) : "members";
  const founder = me.person.org_role === "founder";

  const members = useQuery<Member[]>((s) => s.from("b3_members").select("id, full_name, email, division, role, position, status, exclusion_reason, notes").order("id"), []);
  const feedback = useQuery<Feedback[]>((s) => s.from("b3_feedback").select("*"), []);
  const careers = useQuery<Career[]>((s) => s.from("b3_career_prefs").select("*"), []);
  const certs = useQuery<Cert[]>((s) => s.from("b3_certificates").select("id, member_id, issued_on, issued_at, revoked_at"), []);
  const li = useQuery<Li[]>((s) => s.from("b3_linkedin_requests").select("*"), []);
  const mail = useQuery<Mail[]>((s) => s.from("b3_email_log").select("*").order("logged_at", { ascending: false }), []);
  const matches = useQuery<Match[]>((s) => s.from("b3_matches").select("*").order("created_at"), []);

  const by = <T extends { member_id: string }>(rows: T[] | null) => new Map((rows ?? []).map((r) => [r.member_id, r]));
  const fbBy = useMemo(() => by(feedback.data), [feedback.data]);
  const crBy = useMemo(() => by(careers.data), [careers.data]);
  const ceBy = useMemo(() => by(certs.data), [certs.data]);
  const liBy = useMemo(() => by(li.data), [li.data]);
  const sentBy = useMemo(() => new Map((mail.data ?? []).filter((m) => m.status === "sent" && m.kind === "closing").map((m) => [m.member_id, m])), [mail.data]);
  const matchCount = useMemo(() => { const m = new Map<string, number>(); for (const x of matches.data ?? []) m.set(x.member_id, (m.get(x.member_id) ?? 0) + 1); return m; }, [matches.data]);

  if (!founder && members.error) return <div><PageTitle title="Batch 3 closing" /><Empty title="Founders only" body="This workspace is private to the founders." /></div>;
  if (members.loading && !members.data) return <Loading />;
  const all = members.data ?? [];
  if (!all.length) return <div><PageTitle title="Batch 3 closing" /><Empty title="No roster loaded" body="The Batch 3 roster is loaded by a founder-run import. Nothing is visible to you here yet." /></div>;
  const eligible = all.filter((m) => m.status === "eligible");
  const excluded = all.filter((m) => m.status === "excluded");
  const count = (f: (m: Member) => boolean) => eligible.filter(f).length;
  const name = (id: string) => all.find((m) => m.id === id)?.full_name ?? id;

  return (
    <div>
      <PageTitle title="Batch 3 closing" description="Offboarding for IELSco Batch 3: closing emails, reflections, certificates, career preferences, LinkedIn requests and opportunity matching. Private to the founders." />
      <div className="mb-6 grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-8">
        <Stat label="Eligible" value={eligible.length} hint={`${excluded.length} excluded`} />
        <Stat label="Email sent" value={count((m) => sentBy.has(m.id))} />
        <Stat label="Feedback" value={count((m) => fbBy.has(m.id))} />
        <Stat label="Certificates" value={count((m) => ceBy.has(m.id))} />
        <Stat label="LinkedIn asked" value={count((m) => liBy.has(m.id) && liBy.get(m.id)!.status !== "withdrawn")} />
        <Stat label="Career opt-in" value={count((m) => crBy.has(m.id))} />
        <Stat label="Matches" value={(matches.data ?? []).filter((x) => eligible.some((m) => m.id === x.member_id)).length} />
        <Stat label="Email failed" value={(mail.data ?? []).filter((m) => m.status === "failed").length} tone={(mail.data ?? []).some((m) => m.status === "failed") ? "amber" : undefined} />
      </div>
      <Tabs label="Batch 3 sections" current={tab} hrefFor={(k) => `/os/batch-3?tab=${k}`} tabs={[
        { key: "members", label: "Members", count: all.length },
        { key: "feedback", label: "Feedback", count: feedback.data?.length ?? 0 },
        { key: "careers", label: "Alumni & Career Opportunities", count: careers.data?.length ?? 0 },
        { key: "linkedin", label: "LinkedIn requests", count: li.data?.length ?? 0 },
        { key: "emails", label: "Email log", count: mail.data?.length ?? 0 },
      ]} />
      {[members, feedback, careers, certs, li, mail, matches].map((q, i) => <ErrorLine key={i} message={q.error} />)}

      {tab === "members" && (
        <RowList rows={all} rowKey={(m) => m.id} testId="b3-members" columns={[
          { key: "name", label: "Member", primary: true, className: "w-[22%]", render: (m) => <span>{m.full_name}{m.status !== "eligible" && <Badge tone={m.status === "excluded" ? "red" : "neutral"} className="ml-2">{m.status === "excluded" ? `Excluded · ${m.exclusion_reason}` : m.status}</Badge>}</span> },
          { key: "role", label: "Division · role", className: "w-[22%]", render: (m) => <span className={muted}>{m.division} · {m.role}</span> },
          { key: "email", label: "Email", className: "w-[18%]", hideOnMobile: true, render: (m) => <span className="truncate text-xs">{m.email}</span> },
          { key: "sent", label: "Email", render: (m) => (m.status === "eligible" ? <span title={sentBy.get(m.id)?.sent_at ?? ""}><Yes on={sentBy.has(m.id)} /></span> : "—") },
          { key: "fb", label: "Feedback", render: (m) => <Yes on={fbBy.has(m.id)} /> },
          { key: "cert", label: "Certificate", render: (m) => (ceBy.has(m.id) ? <a className="font-mono text-xs underline" href={`/certificates/${ceBy.get(m.id)!.id}`} target="_blank" rel="noopener">{ceBy.get(m.id)!.id}</a> : <Yes on={false} />) },
          { key: "li", label: "LinkedIn", render: (m) => (liBy.has(m.id) ? <Badge>{liBy.get(m.id)!.status}</Badge> : <Yes on={false} />) },
          { key: "cr", label: "Career", render: (m) => <span className="flex items-center gap-1"><Yes on={crBy.has(m.id)} />{matchCount.get(m.id) ? <span className="text-xs">{matchCount.get(m.id)} match</span> : null}</span> },
        ]} />
      )}

      {tab === "feedback" && <FeedbackTab rows={feedback.data ?? []} name={name} members={all} />}
      {tab === "careers" && <CareersTab rows={careers.data ?? []} members={eligible} matches={matches.data ?? []} onChanged={matches.reload} supabase={supabase} />}
      {tab === "linkedin" && <LinkedInTab rows={li.data ?? []} name={name} onChanged={li.reload} supabase={supabase} />}
      {tab === "emails" && (
        <RowList rows={mail.data ?? []} rowKey={(m) => String(m.id)} empty={<Empty title="No emails logged yet" compact />} columns={[
          { key: "who", label: "Member", primary: true, render: (m) => name(m.member_id) },
          { key: "to", label: "To", render: (m) => <span className="text-xs">{m.to_email}</span> },
          { key: "status", label: "Status", render: (m) => <Badge tone={m.status === "sent" ? "green" : "red"}>{m.status}</Badge> },
          { key: "at", label: "Sent at (WIB)", render: (m) => fmtDateTime(m.sent_at ?? m.logged_at) },
          { key: "from", label: "From", hideOnMobile: true, render: (m) => <span className="text-xs">{m.sender}</span> },
          { key: "detail", label: "Detail", hideOnMobile: true, render: (m) => <span className="text-xs">{m.detail ?? "—"}</span> },
        ]} />
      )}
    </div>
  );
}

function answerText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  return Array.isArray(v) ? v.join(", ") : String(v);
}

function FeedbackTab({ rows, name, members }: { rows: Feedback[]; name: (id: string) => string; members: Member[] }) {
  const [open, setOpen] = useState<Feedback | null>(null);
  const avg = (id: string) => { const v = rows.map((r) => r.answers[id]).filter((x): x is number => typeof x === "number"); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "—"; };
  const nps = (() => { const v = rows.map((r) => r.answers.q17).filter((x): x is number => typeof x === "number"); if (!v.length) return "—"; const p = v.filter((x) => x >= 9).length, d = v.filter((x) => x <= 6).length; return String(Math.round(((p - d) / v.length) * 100)); })();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="Overall (1–5)" value={avg("q01")} />
        <Stat label="Clarity (1–5)" value={avg("q04")} />
        <Stat label="Support (1–5)" value={avg("q05")} />
        <Stat label="Change comms (1–5)" value={avg("q14")} />
        <Stat label="NPS" value={nps} hint={`${rows.length} answers`} />
      </div>
      <RowList rows={rows} rowKey={(r) => r.member_id} empty={<Empty title="No reflections yet" compact />} columns={[
        { key: "who", label: "Member", primary: true, render: (r) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(r)}>{name(r.member_id)}</button> },
        { key: "div", label: "Division", render: (r) => members.find((m) => m.id === r.member_id)?.division ?? "—" },
        { key: "o", label: "Overall", render: (r) => answerText(r.answers.q01) },
        { key: "n", label: "Recommend", render: (r) => answerText(r.answers.q17) },
        { key: "v", label: "Version", render: (r) => r.version },
        { key: "at", label: "Submitted", render: (r) => fmtDateTime(r.submitted_at) },
        { key: "u", label: "Last edit", hideOnMobile: true, render: (r) => (r.version > 1 ? fmtDateTime(r.updated_at) : "—") },
      ]} />
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `Reflection: ${name(open.member_id)}` : ""} wide>
        {open && SECTIONS.map((s) => (
          <div key={s.key} className="mb-5">
            <h3 className="mb-2 text-sm font-semibold">{s.key}. {s.title}</h3>
            <dl className="space-y-2.5 text-sm">
              {s.questions.map((q) => (
                <div key={q.id}><dt className="text-xs text-[#66768A]">{Number(q.id.slice(1))}. {q.label}</dt><dd className="whitespace-pre-wrap">{answerText(open.answers[q.id])}</dd></div>
              ))}
            </dl>
          </div>
        ))}
        {open && <p className="text-xs text-[#66768A]">Version {open.version} · first sent {fmtDateTime(open.submitted_at)} · {QUESTIONS.filter((q) => open.answers[q.id] !== undefined).length} of 20 answered</p>}
      </Sheet>
    </div>
  );
}

function CareersTab({ rows, members, matches, onChanged, supabase }: { rows: Career[]; members: Member[]; matches: Match[]; onChanged: () => void; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [f, setF] = useState({ industry: "", country: "", role: "", arrangement: "", availability: "", currency: "", maxFloor: "", opp: "" });
  const [open, setOpen] = useState<Career | null>(null);
  const countries = Array.from(new Set(rows.flatMap((r) => r.countries))).sort();
  const shown = rows.filter((r) => members.some((m) => m.id === r.member_id)).filter((r) =>
    (!f.industry || r.industries.includes(f.industry)) && (!f.country || r.countries.includes(f.country))
    && (!f.role || r.roles.some((x) => x.toLowerCase().includes(f.role.toLowerCase())))
    && (!f.arrangement || r.work_arrangements.includes(f.arrangement)) && (!f.availability || r.availability === f.availability)
    && (!f.currency || r.comp_currency === f.currency)
    && (!f.maxFloor || (r.comp_floor ?? r.comp_min ?? 0) <= Number(f.maxFloor))
    && (!f.opp || r.opportunity_interests.includes(f.opp as OpportunityKey)));
  const m = (id: string) => members.find((x) => x.id === id);
  const pay = (r: Career) => (r.comp_min == null && r.comp_max == null ? "—" : `${r.comp_currency ?? ""} ${r.comp_min ?? "?"}–${r.comp_max ?? "?"}/${r.comp_period ?? "month"}${r.comp_floor != null ? ` (min ${r.comp_floor})` : ""}`);
  return (
    <div className="space-y-4">
      <div className={cn(panel, "grid grid-cols-2 gap-2 p-3 md:grid-cols-4 lg:grid-cols-8")}>
        <Select ariaLabel="Industry" value={f.industry} onChange={(v) => setF({ ...f, industry: v })} placeholder="Any industry" options={INDUSTRIES} />
        <Select ariaLabel="Country" value={f.country} onChange={(v) => setF({ ...f, country: v })} placeholder="Any country" options={countries} />
        <input aria-label="Role contains" className={input} placeholder="Role contains…" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} />
        <Select ariaLabel="Arrangement" value={f.arrangement} onChange={(v) => setF({ ...f, arrangement: v })} placeholder="Any arrangement" options={ARRANGEMENTS} />
        <Select ariaLabel="Availability" value={f.availability} onChange={(v) => setF({ ...f, availability: v })} placeholder="Any availability" options={AVAILABILITY} />
        <Select ariaLabel="Currency" value={f.currency} onChange={(v) => setF({ ...f, currency: v })} placeholder="Any currency" options={Array.from(new Set(rows.map((r) => r.comp_currency).filter(Boolean) as string[]))} />
        <input aria-label="Expects at most" inputMode="decimal" className={input} placeholder="Min pay ≤ …" value={f.maxFloor} onChange={(e) => setF({ ...f, maxFloor: e.target.value.replace(/[^\d.]/g, "") })} />
        <Select ariaLabel="Opportunity type" value={f.opp} onChange={(v) => setF({ ...f, opp: v })} placeholder="Any opportunity" options={OPPORTUNITIES.map((o) => ({ value: o.key, label: o.title }))} />
      </div>
      <p className={cn("text-xs", muted)}>Preferences are not a promise to anyone. Ask the member before sharing their profile with a company unless they ticked &quot;share&quot;.</p>
      <RowList rows={shown} rowKey={(r) => r.member_id} empty={<Empty title="No one matches these filters" compact />} columns={[
        { key: "who", label: "Member", primary: true, className: "w-[18%]", render: (r) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(r)}>{m(r.member_id)?.full_name}</button> },
        { key: "ind", label: "Industries", render: (r) => <span className="text-xs">{r.industries.join(", ") || "—"}</span> },
        { key: "role", label: "Roles", render: (r) => <span className="text-xs">{r.roles.join(", ") || "—"}</span> },
        { key: "where", label: "Where", render: (r) => <span className="text-xs">{[...r.work_arrangements, ...r.countries].join(", ") || "—"}</span> },
        { key: "pay", label: "Pay", hideOnMobile: true, render: (r) => <span className="text-xs">{pay(r)}</span> },
        { key: "av", label: "Available", render: (r) => <span className="text-xs">{r.availability ?? "—"}</span> },
        { key: "opp", label: "Interested in", hideOnMobile: true, render: (r) => <span className="text-xs">{r.opportunity_interests.map((k) => OPPORTUNITY_LABEL[k]).join("; ") || "—"}</span> },
        { key: "c", label: "Consents", hideOnMobile: true, render: (r) => <span className="text-xs">{[r.consent_contact_at && "contact", r.consent_share_at && "share", r.consent_gif_at && "GIF", r.consent_consultation_at && "consult"].filter(Boolean).join(", ") || "none"}</span> },
        { key: "mt", label: "Matches", render: (r) => matches.filter((x) => x.member_id === r.member_id).length },
      ]} />
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `${m(open.member_id)?.full_name}: career preferences` : ""} wide>
        {open && <CareerDetail r={open} matches={matches.filter((x) => x.member_id === open.member_id)} onChanged={onChanged} supabase={supabase} />}
      </Sheet>
    </div>
  );
}

function CareerDetail({ r, matches, onChanged, supabase }: { r: Career; matches: Match[]; onChanged: () => void; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [form, setForm] = useState({ id: null as string | null, category: "internship" as OpportunityKey, title: "", status: "suggested", note: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows: [string, unknown][] = [
    ["Career path", r.career_path], ["Current status", r.current_status], ["Locations", r.locations], ["Relocate", r.relocation],
    ["Open to", [r.open_international && "International", r.open_apac && "APAC", r.open_europe && "Europe"].filter(Boolean)],
    ["Available from", r.available_from], ["Skills", r.skills], ["12-month goal", r.goal_short], ["3–5 year goal", r.goal_long],
    ["LinkedIn", r.linkedin_url], ["CV", r.cv_url], ["Portfolio", r.portfolio_url], ["Notes", r.notes],
    ["Consents", [r.consent_contact_at && `contact (${fmtDate(r.consent_contact_at)})`, r.consent_share_at && `share (${fmtDate(r.consent_share_at)})`, r.consent_gif_at && `GIF (${fmtDate(r.consent_gif_at)})`, r.consent_consultation_at && `consultation (${fmtDate(r.consent_consultation_at)})`].filter(Boolean)],
    ["Last updated", fmtDateTime(r.updated_at)],
  ];
  async function save() {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc("b3_admin_match", { p_id: form.id, p_member: r.member_id, p_category: form.category, p_title: form.title, p_status: form.status, p_note: form.note });
    setBusy(false);
    if (error) { setErr(error.message.includes("check") ? "Give the match a title of at least 2 characters." : "Couldn't save the match."); return; }
    setForm({ id: null, category: "internship", title: "", status: "suggested", note: "" });
    onChanged();
  }
  return (
    <div className="space-y-5 text-sm">
      <dl className="space-y-2">{rows.map(([k, v]) => <div key={k}><dt className="text-xs text-[#66768A]">{k}</dt><dd className="whitespace-pre-wrap break-words">{answerText(v)}</dd></div>)}</dl>
      <Section title="Opportunity matches">
        {matches.length ? (
          <ul className="space-y-2">{matches.map((x) => (
            <li key={x.id} className={cn(panel, "flex items-start justify-between gap-2 p-2.5")}>
              <span><span className="font-medium">{x.title}</span><span className="block text-xs text-[#66768A]">{OPPORTUNITY_LABEL[x.category]} · {x.status}{x.note ? ` · ${x.note}` : ""}</span></span>
              <button type="button" className={btn} onClick={() => setForm({ id: x.id, category: x.category, title: x.title, status: x.status, note: x.note ?? "" })}>Edit</button>
            </li>))}
          </ul>
        ) : <p className={muted}>No matches yet.</p>}
        <div className="mt-3 grid gap-2">
          <Select ariaLabel="Category" value={form.category} onChange={(v) => setForm({ ...form, category: v as OpportunityKey })} options={OPPORTUNITIES.map((o) => ({ value: o.key, label: o.title }))} />
          <input aria-label="Match title" className={input} placeholder="e.g. Remote marketing intern at partner company" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select ariaLabel="Status" value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={MATCH_STATUSES} />
          <input aria-label="Note" className={input} placeholder="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <ErrorLine message={err} />
          <button type="button" className={btnPrimary} disabled={busy || form.title.trim().length < 2} onClick={save}>{form.id ? "Update match" : "Add match"}</button>
        </div>
      </Section>
    </div>
  );
}

function LinkedInTab({ rows, name, onChanged, supabase }: { rows: Li[]; name: (id: string) => string; onChanged: () => void; supabase: ReturnType<typeof useOsMe>["supabase"] }) {
  const [open, setOpen] = useState<Li | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function set(status: string) {
    if (!open) return;
    setErr(null);
    const { error } = await supabase.rpc("b3_admin_linkedin", { p_member: open.member_id, p_status: status, p_note: note });
    if (error) { setErr("Couldn't update the request."); return; }
    setOpen(null); setNote(""); onChanged();
  }
  return (
    <div className="space-y-3">
      <p className={cn("text-xs", muted)}>Write and post recommendations yourself on LinkedIn. Nothing here writes or publishes for you: it only tracks requests.</p>
      <RowList rows={rows} rowKey={(r) => r.member_id} empty={<Empty title="No requests yet" compact />} columns={[
        { key: "who", label: "Member", primary: true, render: (r) => <button type="button" className="text-left font-medium hover:underline" onClick={() => { setOpen(r); setNote(r.founder_note ?? ""); }}>{name(r.member_id)}</button> },
        { key: "role", label: "Role", render: (r) => <span className="text-xs">{r.role_text}</span> },
        { key: "st", label: "Status", render: (r) => <Badge tone={r.status === "completed" ? "green" : r.status === "rejected" ? "red" : r.status === "approved" ? "blue" : "neutral"}>{r.status}</Badge> },
        { key: "at", label: "Requested", render: (r) => fmtDateTime(r.created_at) },
      ]} />
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `LinkedIn: ${name(open.member_id)}` : ""} wide
        footer={open && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={() => set("approved")}>Approve</button>
            <button type="button" className={btn} onClick={() => set("rejected")}>Reject</button>
            <button type="button" className={btn} onClick={() => set("completed")}>Mark completed</button>
          </div>
        )}>
        {open && (
          <div className="space-y-3 text-sm">
            <p><a className="underline" href={open.profile_url} target="_blank" rel="noopener noreferrer">{open.profile_url}</a></p>
            {([["Role", open.role_text], ["Contributions", open.contributions], ["Projects", open.projects], ["Skills", open.skills], ["Achievements", open.achievements]] as const).map(([k, v]) => (
              <div key={k}><p className="text-xs text-[#66768A]">{k}</p><p className="whitespace-pre-wrap">{answerText(v)}</p></div>
            ))}
            <p className="text-xs text-[#66768A]">Status {open.status}{open.decided_at ? ` · decided ${fmtDateTime(open.decided_at)}` : ""}{open.completed_at ? ` · completed ${fmtDateTime(open.completed_at)}` : ""}</p>
            <label className="block"><span className="text-xs text-[#66768A]">Private note (not shown to the member)</span><textarea className={cn(input, "mt-1")} rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <ErrorLine message={err} />
          </div>
        )}
      </Sheet>
    </div>
  );
}
