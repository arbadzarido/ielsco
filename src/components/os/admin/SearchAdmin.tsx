"use client";

// Founders only (RLS and the RPCs refuse everyone else). How search is used, which searches find nothing, how much of
// Company OS is indexed, document reading status, and the alias list the query parser uses.

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cn } from "@/lib/utils";
import { TYPE_LABEL } from "@/lib/os/search";
import { Badge, ErrorLine, btn, btnPrimary, input, panel, ring } from "../ui";

type Insights = {
  searches: number; people: number; opened: number; median_ms: number | null; p95_ms: number | null;
  top: { query: string; n: number }[]; zero: { query: string; n: number }[];
  opened_types: Record<string, number>; index: Record<string, number>;
  documents: { total: number; with_file: number; indexed: number; metadata_only: number; failed: number; last_indexed: string | null };
};
type Alias = { id: number; term: string; expands_to: string[]; note: string | null };
type DocText = { document_id: string; status: string; reason: string | null; chars: number | null; extracted_at: string | null };

export function SearchAdmin({ supabase }: { supabase: SupabaseClient }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Insights | null>(null);
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [problems, setProblems] = useState<(DocText & { title?: string })[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [term, setTerm] = useState(""); const [exp, setExp] = useState("");

  const load = useCallback(async () => {
    const [i, a] = await Promise.all([
      supabase.rpc("os_search_insights", { p_days: days }),
      supabase.from("os_search_aliases").select("id, term, expands_to, note").order("term"),
    ]);
    if (i.error) { setErr(i.error.message); return; }
    setErr(null); setData(i.data as Insights); setAliases((a.data ?? []) as Alias[]);
  }, [supabase, days]);
  useEffect(() => { void load(); }, [load]);

  async function run(kind: "docs" | "rebuild") {
    setBusy(kind); setMsg(null);
    const res = await fetch("/os/api/search/index", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(kind === "rebuild" ? { rebuild: true } : { limit: 25 }) });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setMsg(body.error ?? "Something went wrong."); return; }
    setMsg(kind === "rebuild" ? `Index rebuilt: ${body.rebuilt} records.`
      : body.note ?? `Read ${body.checked} documents: ${body.indexed} indexed, ${body.metadataOnly} name and details only, ${body.failed} failed${body.remaining ? `, ${body.remaining} still waiting (run again)` : ""}.`);
    void load();
  }

  async function addAlias() {
    const t = term.trim().toLowerCase(); const list = exp.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!t || !list.length) return;
    const { error } = await supabase.from("os_search_aliases").insert({ term: t, expands_to: list.slice(0, 8) });
    if (error) { setMsg(error.message); return; }
    setTerm(""); setExp(""); void load();
  }
  async function removeAlias(id: number) { await supabase.from("os_search_aliases").delete().eq("id", id); void load(); }

  // Documents that could not be read are listed by the founders' own read of os_documents (RLS applies).
  async function loadProblems() {
    const { data: rows } = await supabase.rpc("os_search_doc_problems");
    setProblems((rows ?? []) as never);
  }

  return (
    <div className="space-y-5" data-testid="os-search-admin">
      <ErrorLine message={err} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-[#66768A]">Period
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={cn(input, "ml-2 inline-block min-h-9 w-auto py-1")}>
            <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
          </select>
        </label>
        <span className="flex-1" />
        <button type="button" className={btn} onClick={() => run("docs")} disabled={!!busy} data-testid="os-search-index-docs">{busy === "docs" ? "Reading documents…" : "Index documents now"}</button>
        <button type="button" className={btnPrimary} onClick={() => run("rebuild")} disabled={!!busy} data-testid="os-search-rebuild">{busy === "rebuild" ? "Rebuilding…" : "Rebuild search index"}</button>
      </div>
      {msg && <p className="rounded-lg bg-[#EEF4F8] px-3 py-2 text-sm text-[#1F2D3D]" role="status">{msg}</p>}

      {data && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Searches" value={data.searches} />
          <Stat label="People searching" value={data.people} />
          <Stat label="Results opened" value={data.opened} />
          <Stat label="Median time" value={data.median_ms != null ? `${data.median_ms} ms` : "–"} />
          <Stat label="95th percentile" value={data.p95_ms != null ? `${data.p95_ms} ms` : "–"} />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <List title="Most searched" rows={data.top} empty="No searches yet." />
          <List title="Searches that found nothing" rows={data.zero} empty="Every search found something." hint="Often a sign of a missing record, missing guide or a naming gap. Nothing is created automatically." />
        </div>
        <div className={cn(panel, "p-4")}>
          <h3 className="text-sm font-semibold text-[#1F2D3D]">What is indexed</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Object.entries(data.index).sort((a, b) => b[1] - a[1]).map(([k, n]) => <Badge key={k}>{TYPE_LABEL[k as keyof typeof TYPE_LABEL] ?? k}: {n}</Badge>)}
          </div>
          <h3 className="mt-4 text-sm font-semibold text-[#1F2D3D]">Text inside documents</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-[#3A4B60]">
            <li>Documents with a Drive file: {data.documents.with_file} of {data.documents.total}</li>
            <li>Searchable by the text inside: {data.documents.indexed}</li>
            <li>Name and details only (scanned, unsupported or over 15 MB): {data.documents.metadata_only}</li>
            <li>Could not be read: {data.documents.failed}</li>
            <li>Last read: {data.documents.last_indexed ? new Date(data.documents.last_indexed).toLocaleString("en-GB") : "not yet"}</li>
          </ul>
          <p className="mt-1 text-xs text-[#66768A]">Reads Google Docs, Sheets and Slides, PDF, DOCX, XLSX and PPTX. Files are never changed or copied. Runs nightly and when you press &ldquo;Index documents now&rdquo;.</p>
          {(data.documents.failed > 0 || data.documents.metadata_only > 0) && (
            <button type="button" onClick={loadProblems} className={cn("mt-2 text-sm font-medium text-[#2F4157] underline-offset-2 hover:underline", ring)}>Show documents searchable by name only</button>
          )}
          {problems.length > 0 && (
            <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-xs">
              {problems.map((p) => <li key={p.document_id} className="flex gap-2"><span className="font-mono text-[#66768A]">{p.document_id}</span><span className="min-w-0 flex-1 truncate">{p.title}</span><Badge tone={p.status === "failed" ? "red" : "neutral"}>{p.reason ?? p.status}</Badge></li>)}
            </ul>
          )}
        </div>
      </>}

      <div className={cn(panel, "p-4")}>
        <h3 className="text-sm font-semibold text-[#1F2D3D]">Aliases</h3>
        <p className="mt-1 text-xs text-[#66768A]">A search for the term also finds the words it stands for. Aliases widen matching only; they never merge records.</p>
        <ul className="mt-2 divide-y divide-[#EEF1F4]">
          {aliases.map((a) => (
            <li key={a.id} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="font-semibold text-[#1F2D3D]">{a.term}</span><span className="text-[#66768A]">→ {a.expands_to.join(", ")}</span>
              <span className="flex-1" />
              <button type="button" onClick={() => removeAlias(a.id)} className={cn("text-xs text-[#A12A2F] hover:underline", ring)}>Remove</button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Term, e.g. gif" className={cn(input, "w-40")} aria-label="Alias term" />
          <input value={exp} onChange={(e) => setExp(e.target.value)} placeholder="Stands for (comma separated)" className={cn(input, "min-w-0 flex-1")} aria-label="Alias expansions" />
          <button type="button" className={btn} onClick={addAlias}>Add alias</button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return <div className={cn(panel, "p-3")}><p className="text-xs text-[#66768A]">{label}</p><p className="mt-1 text-xl font-semibold text-[#1F2D3D]">{value}</p></div>;
}
function List({ title, rows, empty, hint }: { title: string; rows: { query: string; n: number }[]; empty: string; hint?: string }) {
  return (
    <div className={cn(panel, "p-4")}>
      <h3 className="text-sm font-semibold text-[#1F2D3D]">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-[#66768A]">{hint}</p>}
      {rows.length === 0 ? <p className="mt-2 text-sm text-[#66768A]">{empty}</p> : (
        <ol className="mt-2 space-y-1 text-sm">
          {rows.map((r) => <li key={r.query} className="flex justify-between gap-2"><span className="truncate text-[#1F2D3D]">{r.query}</span><span className="text-[#66768A]">{r.n}</span></li>)}
        </ol>
      )}
    </div>
  );
}
