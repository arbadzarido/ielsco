"use client";

import { useState } from "react";
import { useOsMe } from "@/components/os/OsProvider";
import { useQuery, friendlyError } from "@/components/os/data";
import { Badge, Empty, ErrorLine, Loading, PageTitle, Select, btn, btnDanger, btnPrimary, input, muted, panel } from "@/components/os/ui";
import { fmtDateTime } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Report = {
  id: string; created_at: string; status: "open" | "reviewing" | "actioned" | "dismissed"; context: string; context_id: string | null;
  reason: string; details: string | null; reporter: { id: string; display_name: string }; reported: { id: string; display_name: string };
  reported_open_reports: number; content: string | null; content_removed: boolean; circle_id: string | null; reviewed_at: string | null; review_note: string | null;
};

const CONTEXT: Record<string, string> = {
  profile: "Profile", request: "Connection request", message: "Private message", call: "Call", room: "Room", circle: "Circle post", circle_chat: "Circle chat",
};
const REASON: Record<string, string> = {
  harassment: "Harassment", spam: "Spam", inappropriate: "Inappropriate", fake_profile: "Fake profile", underage: "Under 18", safety: "Safety concern", other: "Other",
};
const STATUS_TONE = { open: "red", reviewing: "amber", actioned: "green", dismissed: "neutral" } as const;
const GROUP = new Set(["circle", "circle_chat"]);

// /os/community: reports members file from IELSco Connect and Circles. The database lets only the Founder and site
// admins read or act on them (os_community_reports / os_review_community_report). Private message text is never shown.
export default function CommunitySafetyPage() {
  const { supabase } = useOsMe();
  const [status, setStatus] = useState("open");
  const q = useQuery<Report[]>((s) => s.rpc("os_community_reports", { p_status: status }), [status]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const act = async (r: Report, next: Report["status"], remove = false) => {
    if (remove && !window.confirm("Remove this content for every member? The author can't undo this.")) return;
    setBusy(r.id); setErr(null);
    const { error } = await supabase.rpc("os_review_community_report", { p_id: r.id, p_status: next, p_note: notes[r.id] || null, p_remove_content: remove });
    if (error) setErr(friendlyError(error.message)); else q.reload();
    setBusy(null);
  };

  const denied = q.error && /permission/i.test(q.error);
  return (
    <div data-testid="os-community">
      <PageTitle title="Community safety" description="Reports from members about profiles, messages, rooms and Circles. Review each one, remove group content that breaks the guidelines, and record what you decided."
        actions={<Select ariaLabel="Show reports" value={status} onChange={setStatus} options={[{ value: "open", label: "Open" }, { value: "actioned", label: "Actioned" }, { value: "dismissed", label: "Dismissed" }, { value: "all", label: "All" }]} />} />
      <ErrorLine message={err} />
      {q.loading && !q.data ? <Loading /> : denied ? (
        <Empty title="Only the Founder and site admins can review reports" body="Reports contain personal information, so this list is restricted in the database." />
      ) : q.error ? <ErrorLine message={q.error} /> : !q.data?.length ? (
        <Empty title={status === "open" ? "No open reports" : "Nothing here"} body="When a member reports someone, it appears here with the context and reason." />
      ) : (
        <ul className="space-y-3">
          {q.data.map((r) => (
            <li key={r.id} className={cn(panel, "space-y-3 p-4")} data-testid="os-report">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS_TONE[r.status]}>{r.status === "reviewing" ? "Reviewing" : r.status[0].toUpperCase() + r.status.slice(1)}</Badge>
                <Badge tone="blue">{CONTEXT[r.context] ?? r.context}</Badge>
                <Badge tone="violet">{REASON[r.reason] ?? r.reason}</Badge>
                {r.reported_open_reports > 1 && <Badge tone="red">{r.reported_open_reports} open reports on this member</Badge>}
                <span className={cn("ml-auto text-xs", muted)}>{fmtDateTime(r.created_at)}</span>
              </div>
              <p className="text-sm"><span className="font-semibold">{r.reporter.display_name}</span> reported <span className="font-semibold">{r.reported.display_name}</span>{r.circle_id && <span className={muted}> in Circle {r.circle_id}</span>}</p>
              {r.details && <p className="rounded-lg bg-[#F5F7FA] px-3 py-2 text-sm"><span className={muted}>Reporter&apos;s note: </span>{r.details}</p>}
              {GROUP.has(r.context) ? (
                r.content != null ? (
                  <blockquote className={cn("border-l-2 border-[#DDE2E8] pl-3 text-sm", r.content_removed && "line-through opacity-60")}>{r.content}{r.content_removed && <span className="ml-2 text-xs not-italic">(removed)</span>}</blockquote>
                ) : <p className={cn("text-sm", muted)}>The reported content no longer exists or the report points at the whole Circle.</p>
              ) : <p className={cn("text-sm", muted)}>Private content is not shown here. Contact the reporter if you need more detail.</p>}
              {r.review_note && <p className="text-sm"><span className={muted}>Decision note: </span>{r.review_note}{r.reviewed_at && <span className={muted}> · {fmtDateTime(r.reviewed_at)}</span>}</p>}
              {(r.status === "open" || r.status === "reviewing") && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF1F5] pt-3">
                  <label className="sr-only" htmlFor={`note-${r.id}`}>Decision note</label>
                  <input id={`note-${r.id}`} className={cn(input, "min-w-[220px] flex-1")} maxLength={500} placeholder="Decision note (optional)" value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                  {r.status === "open" && <button type="button" className={btn} disabled={busy === r.id} onClick={() => act(r, "reviewing")}>Mark reviewing</button>}
                  {GROUP.has(r.context) && r.content != null && !r.content_removed && <button type="button" className={btnDanger} disabled={busy === r.id} onClick={() => act(r, "actioned", true)}>Remove content</button>}
                  <button type="button" className={btnPrimary} disabled={busy === r.id} onClick={() => act(r, "actioned")}>Actioned</button>
                  <button type="button" className={btn} disabled={busy === r.id} onClick={() => act(r, "dismissed")}>Dismiss</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!denied && <Roles />}
      {!denied && <ProgrammeCircles />}
      {!denied && <Channels />}
    </div>
  );
}

type Channel = { id: string; circle_id: string; circle_name: string; slug: string; name: string; topic: string | null; sort: number; status: "active" | "archived"; posts: number; chats: number };

// Circle channels (19 Dec 2026, PRJ-0042). Archiving hides a channel from members but keeps every post and message;
// nothing here deletes content. Each Circle's General channel can't be archived.
function Channels() {
  const { supabase } = useOsMe();
  const q = useQuery<Channel[]>((s) => s.rpc("os_circle_channels"), []);
  const [draft, setDraft] = useState<Record<string, Partial<Channel>>>({});
  const [adding, setAdding] = useState({ circle: "", name: "", topic: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const circles = [...new Map((q.data ?? []).map((c) => [c.circle_id, c.circle_name])).entries()];

  const save = async (id: string | null, circle: string, name: string, topic: string | null, sort: number, status: string) => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_save_circle_channel", { p_id: id, p_circle: circle, p_name: name, p_topic: topic || null, p_sort: sort, p_status: status });
    if (error) setErr(friendlyError(error.message)); else { setDraft({}); q.reload(); }
    setBusy(false);
  };

  if (q.loading && !q.data) return <Loading />;
  if (q.error) return null;
  return (
    <section className="mt-10 space-y-3" data-testid="os-channels">
      <h2 className="text-lg font-semibold">Circle channels</h2>
      <p className={cn("text-sm", muted)}>Channels organise each Circle&apos;s discussion and chat. Archive a channel to hide it from members; its posts and messages are kept.</p>
      <ErrorLine message={err} />
      {circles.map(([cid, cname]) => (
        <div key={cid} className={cn(panel, "p-4")}>
          <h3 className="mb-2 font-semibold">{cname}</h3>
          <ul className="divide-y divide-[#EEF1F5]">
            {(q.data ?? []).filter((c) => c.circle_id === cid).map((c) => {
              const d = { ...c, ...draft[c.id] };
              const dirty = !!draft[c.id];
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <input aria-label="Channel name" className={cn(input, "w-48")} value={d.name} maxLength={40} onChange={(e) => setDraft({ ...draft, [c.id]: { ...draft[c.id], name: e.target.value } })} />
                  <input aria-label="Topic" className={cn(input, "min-w-[200px] flex-1")} value={d.topic ?? ""} maxLength={200} placeholder="Topic" onChange={(e) => setDraft({ ...draft, [c.id]: { ...draft[c.id], topic: e.target.value } })} />
                  <input aria-label="Order" type="number" className={cn(input, "w-20")} value={d.sort} onChange={(e) => setDraft({ ...draft, [c.id]: { ...draft[c.id], sort: Number(e.target.value) } })} />
                  <span className={cn("text-xs", muted)}>{c.posts} posts · {c.chats} messages</span>
                  {c.status === "archived" && <Badge tone="neutral">Archived</Badge>}
                  {dirty && <button type="button" className={btnPrimary} disabled={busy || (d.name ?? "").trim().length < 2} onClick={() => save(c.id, cid, d.name!, d.topic ?? null, d.sort!, c.status)}>Save</button>}
                  {c.slug !== "general" && <button type="button" className={btn} disabled={busy} onClick={() => save(c.id, cid, c.name, c.topic, c.sort, c.status === "active" ? "archived" : "active")}>{c.status === "active" ? "Archive" : "Restore"}</button>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <form className={cn(panel, "flex flex-wrap items-end gap-2 p-4")} onSubmit={(e) => { e.preventDefault(); void save(null, adding.circle, adding.name, adding.topic, 10, "active").then(() => setAdding({ circle: "", name: "", topic: "" })); }}>
        <Select ariaLabel="Circle" value={adding.circle} onChange={(v) => setAdding({ ...adding, circle: v })} placeholder="Circle" options={circles.map(([value, label]) => ({ value, label }))} />
        <input aria-label="New channel name" className={cn(input, "w-48")} maxLength={40} placeholder="New channel name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
        <input aria-label="New channel topic" className={cn(input, "min-w-[200px] flex-1")} maxLength={200} placeholder="Topic (optional)" value={adding.topic} onChange={(e) => setAdding({ ...adding, topic: e.target.value })} />
        <button type="submit" className={btnPrimary} disabled={busy || !adding.circle || adding.name.trim().length < 2}>Add channel</button>
      </form>
    </section>
  );
}

type RoleDef = { code: string; title: string; description: string; authority: boolean; founder_only: boolean };
type Person = { id: string; display_name: string; avatar_url: string | null };
type RolesData = {
  roles: RoleDef[];
  holders: { id: string; user: Person; role_code: string; scope: string | null; note: string | null; granted_at: string; granted_by: string | null }[];
  history: { at: string; action: "grant" | "revoke"; role_code: string; scope: string | null; note: string | null; user: string; actor: string | null }[];
  membership_identity: { visible: boolean; names: { starter: string; pro: string } };
  can_grant_founder_only: boolean;
};

// Community roles (19 Dec 2026, PRJ-0042 Phase 2). People grant roles, never payments; every grant and revoke needs a
// note and is kept in the history. Founder-only roles and the membership identity switch are Founder-only in the database.
function Roles() {
  const { supabase } = useOsMe();
  const q = useQuery<RolesData>((s) => s.rpc("os_community_roles"), []);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [pick, setPick] = useState<Person | null>(null);
  const [role, setRole] = useState("");
  const [scope, setScope] = useState("");
  const [note, setNote] = useState("");
  const [names, setNames] = useState<{ starter: string; pro: string } | null>(null);

  const find = async (v: string) => {
    setSearch(v); setPick(null);
    if (v.trim().length < 2) { setFound([]); return; }
    const { data } = await supabase.rpc("os_community_member_search", { p_q: v });
    setFound((data as Person[]) ?? []);
  };
  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true); setErr(null);
    const { error } = await fn();
    if (error) setErr(friendlyError(error.message)); else q.reload();
    setBusy(false);
    return !error;
  };
  const grant = async () => {
    if (!pick || !role) return;
    if (await run(() => supabase.rpc("os_grant_community_role", { p_user: pick.id, p_role: role, p_scope: scope || null, p_note: note }))) {
      setPick(null); setSearch(""); setFound([]); setRole(""); setScope(""); setNote("");
    }
  };
  const revoke = async (id: string) => {
    const why = window.prompt("Why is this role being removed? (kept in the history)");
    if (!why) return;
    await run(() => supabase.rpc("os_revoke_community_role", { p_id: id, p_note: why }));
  };

  if (q.loading && !q.data) return <Loading />;
  if (q.error || !q.data) return null;
  const d = q.data;
  const title = (c: string) => d.roles.find((r) => r.code === c)?.title ?? c;
  const mi = names ?? d.membership_identity.names;
  return (
    <section className="mt-10 space-y-4" data-testid="os-roles">
      <h2 className="text-lg font-semibold">Community roles</h2>
      <p className={cn("text-sm", muted)}>Roles are given by people for what members do, never because someone paid. Each grant and removal needs a note and stays in the history. Roles show as labels; they don&apos;t give database permissions.</p>
      <ErrorLine message={err} />
      <div className={cn(panel, "space-y-3 p-4")}>
        <h3 className="font-semibold">Give a role</h3>
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[220px] flex-1">
            <input aria-label="Find a member" className={input} placeholder="Member name" value={pick ? pick.display_name : search} onChange={(e) => void find(e.target.value)} />
            {!pick && found.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full rounded-lg border border-[#DDE2E8] bg-white shadow">
                {found.map((f) => <li key={f.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-[#F5F7FA]" onClick={() => { setPick(f); setFound([]); }}>{f.display_name}</button></li>)}
              </ul>
            )}
          </div>
          <Select ariaLabel="Role" value={role} onChange={setRole} placeholder="Role" options={d.roles.filter((r) => !r.founder_only || d.can_grant_founder_only).map((r) => ({ value: r.code, label: r.title }))} />
          <input aria-label="Scope" className={cn(input, "w-44")} maxLength={80} placeholder="Scope (Circle, programme)" value={scope} onChange={(e) => setScope(e.target.value)} />
          <input aria-label="Note" className={cn(input, "min-w-[220px] flex-1")} maxLength={300} placeholder="Why (required)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className={btnPrimary} disabled={busy || !pick || !role || note.trim().length < 3} onClick={grant}>Give role</button>
        </div>
        {role && <p className={cn("text-xs", muted)}>{d.roles.find((r) => r.code === role)?.description}</p>}
      </div>
      <div className={cn(panel, "p-4")}>
        <h3 className="mb-2 font-semibold">Current role holders</h3>
        {d.holders.length === 0 ? <p className={cn("text-sm", muted)}>No roles given yet.</p> : (
          <ul className="divide-y divide-[#EEF1F5]">
            {d.holders.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-semibold">{h.user.display_name}</span>
                <Badge tone="blue">{title(h.role_code)}{h.scope ? ` · ${h.scope}` : ""}</Badge>
                <span className={muted}>{h.note} · {fmtDateTime(h.granted_at)}{h.granted_by ? ` by ${h.granted_by}` : ""}</span>
                {(!d.roles.find((r) => r.code === h.role_code)?.founder_only || d.can_grant_founder_only) && <button type="button" className={cn(btn, "ml-auto")} disabled={busy} onClick={() => revoke(h.id)}>Remove</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {d.history.length > 0 && (
        <details className={cn(panel, "p-4")}>
          <summary className="cursor-pointer font-semibold">Role history ({d.history.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {d.history.map((h, i) => <li key={i}><span className={muted}>{fmtDateTime(h.at)}</span> · {h.actor ?? "Someone"} {h.action === "grant" ? "gave" : "removed"} <b>{title(h.role_code)}</b>{h.scope ? ` (${h.scope})` : ""} {h.action === "grant" ? "to" : "from"} {h.user}{h.note ? ` — ${h.note}` : ""}</li>)}
          </ul>
        </details>
      )}
      <div className={cn(panel, "space-y-3 p-4")} data-testid="os-membership-identity">
        <h3 className="font-semibold">Membership identity <Badge tone={d.membership_identity.visible ? "green" : "neutral"}>{d.membership_identity.visible ? "On" : "Off"}</Badge></h3>
        <p className={cn("text-sm", muted)}>IELSco names for members with an active Elco plan, read live from Elco grants (expiry, refunds and cancellations apply automatically). Elco plan names are never shown. Members choose whether others see it. Decision D5 (OD-0031): switching this on records the names you approve.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm">Elco Starter →<input className={cn(input, "mt-1 w-44")} value={mi.starter} maxLength={30} disabled={!d.can_grant_founder_only} onChange={(e) => setNames({ ...mi, starter: e.target.value })} /></label>
          <label className="text-sm">Elco Pro →<input className={cn(input, "mt-1 w-44")} value={mi.pro} maxLength={30} disabled={!d.can_grant_founder_only} onChange={(e) => setNames({ ...mi, pro: e.target.value })} /></label>
          {d.can_grant_founder_only ? (
            <>
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => supabase.rpc("os_set_membership_identity", { p_visible: true, p_starter: mi.starter, p_pro: mi.pro }))}>{d.membership_identity.visible ? "Save names" : "Approve names and switch on"}</button>
              {d.membership_identity.visible && <button type="button" className={btn} disabled={busy} onClick={() => run(() => supabase.rpc("os_set_membership_identity", { p_visible: false, p_starter: mi.starter, p_pro: mi.pro }))}>Switch off</button>}
            </>
          ) : <span className={cn("text-sm", muted)}>Only the Founder can change this.</span>}
        </div>
      </div>
    </section>
  );
}

type ProgCircle = { id: string; name: string; programme: string; status: "active" | "archived"; members: number; posts: number };
const PROGRAMME_SOURCE: Record<string, string> = {
  gif: "confirmed GIF seats (withdrawn delegates lose access)",
  stepup: "paid or completed Step Up registrations",
  elcourse: "active Elcourse memberships (access ends with the period, refund or cancellation)",
};

// Programme Circles (PRJ-0042 Phase 3). Membership is read live from each programme's records; staff can read them
// for moderation. Created off; switching one on is the Founder's call (decision D8).
function ProgrammeCircles() {
  const { supabase } = useOsMe();
  const q = useQuery<{ can_switch: boolean; circles: ProgCircle[] }>((s) => s.rpc("os_programme_circles"), []);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (q.loading && !q.data) return <Loading />;
  if (q.error || !q.data) return null;
  const toggle = async (c: ProgCircle) => {
    if (c.status === "archived" && !window.confirm(`Switch on ${c.name}? Its ${c.members} eligible member${c.members === 1 ? "" : "s"} will see it in Community.`)) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_set_programme_circle", { p_circle: c.id, p_on: c.status === "archived" });
    if (error) setErr(friendlyError(error.message)); else q.reload();
    setBusy(false);
  };
  return (
    <section className="mt-10 space-y-4" data-testid="os-programme-circles">
      <h2 className="text-lg font-semibold">Programme Circles</h2>
      <p className={cn("text-sm", muted)}>Private Circles for each programme. Who belongs is read live from the programme&apos;s own records, so nobody is added or removed by hand. Official programme information stays in each programme&apos;s workspace. Decision D8 (OD-0034): only the Founder switches them on.</p>
      <ErrorLine message={err} />
      <ul className={cn(panel, "divide-y divide-[#EEF1F5]")}>
        {q.data.circles.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <span className="min-w-[200px] flex-1">
              <span className="block font-semibold">{c.name} <Badge tone={c.status === "active" ? "green" : "neutral"}>{c.status === "active" ? "On" : "Off"}</Badge></span>
              <span className={cn("block", muted)}>{c.members} eligible now, from {PROGRAMME_SOURCE[c.programme]} · {c.posts} post{c.posts === 1 ? "" : "s"}</span>
            </span>
            {q.data!.can_switch ? <button type="button" className={c.status === "active" ? btn : btnPrimary} disabled={busy} onClick={() => toggle(c)}>{c.status === "active" ? "Switch off" : "Switch on"}</button>
              : <span className={muted}>Founder only</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
