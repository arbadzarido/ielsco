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
    </div>
  );
}
