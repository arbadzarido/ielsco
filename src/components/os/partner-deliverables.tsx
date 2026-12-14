"use client";

// What each side promised in a partnership, who owns it, when it is due, and the proof it was delivered (bus-01 in the
// manager feedback matrix). "Delivered" needs a proof link; the database refuses it otherwise.
import { useState } from "react";
import { useOsMe } from "./OsProvider";
import { friendlyError, useDirectory, useQuery } from "./data";
import { Badge, ErrorLine, Select, btn, input, linkCls, muted, panel } from "./ui";
import { fmtDate, personLabel, todayJakarta } from "@/lib/os/meta";
import { cn } from "@/lib/utils";

type Row = { id: number; direction: string; deliverable: string; owner_person_id: string | null; due_date: string | null; status: string; proof_link: string | null; note: string | null; delivered_on: string | null };
const STATUS: { value: string; label: string }[] = [
  { value: "planned", label: "Planned" }, { value: "in_progress", label: "In progress" }, { value: "delivered", label: "Delivered" },
  { value: "late", label: "Late" }, { value: "cancelled", label: "Cancelled" },
];
const TONE: Record<string, "neutral" | "teal" | "green" | "red"> = { planned: "neutral", in_progress: "teal", delivered: "green", late: "red", cancelled: "neutral" };

export function PartnerDeliverables({ partnershipId, ownerId }: { partnershipId: string; ownerId: string | null }) {
  const { supabase } = useOsMe();
  const dir = useDirectory();
  const people = dir?.peopleById ?? new Map();
  const rows = useQuery<Row[]>((s) => s.from("os_partnership_deliverables").select("id, direction, deliverable, owner_person_id, due_date, status, proof_link, note, delivered_on").eq("partnership_id", partnershipId).order("due_date", { nullsFirst: false }), [partnershipId]);
  const [d, setD] = useState({ direction: "to_partner", deliverable: "", owner_person_id: ownerId ?? "", due_date: "" });
  const [err, setErr] = useState<string | null>(null);
  const today = todayJakarta();
  const add = async () => {
    setErr(null);
    const { error } = await supabase.from("os_partnership_deliverables").insert({ partnership_id: partnershipId, direction: d.direction, deliverable: d.deliverable.trim(), owner_person_id: d.owner_person_id || null, due_date: d.due_date || null });
    if (error) return setErr(friendlyError(error.message));
    setD({ ...d, deliverable: "", due_date: "" }); rows.reload();
  };
  const setStatus = async (r: Row, status: string) => {
    setErr(null);
    let proof = r.proof_link;
    if (status === "delivered" && !proof) {
      proof = window.prompt("Link to the proof it was delivered (https://…): a post, a file, an email or a photo folder")?.trim() || null;
      if (!proof) return;
    }
    const { error } = await supabase.from("os_partnership_deliverables").update({ status, proof_link: proof }).eq("id", r.id);
    if (error) setErr(friendlyError(error.message)); else rows.reload();
  };
  const people_ = (dir?.people ?? []).filter((p) => p.status !== "offboarded").map((p) => ({ value: p.id, label: p.short_name || p.full_name }));
  const group = (dirn: string) => (rows.data ?? []).filter((r) => r.direction === dirn);
  return (
    <section className={cn(panel, "p-3")} data-testid="os-partner-deliverables">
      <h3 className="text-sm font-semibold">Deliverables</h3>
      <p className={cn("text-xs", muted)}>What each side promised, with an owner, a date and proof once delivered. Keep this current through the partnership.</p>
      {[["to_partner", "We deliver to the partner"], ["from_partner", "The partner delivers to us"]].map(([k, label]) => (
        <div key={k} className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#66768A]">{label}</p>
          <ul className="mt-1 divide-y divide-[#EEF1F5] text-sm">
            {group(k).map((r) => {
              const late = r.due_date && r.due_date < today && ["planned", "in_progress"].includes(r.status);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                  <span className="min-w-0 flex-1">{r.deliverable}</span>
                  <span className={cn("text-xs", muted)}>{personLabel(people, r.owner_person_id, "No owner")}</span>
                  <span className={cn("text-xs tabular-nums", late ? "font-medium text-[#A12D2F]" : muted)}>{r.due_date ? `Due ${fmtDate(r.due_date)}` : "No date"}</span>
                  <Badge tone={late ? "red" : TONE[r.status] ?? "neutral"}>{late ? "Overdue" : STATUS.find((s) => s.value === r.status)?.label ?? r.status}</Badge>
                  {r.proof_link && <a className={cn(linkCls, "text-xs")} href={r.proof_link} target="_blank" rel="noopener noreferrer">Proof</a>}
                  <Select ariaLabel={`Status of ${r.deliverable}`} className="w-36" value={r.status} onChange={(v) => setStatus(r, v)} options={STATUS} />
                </li>
              );
            })}
            {!group(k).length && <li className={cn("py-1.5 text-xs", muted)}>None recorded.</li>}
          </ul>
        </div>
      ))}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[170px_1fr_160px_150px_auto]">
        <Select ariaLabel="Direction" value={d.direction} onChange={(v) => setD({ ...d, direction: v })} options={[{ value: "to_partner", label: "We deliver" }, { value: "from_partner", label: "Partner delivers" }]} />
        <input className={input} value={d.deliverable} onChange={(e) => setD({ ...d, deliverable: e.target.value })} placeholder="e.g. 2 Instagram posts, venue for 50 people" aria-label="Deliverable" />
        <Select ariaLabel="Owner" value={d.owner_person_id} onChange={(v) => setD({ ...d, owner_person_id: v })} options={people_} placeholder="Owner" />
        <input type="date" className={input} value={d.due_date} onChange={(e) => setD({ ...d, due_date: e.target.value })} aria-label="Due date" />
        <button type="button" className={btn} disabled={!d.deliverable.trim()} onClick={add} data-testid="os-deliverable-add">Add</button>
      </div>
      <ErrorLine message={rows.error ?? err} />
      {rows.loading && !rows.data && <p className={cn("text-xs", muted)}>Loading…</p>}
    </section>
  );
}
