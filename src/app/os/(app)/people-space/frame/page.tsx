"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Circle, EyeOff } from "lucide-react";
import { useOsMe } from "@/components/os/OsProvider";
import { PeopleSpaceTabs, rpcError, usePeopleSide } from "@/components/os/peoples-space";
import { Badge, Empty, ErrorLine, Field, Loading, PageTitle, Section, Select, Sheet, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { todayJakarta } from "@/lib/os/meta";
import {
  FRAME_LETTERS, FRAME_SCALE, FRAME_STATEMENTS, RELATION_LABEL, frameOpen, frameProgress, frameReady, monthLabel, monthStart, shiftMonth, type FrameTarget,
} from "@/lib/os/peoples-space";
import { cn } from "@/lib/utils";

// /os/people-space/frame: IELS FRAME, the monthly anonymous 360 review. You see only the people you review this month
// (worked out from your division and reporting line) and what you wrote. Your own results are in My performance.
export default function FramePage() {
  const { supabase } = useOsMe();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const today = todayJakarta();
  const cur = today.slice(0, 7);
  const asked = params.get("m") ?? "";
  const month = /^\d{4}-\d{2}$/.test(asked) && frameOpen(asked, today) ? asked : cur;
  const [list, setList] = useState<FrameTarget[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<FrameTarget | null>(null);
  const peopleSide = usePeopleSide();

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("os_frame_my_list", { p_month: monthStart(month) });
    if (error) setErr(rpcError(error.message)); else setList((data as FrameTarget[]) ?? []);
  }, [supabase, month]);
  useEffect(() => { setList(null); load(); }, [load]);

  const prog = frameProgress(list ?? []);
  const groups = useMemo(() => (["manager", "report", "peer"] as const).map((r) => ({ r, rows: (list ?? []).filter((t) => t.relation === r) })).filter((g) => g.rows.length), [list]);

  return (
    <div className="pb-16">
      <PeopleSpaceTabs />
      <PageTitle title="IELS FRAME" description={<>Monthly 360 review for everyone at IELS, C-level included. {FRAME_LETTERS.map((l) => l.word).join(", ")}. Reviews are anonymous: nobody sees who wrote what.</>}
        actions={<Select ariaLabel="Month" value={month} onChange={(v) => router.replace(`${path}?m=${v}`, { scroll: false })} options={[cur, shiftMonth(cur, -1)].map((k) => ({ value: k, label: monthLabel(k) }))} className="w-44" />} />
      <div className={cn(panel, "mb-4 flex flex-wrap items-center gap-3 p-3 text-sm")} data-testid="os-frame-progress">
        <span className="font-semibold">{monthLabel(month)}</span>
        <span>{prog.done} of {prog.total} reviews done</span>
        <span className="h-2 w-40 overflow-hidden rounded bg-[#EEF1F5]"><span className="block h-full bg-[#2F4157]" style={{ width: `${prog.percent}%` }} /></span>
        {!prog.complete && <Badge tone="amber">Don&apos;t forget this month&apos;s FRAME</Badge>}
        {prog.complete && list && list.length > 0 && <Badge tone="green">All done</Badge>}
        <span className={cn("ml-auto flex items-center gap-1 text-xs", muted)}><EyeOff size={13} aria-hidden="true" />Results show only when at least two people have reviewed someone.</span>
      </div>
      <ErrorLine message={err} />
      {!list ? <Loading /> : !list.length ? <Empty title="Nobody to review this month" body="FRAME lists the people you work closely with: your manager, your team and your division. Ask People if this looks wrong." /> : (
        <div className="grid gap-5">
          {groups.map((g) => (
            <Section key={g.r} title={RELATION_LABEL[g.r]}>
              <ul className="divide-y divide-[#EEF1F5] rounded-xl border border-[#E6E9EE] bg-white">
                {g.rows.map((t) => (
                  <li key={t.subject}>
                    <button type="button" onClick={() => setOpen(t)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-[#F7F8FA]" data-testid={`os-frame-row-${t.subject}`}>
                      {t.submitted_at ? <CheckCircle2 size={17} className="text-[#2E7D4F]" aria-hidden="true" /> : <Circle size={17} className="text-[#A3AFBD]" aria-hidden="true" />}
                      <span className="flex-1 font-medium">{t.name}</span>
                      <span className={cn("text-xs", muted)}>{t.submitted_at ? "Done · edit" : "Review"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          ))}
        </div>
      )}
      <p className={cn("mt-4 text-sm", muted)}>What others wrote about you is in <Link className={linkCls} href="/os/performance?tab=frame">My performance → IELS FRAME</Link>.</p>
      {peopleSide && <Completion month={month} />}
      {open && <ReviewSheet month={month} t={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function ReviewSheet({ month, t, onClose, onSaved }: { month: string; t: FrameTarget; onClose: () => void; onSaved: () => void }) {
  const { supabase } = useOsMe();
  const [ratings, setRatings] = useState<Record<string, number>>(() => ({ ...(t.ratings ?? {}) } as Record<string, number>));
  const [strengths, setStrengths] = useState(t.strengths ?? "");
  const [improve, setImprove] = useState(t.improve ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("os_frame_submit", { p_month: monthStart(month), p_subject: t.subject, p_ratings: ratings, p_strengths: strengths, p_improve: improve });
    setBusy(false);
    if (error) setErr(rpcError(error.message)); else onSaved();
  };
  return (
    <Sheet open onClose={onClose} title={`FRAME · ${t.name}`}
      footer={<><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || !frameReady(ratings, strengths, improve)} onClick={save} data-testid="os-frame-submit">{busy ? "Saving…" : t.submitted_at ? "Update review" : "Send review"}</button></>}>
      <div className="space-y-4">
        <p className={cn("flex items-center gap-1.5 text-xs", muted)}><EyeOff size={13} aria-hidden="true" />Anonymous. {t.name} sees averages and comments from everyone together, never your name. Be specific and kind.</p>
        <ErrorLine message={err} />
        {FRAME_STATEMENTS.map((s) => (
          <fieldset key={s.key}>
            <legend className="text-sm font-medium">{s.label}</legend>
            <p className={cn("mb-1 text-xs", muted)}>{s.text}</p>
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={s.label}>
              {[1, 2, 3, 4, 5].map((v) => (
                <button key={v} type="button" role="radio" aria-checked={ratings[s.key] === v} onClick={() => setRatings({ ...ratings, [s.key]: v })}
                  className={cn("min-h-9 rounded-md border px-2.5 text-xs", ratings[s.key] === v ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white hover:bg-[#F7F8FA]")}>
                  {v} · {FRAME_SCALE[v]}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <Field label="What do they do well?">{(id) => <textarea id={id} rows={3} className={input} value={strengths} onChange={(e) => setStrengths(e.target.value)} maxLength={2000} />}</Field>
        <Field label="What could they do better, and how?">{(id) => <textarea id={id} rows={3} className={input} value={improve} onChange={(e) => setImprove(e.target.value)} maxLength={2000} />}</Field>
      </div>
    </Sheet>
  );
}

// Founders and People: who still owes reviews this month. Counts only, never answers.
function Completion({ month }: { month: string }) {
  const { supabase } = useOsMe();
  const [rows, setRows] = useState<{ person_id: string; name: string; org_role: string; owed: number; given: number; received: number }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(supabase.rpc("os_frame_completion", { p_month: monthStart(month) })).then(({ data, error }) => { if (!live) return; if (error) setErr(rpcError(error.message)); else setRows(data ?? []); });
    return () => { live = false; };
  }, [supabase, month]);
  const behind = (rows ?? []).filter((r) => r.given < r.owed);
  return (
    <Section title="Completion (founders and People)" className="mt-6">
      <ErrorLine message={err} />
      {!rows ? <Loading /> : (
        <>
          <p className={cn("mb-2 text-sm", muted)}>{rows.length - behind.length} of {rows.length} people have finished. Counts only: answers stay anonymous.</p>
          <div className="overflow-x-auto rounded-xl border border-[#E6E9EE] bg-white">
            <table className="w-full text-[13px]" data-testid="os-frame-completion">
              <thead><tr>{["Person", "Given", "Received"].map((h) => <th key={h} className="border-b border-[#DDE2E8] bg-[#F7F8FA] px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-[#66768A]">{h}</th>)}</tr></thead>
              <tbody>{[...behind, ...rows.filter((r) => r.given >= r.owed)].map((r) => (
                <tr key={r.person_id}><td className="border-b border-[#EEF1F5] px-2.5 py-1.5">{r.name}</td>
                  <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 tabular-nums">{r.given} / {r.owed} {r.given < r.owed && <Badge tone="amber">Not done</Badge>}</td>
                  <td className="border-b border-[#EEF1F5] px-2.5 py-1.5 tabular-nums">{r.received}</td></tr>))}</tbody>
            </table>
          </div>
        </>
      )}
    </Section>
  );
}
