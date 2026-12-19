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
