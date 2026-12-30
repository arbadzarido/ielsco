"use client";

// Company OS universal search: a command palette opened from the sidebar, the phone top bar, Ctrl+K / Cmd+K or "/".
// Results come from public.os_search, which only returns records the signed-in person can already open; Help Center
// articles and handbook guides are matched here, in the browser, from the same lists the Help Center shows.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, BarChart3, BookOpen, Briefcase, CalendarDays, CheckSquare, ChevronDown, ChevronRight, ClipboardCheck, Clapperboard,
  Clock, CornerDownLeft, ExternalLink, FileText, Flag, FolderOpen, Handshake, Inbox, Layers, LifeBuoy, Loader2, Megaphone,
  MessageSquareQuote, ScrollText, Search, SlidersHorizontal, Target, User, UserPlus, Users, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useOs } from "../OsProvider";
import { useViewer } from "../apprentice-gate";
import { useRecruitmentAccess } from "../recruitment-access";
import { Badge, btn, input, ring } from "../ui";
import { HELP, visibleArticles, searchArticles } from "@/content/os/help";
import { HANDBOOK } from "@/content/os/handbook";
import {
  COMPANY_LABEL, FILE_TYPES, GROUPS, MATCHED_LABEL, STATE_LABEL, TYPE_LABEL, buildTsQuery, clearRecent, groupOf, highlight, loadRecent,
  parseQuery, saveRecent, snippetParts, timeRange, typesOf, type Chip, type Parsed, type SearchGroup, type SearchState, type SearchType,
} from "@/lib/os/search";

type Hit = {
  entity_type: SearchType; entity_id: string; title: string; subtitle: string | null; url: string; company_code: string | null;
  division_id: string | null; division_name: string | null; project_id: string | null; project_name: string | null;
  owner_person_id: string | null; owner_name: string | null; status: string | null; state: string | null; priority: string | null;
  due_date: string | null; when_at: string | null; file_type: string | null; updated_at: string | null; content_indexed: boolean;
  score: number; snippet: string | null; matched: string | null; total: number; capped: boolean;
};
type Related = { entity_type: string; entity_id: string; title: string; url: string; status: string | null; relation: string };
type HelpHit = { key: string; title: string; summary: string; href: string; kind: string };

const ICON: Record<string, typeof Search> = {
  task: CheckSquare, assignment: ClipboardCheck, report: ClipboardCheck, project: Briefcase, objective: Target, milestone: Flag,
  document: FileText, person: User, candidate: UserPlus, period_report: ScrollText, review: ScrollText, event: CalendarDays,
  meeting: Users, partnership: Handshake, request: Inbox, kpi: BarChart3, division: Layers, campaign: Megaphone, content: Clapperboard,
  agreement: ScrollText, letter: ScrollText, improvement: MessageSquareQuote, help: LifeBuoy, handbook: BookOpen, page: ArrowRight,
};
const PAGES: { label: string; href: string; words: string }[] = [
  { label: "Home", href: "/os", words: "home dashboard" }, { label: "My tasks", href: "/os/tasks?view=mine", words: "my tasks todo" },
  { label: "All tasks", href: "/os/tasks?view=all", words: "tasks" }, { label: "Assignments and reports", href: "/os/assignments", words: "assignments reports reviews" },
  { label: "Projects", href: "/os/projects", words: "projects" }, { label: "Calendar", href: "/os/calendar", words: "calendar meetings events" },
  { label: "Documents", href: "/os/documents", words: "documents files drive" }, { label: "Timeline", href: "/os/timeline", words: "timeline milestones" },
  { label: "My performance", href: "/os/performance", words: "performance scorecard" }, { label: "Company KPIs", href: "/os/kpis", words: "kpis metrics company" },
  { label: "People's Space", href: "/os/people-space", words: "people space hr" }, { label: "IELS FRAME", href: "/os/people-space/frame", words: "frame 360 review feedback evaluation okrs" },
  { label: "Monthly KPIs", href: "/os/people-space/kpis", words: "monthly kpis team targets" }, { label: "Coffee & Conversations", href: "/os/people-space/cc", words: "cc coffee 1on1 one on one" },
  { label: "Apprentice tracker", href: "/os/people-space/apprentice", words: "apprentice training attendance proof" }, { label: "Recruitment requests", href: "/os/people-space/recruitment-requests", words: "recruitment request hire manpower" },
  { label: "People", href: "/os/departments?tab=people", words: "people team directory org chart" },
  { label: "Reviews", href: "/os/reviews", words: "reviews performance" }, { label: "Partnerships", href: "/os/partnerships", words: "partnerships partners pipeline" },
  { label: "Content", href: "/os/content", words: "content posts" }, { label: "Campaigns", href: "/os/campaigns", words: "campaigns" },
  { label: "Departments & people", href: "/os/departments", words: "departments divisions" }, { label: "Handbook", href: "/os/handbook", words: "handbook sop guides" },
  { label: "Help Center", href: "/os/help", words: "help support tutorials faq" }, { label: "Requests", href: "/os/requests", words: "requests" },
  { label: "Manager feedback matrix", href: "/os/improvements", words: "feedback improvements matrix" }, { label: "GIF Summer 2027", href: "/os/gif", words: "gif global impact fellowship" },
];

// ── Opening the palette from anywhere ─────────────────────────────────────────────────────────────────────────────────
const Ctx = createContext<{ open: (q?: string) => void } | null>(null);
export const useSearchPalette = () => useContext(Ctx);

export function SearchProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; q: string }>({ open: false, q: "" });
  const open = useCallback((q = "") => setState({ open: true, q }), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setState((s) => ({ open: !s.open, q: "" })); return; }
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setState({ open: true, q: "" }); }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return (
    <Ctx.Provider value={{ open }}>
      {children}
      {state.open && <SearchPalette initialQuery={state.q} onClose={() => setState({ open: false, q: "" })} />}
    </Ctx.Provider>
  );
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function SearchButton({ collapsed }: { collapsed: boolean }) {
  const s = useSearchPalette();
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMac()), []);
  if (!s) return null;
  return (
    <button type="button" onClick={() => s.open()} data-testid="os-search-open" data-tour="search" title={collapsed ? "Search (Ctrl K)" : undefined}
      aria-label="Search Company OS" aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
      className={cn("flex min-h-10 w-full items-center gap-2 rounded-lg border border-[#E1E5EB] bg-white px-2.5 text-left text-sm text-[#66768A] shadow-sm hover:border-[#C9D1DB] hover:text-[#1F2D3D] md:min-h-9", ring, collapsed && "justify-center px-0")}>
      <Search size={16} aria-hidden="true" />
      {!collapsed && <>
        <span className="flex-1 truncate">Search…</span>
        <kbd className="rounded border border-[#E1E5EB] bg-[#F7F8FA] px-1.5 py-px font-sans text-[11px] text-[#66768A]">{mac ? "⌘" : "Ctrl"} K</kbd>
      </>}
    </button>
  );
}

export function SearchIconButton() {
  const s = useSearchPalette();
  if (!s) return null;
  return (
    <button type="button" onClick={() => s.open()} aria-label="Search Company OS" data-testid="os-search-open-mobile"
      className={cn("flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[#F0F2F5]", ring)}>
      <Search size={20} aria-hidden="true" />
    </button>
  );
}

// ── The palette ───────────────────────────────────────────────────────────────────────────────────────────────────────
type Filters = { company: string; division: string; owner: string; project: string; state: string; date: string; from: string; to: string; files: string; sort: string };
const NO_FILTERS: Filters = { company: "", division: "", owner: "", project: "", state: "", date: "", from: "", to: "", files: "", sort: "relevance" };
const PAGE = 20;

function todayJakarta() { return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); }
function dateLabel(s: string | null) {
  if (!s) return null;
  const d = new Date(s.length === 10 ? `${s}T00:00:00` : s);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function ago(s: string | null) {
  if (!s) return null;
  const days = Math.floor((Date.now() - new Date(s).getTime()) / 86400_000);
  if (days < 1) return "today"; if (days < 2) return "yesterday"; if (days < 30) return `${days} days ago`;
  return dateLabel(s);
}
const chipKey = (c: Chip) => `${c.kind}:${c.word}`;

function SearchPalette({ initialQuery, onClose }: { initialQuery: string; onClose: () => void }) {
  const { state, supabase } = useOs();
  const router = useRouter();
  const pathname = usePathname();
  const viewer = useViewer();
  const recruit = useRecruitmentAccess();
  const me = state.status === "ready" ? state.me : null;
  const personId = me?.person.id ?? "anon";
  const apprentice = me?.person.org_role === "apprentice";

  const [q, setQ] = useState(initialQuery);
  const [dq, setDq] = useState(initialQuery);
  const [group, setGroup] = useState<SearchGroup>("all");
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [total, setTotal] = useState(0);
  const [capped, setCapped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fellBack, setFellBack] = useState(false);
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [related, setRelated] = useState<Record<string, Related[] | "loading" | "error">>({});
  const [recent, setRecent] = useState<string[]>([]);
  const [lists, setLists] = useState<{ people: { id: string; full_name: string; short_name: string | null }[]; divisions: { id: string; code: string; name: string }[]; projects: { id: string; name: string }[]; aliases: { term: string; expands_to: string[] }[] }>({ people: [], divisions: [], projects: [], aliases: [] });
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);
  const lastLogged = useRef("");
  const today = useMemo(todayJakarta, []);

  // Lists for reading names in a query and for the filter menus. RLS decides what each person gets back.
  useEffect(() => {
    setRecent(loadRecent(personId));
    inputRef.current?.focus();
    let live = true;
    Promise.all([
      supabase.from("os_people").select("id, full_name, short_name").in("status", ["active", "onboarding"]).order("full_name").limit(500),
      supabase.from("os_divisions").select("id, code, name").eq("active", true).order("name"),
      supabase.from("os_projects").select("id, name").not("status", "in", "(Completed,Cancelled)").order("name").limit(300),
      supabase.from("os_search_aliases").select("term, expands_to").limit(300),
    ]).then(([p, d, pr, a]) => {
      if (!live) return;
      setLists({ people: (p.data ?? []) as never, divisions: (d.data ?? []) as never, projects: (pr.data ?? []) as never, aliases: (a.data ?? []) as never });
    });
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { live = false; document.body.style.overflow = prev; };
  }, [supabase, personId]);

  useEffect(() => { const t = setTimeout(() => setDq(q), 160); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setRemoved(new Set()); }, [dq]);

  const parsed: Parsed = useMemo(() => parseQuery(dq, { today, people: lists.people, divisions: lists.divisions, aliases: lists.aliases }), [dq, today, lists]);
  const chips = parsed.chips.filter((c) => !removed.has(chipKey(c)));
  // Words of a removed chip go back into the text search.
  const text = useMemo(() => [parsed.text, ...parsed.chips.filter((c) => removed.has(chipKey(c))).map((c) => c.word)].filter(Boolean).join(" ").trim(), [parsed, removed]);
  const chipGroup = chips.find((c): c is Extract<Chip, { kind: "group" }> => c.kind === "group")?.value;
  const effGroup: SearchGroup = group !== "all" ? group : chipGroup ?? "all";
  const hasFilter = chips.length > 0 || Object.entries(filters).some(([k, v]) => k !== "sort" && v);
  const helpOnly = effGroup === "help";

  const helpHits: HelpHit[] = useMemo(() => {
    const words = (parsed.help ? text : dq).trim();
    if (!words || !viewer) return [];
    const arts = searchArticles(visibleArticles({ apprentice: viewer.apprentice, manager: viewer.manager, admin: viewer.admin }, HELP), words)
      .map((a) => ({ key: `help:${a.slug}`, title: a.title, summary: a.summary, href: `/os/help?a=${a.slug}`, kind: "Help article" }));
    const lw = words.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const books = apprentice ? [] : HANDBOOK.filter((d) => {
      const hay = `${d.title} ${d.ref} ${d.kind} ${d.summary} ${d.division ?? ""} ${d.project ?? ""}`.toLowerCase();
      return lw.length > 0 && lw.every((w) => hay.includes(w));
    }).map((d) => ({ key: `handbook:${d.slug}`, title: d.title, summary: `${d.ref} · ${d.summary}`, href: `/os/handbook/${d.slug}`, kind: d.kind }));
    return [...arts, ...books].slice(0, helpOnly ? 30 : 5);
  }, [parsed.help, text, dq, viewer, apprentice, helpOnly]);

  const pageHits = useMemo(() => {
    const w = dq.trim().toLowerCase();
    if (w.length < 2 || hasFilter || apprentice) return [];
    return PAGES.filter((p) => p.label.toLowerCase().startsWith(w) || p.words.split(" ").some((x) => x.startsWith(w))).slice(0, 3);
  }, [dq, hasFilter, apprentice]);

  const args = useMemo(() => {
    const time = chips.find((c): c is Extract<Chip, { kind: "time" }> => c.kind === "time");
    const presetRange = filters.date && filters.date !== "custom" ? timeRange(filters.date, today) : null;
    const from = filters.date === "custom" ? filters.from : presetRange?.from ?? time?.from ?? "";
    const to = filters.date === "custom" ? (filters.to ? addDay(filters.to) : "") : presetRange?.to ?? time?.to ?? "";
    const state = (filters.state || chips.find((c): c is Extract<Chip, { kind: "state" }> => c.kind === "state")?.value) ?? null;
    const overdue = filters.state === "overdue" || (!filters.state && chips.some((c) => c.kind === "overdue"));
    const files = filters.files ? [filters.files] : chips.find((c): c is Extract<Chip, { kind: "file" }> => c.kind === "file")?.value ?? null;
    let types = typesOf(effGroup);
    if (!types && files) types = ["document"];
    if (!types && overdue) types = ["task", "assignment", "report", "milestone", "request"];
    return {
      p_q: text, p_tsq: parsed.looksLikeId ? null : buildTsq(text, parsed, removed, lists.aliases), p_types: types,
      p_company: filters.company || chips.find((c) => c.kind === "company")?.value as string || null,
      p_division: filters.division || chips.find((c) => c.kind === "division")?.value as string || null,
      p_project: filters.project || null,
      p_owner: filters.owner || chips.find((c) => c.kind === "owner")?.value as string || null,
      p_state: state === "overdue" ? null : state, p_overdue: overdue,
      p_from: from ? `${from}T00:00:00+07:00` : null, p_to: to ? `${to}T00:00:00+07:00` : null,
      p_file_types: files, p_sort: filters.sort,
    };
  }, [chips, filters, today, effGroup, text, parsed, removed, lists.aliases]);
  const argKey = JSON.stringify(args);
  const runnable = !helpOnly && (text.length > 0 || hasFilter || group !== "all");

  // Run the search. A query whose read filters find nothing is retried with its words only, and says so.
  useEffect(() => {
    if (!runnable) { setHits([]); setTotal(0); setCapped(false); setError(null); setLoading(false); setFellBack(false); return; }
    const id = ++reqId.current;
    setLoading(true); setError(null); setActive(0); setExpanded(null);
    const t0 = performance.now();
    const limit = effGroup === "all" ? 40 : PAGE;
    (async () => {
      let res = await supabase.rpc("os_search", { ...args, p_limit: limit, p_offset: 0 });
      let fb = false;
      if (!res.error && (res.data ?? []).length === 0 && chips.length > 0 && dq.trim()) {
        const words = dq.trim().toLowerCase().split(/\s+/);
        res = await supabase.rpc("os_search", { p_q: dq.trim(), p_tsq: buildTsQuery(words, { aliases: lists.aliases }) || null, p_types: typesOf(group), p_limit: limit, p_offset: 0, p_sort: filters.sort });
        fb = true;
      }
      if (id !== reqId.current) return;
      const ms = Math.round(performance.now() - t0);
      setLoading(false);
      if (res.error) { setError(res.error.message); setHits([]); return; }
      const rows = (res.data ?? []) as Hit[];
      setHits(rows); setTotal(rows[0]?.total ?? 0); setCapped(!!rows[0]?.capped); setFellBack(fb && rows.length > 0);
      // One analytics row per settled search: the normalised query, the categories and how many came back.
      const key = `${text}|${argKey}`;
      if (key !== lastLogged.current) {
        lastLogged.current = key;
        // supabase-js builders are lazy: .then() is what sends the request. Analytics never blocks or breaks search.
        supabase.rpc("os_search_log", { p_query: dq, p_types: args.p_types ?? [effGroup], p_count: rows[0]?.total ?? 0, p_ms: ms }).then(() => {}, () => {});
      }
    })();
  }, [argKey, runnable]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadMore() {
    setMoreLoading(true);
    const res = await supabase.rpc("os_search", { ...args, p_limit: PAGE, p_offset: hits.length });
    setMoreLoading(false);
    if (res.error) { setError(res.error.message); return; }
    const rows = (res.data ?? []) as Hit[];
    setHits((h) => [...h, ...rows]);
    if (rows[0]) { setTotal(rows[0].total); setCapped(rows[0].capped); }
  }

  // Everything that can be selected with the keyboard, in display order.
  const sections = useMemo(() => buildSections(hits, effGroup, helpHits, pageHits, parsed.help), [hits, effGroup, helpHits, pageHits, parsed.help]);
  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  useEffect(() => { if (active >= flat.length) setActive(Math.max(0, flat.length - 1)); }, [flat.length, active]);
  useEffect(() => { listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  const go = useCallback((href: string, newTab = false, hit?: { type: string; id: string; rank: number }) => {
    saveRecent(personId, dq);
    if (hit) supabase.rpc("os_search_log", { p_query: dq, p_types: [hit.type], p_count: total, p_ms: 0, p_opened_type: hit.type, p_opened_id: hit.id, p_rank: hit.rank }).then(() => {}, () => {});
    if (newTab) { window.open(href, "_blank", "noopener"); return; }
    onClose();
    if (href !== pathname) router.push(href);
  }, [personId, dq, supabase, total, onClose, router, pathname]);

  async function toggleRelated(h: Hit) {
    const k = `${h.entity_type}:${h.entity_id}`;
    if (expanded === k) { setExpanded(null); return; }
    setExpanded(k);
    if (related[k]) return;
    setRelated((r) => ({ ...r, [k]: "loading" }));
    const res = await supabase.rpc("os_search_related", { p_type: h.entity_type, p_id: h.entity_id });
    setRelated((r) => ({ ...r, [k]: res.error ? "error" : ((res.data ?? []) as Related[]) }));
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); if (showFilters) setShowFilters(false); else onClose(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); return; }
    const item = flat[active];
    if (e.key === "Enter" && item) { e.preventDefault(); go(item.href, e.ctrlKey || e.metaKey, item.hit ? { type: item.hit.entity_type, id: item.hit.entity_id, rank: active + 1 } : undefined); return; }
    if (e.key === "ArrowRight" && item?.hit && (e.target as HTMLInputElement).selectionStart === q.length) { e.preventDefault(); void toggleRelated(item.hit); }
  }

  const groupsShown = GROUPS.filter((g) => (g.key !== "recruitment" || (recruit && (recruit.team || recruit.assigned > 0))) && !(apprentice && ["people", "recruitment", "partnerships", "other"].includes(g.key)));
  const setF = (k: keyof Filters, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const filterCount = Object.entries(filters).filter(([k, v]) => k !== "sort" && k !== "from" && k !== "to" && v).length;
  const docsContext = effGroup === "documents" || effGroup === "all";
  const empty = !loading && !error && runnable && hits.length === 0 && helpHits.length === 0;
  const showHome = !runnable && !helpOnly && dq.trim() === "";

  return (
    <div className="fixed inset-0 z-[70]" role="presentation" data-testid="os-search">
      <button type="button" aria-label="Close search" className="absolute inset-0 bg-[#0F1B2A]/40 backdrop-blur-[1px]" onClick={onClose} tabIndex={-1} />
      <div role="dialog" aria-modal="true" aria-label="Search Company OS"
        className="absolute inset-0 flex flex-col overflow-hidden bg-white shadow-2xl sm:inset-x-4 sm:bottom-auto sm:top-[8vh] sm:mx-auto sm:max-h-[84vh] sm:max-w-3xl sm:rounded-2xl sm:border sm:border-[#E1E5EB]">
        {/* Query */}
        <div className="flex items-center gap-2 border-b border-[#E6E9EE] px-3 py-2 sm:px-4">
          <Search size={18} className="shrink-0 text-[#66768A]" aria-hidden="true" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} data-testid="os-search-input"
            role="combobox" aria-expanded={flat.length > 0} aria-controls="os-search-results" aria-autocomplete="list"
            aria-activedescendant={flat[active] ? `os-search-item-${active}` : undefined}
            placeholder="Search tasks, projects, documents, people, help…" autoComplete="off" spellCheck={false}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-[#1F2D3D] outline-none placeholder:text-[#8593A3]" />
          {loading && <Loader2 size={16} className="shrink-0 animate-spin text-[#8593A3]" aria-label="Searching" />}
          {q && <button type="button" onClick={() => { setQ(""); inputRef.current?.focus(); }} className={cn("rounded-md px-1.5 py-1 text-xs text-[#66768A] hover:bg-[#F0F2F5]", ring)}>Clear</button>}
          <button type="button" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} data-testid="os-search-filters-toggle"
            className={cn("relative flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-[#3A4B60] hover:bg-[#F0F2F5]", ring, showFilters && "bg-[#EDF0F4]")}>
            <SlidersHorizontal size={16} aria-hidden="true" /><span className="hidden sm:inline">Filters</span>
            {filterCount > 0 && <span className="ml-0.5 rounded-full bg-[#2F4157] px-1.5 text-[11px] font-semibold text-white">{filterCount}</span>}
          </button>
          <button type="button" onClick={onClose} aria-label="Close search" className={cn("flex h-9 w-9 items-center justify-center rounded-lg text-[#66768A] hover:bg-[#F0F2F5]", ring)}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Categories (wrap, never scroll sideways) */}
        <div className="flex flex-wrap gap-1.5 border-b border-[#EEF1F4] px-3 py-2 sm:px-4" role="tablist" aria-label="Category" data-testid="os-search-groups">
          {groupsShown.map((g) => (
            <button key={g.key} type="button" role="tab" aria-selected={effGroup === g.key} data-testid={`os-search-group-${g.key}`}
              onClick={() => { setGroup(g.key); if (chipGroup && g.key !== chipGroup) setRemoved((r) => new Set(r).add(chipKey(chips.find((c) => c.kind === "group")!))); inputRef.current?.focus(); }}
              className={cn("rounded-full border px-2.5 py-1 text-xs font-medium", ring,
                effGroup === g.key ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#E1E5EB] bg-white text-[#3A4B60] hover:border-[#C9D1DB]")}>
              {g.label}
            </button>
          ))}
        </div>

        {/* What the query was read as */}
        {(chips.length > 0 || parsed.alternatives.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EEF1F4] bg-[#FAFBFC] px-3 py-1.5 text-xs sm:px-4" data-testid="os-search-understood">
            {chips.length > 0 && <span className="text-[#66768A]">Searching</span>}
            {chips.map((c) => (
              <span key={chipKey(c)} className="inline-flex items-center gap-1 rounded-md border border-[#D6DEE7] bg-white px-1.5 py-0.5 text-[#1F2D3D]">
                {c.label}
                <button type="button" aria-label={`Remove ${c.label}`} onClick={() => setRemoved((r) => new Set(r).add(chipKey(c)))} className={cn("rounded text-[#66768A] hover:text-[#1F2D3D]", ring)}><X size={12} /></button>
              </span>
            ))}
            {parsed.alternatives.filter((a) => a !== effGroup).length > 0 && <>
              <span className="text-[#66768A]">{chips.length ? "· or look in" : "Look in"}</span>
              {parsed.alternatives.filter((a) => a !== effGroup).map((a) => (
                <button key={a} type="button" onClick={() => setGroup(a)} className={cn("rounded-md px-1.5 py-0.5 font-medium text-[#2F4157] underline-offset-2 hover:underline", ring)}>
                  {GROUPS.find((g) => g.key === a)?.label}
                </button>
              ))}
            </>}
          </div>
        )}

        {showFilters && (
          <div className="grid grid-cols-2 gap-2 border-b border-[#EEF1F4] px-3 py-3 sm:grid-cols-3 sm:px-4" data-testid="os-search-filter-panel">
            <FilterSelect label="Workspace" value={filters.company} onChange={(v) => setF("company", v)}
              options={Object.entries(COMPANY_LABEL).filter(([k]) => k === "HQ" || me?.companies.includes(k as never) || me?.isAdmin).map(([value, label]) => ({ value, label }))} />
            <FilterSelect label="Division" value={filters.division} onChange={(v) => setF("division", v)} options={lists.divisions.map((d) => ({ value: d.id, label: d.name }))} />
            <FilterSelect label="Project" value={filters.project} onChange={(v) => setF("project", v)} options={lists.projects.map((p) => ({ value: p.id, label: p.name }))} />
            <FilterSelect label="Owner or person" value={filters.owner} onChange={(v) => setF("owner", v)} options={lists.people.map((p) => ({ value: p.id, label: p.full_name }))} />
            <FilterSelect label="Status" value={filters.state} onChange={(v) => setF("state", v)}
              options={[...(Object.keys(STATE_LABEL) as SearchState[]).map((s) => ({ value: s, label: STATE_LABEL[s] })), { value: "overdue", label: "Overdue" }]} />
            <FilterSelect label="Date (deadline, event or update)" value={filters.date} onChange={(v) => setF("date", v)}
              options={[{ value: "today", label: "Today" }, { value: "this week", label: "This week" }, { value: "this month", label: "This month" }, { value: "last month", label: "Last month" }, { value: "custom", label: "Custom range…" }]} />
            {filters.date === "custom" && <>
              <label className="text-xs text-[#66768A]">From<input type="date" value={filters.from} onChange={(e) => setF("from", e.target.value)} className={cn(input, "mt-1 min-h-9 py-1")} /></label>
              <label className="text-xs text-[#66768A]">To<input type="date" value={filters.to} onChange={(e) => setF("to", e.target.value)} className={cn(input, "mt-1 min-h-9 py-1")} /></label>
            </>}
            {docsContext && <FilterSelect label="File type" value={filters.files} onChange={(v) => setF("files", v)} options={FILE_TYPES.map((f) => ({ value: f.key, label: f.label }))} />}
            <FilterSelect label="Sort" value={filters.sort} onChange={(v) => setF("sort", v || "relevance")} placeholderLabel={null}
              options={[{ value: "relevance", label: "Relevance" }, { value: "recent", label: "Most recent" }, { value: "alpha", label: "A to Z" }, { value: "deadline", label: "Deadline" }]} />
            <div className="col-span-full flex justify-end">
              <button type="button" onClick={() => setFilters(NO_FILTERS)} className={cn("text-xs font-medium text-[#2F4157] underline-offset-2 hover:underline", ring)}>Reset filters</button>
            </div>
          </div>
        )}

        {/* Results */}
        <div ref={listRef} id="os-search-results" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2 sm:px-3" data-testid="os-search-results">
          {showHome && <HomeSuggestions recent={recent} onPick={(s) => { setQ(s); inputRef.current?.focus(); }}
            onClear={() => { clearRecent(personId); setRecent([]); }} apprentice={!!apprentice} onQuick={(g, s) => { setGroup(g); setFilters({ ...NO_FILTERS, ...s }); }} />}
          {error && (
            <div className="m-2 rounded-lg border border-[#F1C9CA] bg-[#FDF3F3] p-3 text-sm text-[#8A1F24]" role="alert">
              Search failed: {error}. <button type="button" className="font-semibold underline" onClick={() => setFilters((f) => ({ ...f }))}>Try again</button>
            </div>
          )}
          {fellBack && <p className="px-2 pb-1 text-xs text-[#8A5A00]" data-testid="os-search-fellback">Nothing matched every filter, so these match your words only.</p>}
          {loading && hits.length === 0 && <Skeleton />}
          {empty && <NoResults hasFilters={hasFilter || group !== "all"} onBroaden={() => { setGroup("all"); setFilters(NO_FILTERS); setRemoved(new Set(parsed.chips.map(chipKey))); }} query={dq} />}
          {sections.map((s) => (
            <section key={s.key} aria-label={s.label} className="mb-2">
              <div className="flex items-center justify-between px-2 pb-1 pt-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8593A3]">{s.label}</h3>
                {s.more && <button type="button" onClick={() => setGroup(s.more!)} className={cn("text-xs font-medium text-[#2F4157] hover:underline", ring)}>Show all {s.label.toLowerCase()} →</button>}
              </div>
              <ul className="space-y-0.5">
                {s.items.map((it) => {
                  const idx = flat.indexOf(it);
                  return (
                    <li key={it.key} id={`os-search-item-${idx}`} role="option" aria-selected={idx === active} data-idx={idx} data-testid="os-search-result" data-type={it.hit?.entity_type ?? it.kind}
                      onMouseMove={() => idx !== active && setActive(idx)}>
                      {it.hit
                        ? <ResultRow hit={it.hit} active={idx === active} query={text || dq}
                            expanded={expanded === `${it.hit.entity_type}:${it.hit.entity_id}`} related={related[`${it.hit.entity_type}:${it.hit.entity_id}`]}
                            onOpen={(href, nt) => go(href, nt, { type: it.hit!.entity_type, id: it.hit!.entity_id, rank: idx + 1 })} onToggle={() => toggleRelated(it.hit!)} />
                        : <SimpleRow item={it} active={idx === active} query={dq} onOpen={(nt) => go(it.href, nt)} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {effGroup !== "all" && !helpOnly && hits.length > 0 && hits.length < total && (
            <div className="flex justify-center py-2">
              <button type="button" className={btn} onClick={loadMore} disabled={moreLoading} data-testid="os-search-more">{moreLoading ? "Loading…" : "Load more"}</button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E9EE] bg-[#FAFBFC] px-3 py-1.5 text-[11px] text-[#66768A] sm:px-4">
          <span data-testid="os-search-count" aria-live="polite">
            {runnable && !loading && !error ? (total === 0 ? "No results" : `${hits.length < total ? `Showing ${hits.length} of ` : ""}${total}${capped ? "+" : ""} result${total === 1 && !capped ? "" : "s"}`) : helpOnly ? `${helpHits.length} help result${helpHits.length === 1 ? "" : "s"}` : "Search only shows what you can already open."}
          </span>
          <span className="hidden items-center gap-3 sm:flex">
            <span><kbd className="font-sans">↑↓</kbd> move</span>
            <span><CornerDownLeft size={11} className="inline" /> open</span>
            <span><kbd className="font-sans">→</kbd> related</span>
            <span><kbd className="font-sans">Esc</kbd> close</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function addDay(d: string) { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); }
function buildTsq(text: string, parsed: Parsed, removed: Set<string>, aliases: { term: string; expands_to: string[] }[]) {
  // Removed chips put their words back; rebuild the full-text query from what is searched now.
  if (!removed.size) return parsed.tsq || null;
  return buildTsQuery(text.split(" ").filter(Boolean), { aliases }) || null;
}

type Item = { key: string; href: string; kind: string; hit?: Hit; title?: string; sub?: string };
type SectionT = { key: string; label: string; items: Item[]; more?: SearchGroup };

function buildSections(hits: Hit[], g: SearchGroup, help: HelpHit[], pages: { label: string; href: string }[], helpFirst: boolean): SectionT[] {
  const out: SectionT[] = [];
  const helpSection: SectionT | null = help.length ? { key: "help", label: "Help & SOPs", items: help.map((h) => ({ key: h.key, href: h.href, kind: h.key.startsWith("handbook") ? "handbook" : "help", title: h.title, sub: `${h.kind} · ${h.summary}` })), more: g === "help" ? undefined : "help" } : null;
  if (g === "help") return helpSection ? [helpSection] : [];
  if (pages.length) out.push({ key: "pages", label: "Go to", items: pages.map((p) => ({ key: `page:${p.href}`, href: p.href, kind: "page", title: p.label })) });
  if (helpFirst && helpSection) out.push(helpSection);
  const item = (h: Hit): Item => ({ key: `${h.entity_type}:${h.entity_id}`, href: h.url, kind: h.entity_type, hit: h });
  if (g !== "all") {
    if (hits.length) out.push({ key: g, label: GROUPS.find((x) => x.key === g)!.label, items: hits.map(item) });
  } else {
    const top = hits.slice(0, 4);
    if (top.length) out.push({ key: "top", label: "Top results", items: top.map(item) });
    const by = new Map<SearchGroup, Hit[]>();
    for (const h of hits.slice(4)) { const k = groupOf(h.entity_type); by.set(k, [...(by.get(k) ?? []), h]); }
    for (const grp of GROUPS) {
      const list = by.get(grp.key);
      if (!list?.length) continue;
      out.push({ key: grp.key, label: grp.label, items: list.slice(0, 5).map(item), more: list.length > 5 || hits.length >= 40 ? grp.key : undefined });
    }
  }
  if (!helpFirst && helpSection) out.push(helpSection);
  return out;
}

function Marked({ parts }: { parts: { text: string; hit: boolean }[] }) {
  return <>{parts.map((p, i) => (p.hit ? <mark key={i} className="rounded-sm bg-[#FFF1B8] px-0.5 text-inherit">{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}

const STATE_TONE: Record<string, "green" | "amber" | "red" | "neutral" | "blue"> = { open: "blue", blocked: "red", closed: "green", draft: "neutral" };

function ResultRow({ hit, active, query, expanded, related, onOpen, onToggle }: {
  hit: Hit; active: boolean; query: string; expanded: boolean; related: Related[] | "loading" | "error" | undefined;
  onOpen: (href: string, newTab: boolean) => void; onToggle: () => void;
}) {
  const Icon = ICON[hit.entity_type] ?? FileText;
  const overdue = hit.due_date && hit.due_date < todayJakarta() && ["open", "review", "blocked"].includes(hit.state ?? "");
  const meta = [TYPE_LABEL[hit.entity_type] ?? hit.entity_type, hit.company_code ? COMPANY_LABEL[hit.company_code] ?? hit.company_code : null, hit.division_name, hit.project_name && hit.entity_type !== "project" ? hit.project_name : null].filter(Boolean);
  const canRelate = ["project", "task", "assignment", "report", "person", "document", "partnership", "division"].includes(hit.entity_type);
  const fileLabel = hit.file_type ? FILE_TYPES.find((f) => f.key === hit.file_type)?.label : null;
  return (
    <div className={cn("rounded-lg border px-2.5 py-2", active ? "border-[#C9D6E3] bg-[#F3F6FA]" : "border-transparent")}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#EEF2F6] text-[#3A4B60]"><Icon size={15} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <a href={hit.url} onClick={(e) => { if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onOpen(hit.url, false); }}
            className={cn("block rounded text-sm font-semibold leading-snug text-[#1F2D3D] hover:underline", ring)} data-testid="os-search-result-link">
            {/^[A-Z]{2,5}-\d/.test(hit.entity_id) && <span className="mr-1.5 font-mono text-xs font-medium text-[#66768A]">{hit.entity_id}</span>}
            <Marked parts={highlight(hit.title, query)} />
          </a>
          <p className="mt-0.5 truncate text-xs text-[#66768A]">{meta.join(" · ")}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#3A4B60]">
            {hit.status && <Badge tone={STATE_TONE[hit.state ?? ""] ?? "neutral"}>{hit.status}</Badge>}
            {hit.priority && /^P[12]\b/.test(hit.priority) && hit.state !== "closed" && <Badge tone={hit.priority.startsWith("P1") ? "red" : "amber"}>{hit.priority}</Badge>}
            {hit.owner_name && hit.entity_type !== "person" && <span>Owner: {hit.owner_name}</span>}
            {hit.due_date && hit.entity_type !== "event" && <span className={cn(overdue && "font-semibold text-[#A12A2F]")}>{overdue ? "Overdue · " : "Due "}{dateLabel(hit.due_date)}</span>}
            {hit.entity_type === "event" && hit.when_at && <span>{dateLabel(hit.when_at)}</span>}
            {fileLabel && <span>{fileLabel}{hit.content_indexed ? "" : " · name and details only"}</span>}
            {hit.updated_at && <span className="text-[#8593A3]">Updated {ago(hit.updated_at)}</span>}
          </div>
          {hit.snippet && <p className="mt-1 line-clamp-2 text-xs text-[#3A4B60]" data-testid="os-search-snippet">… <Marked parts={snippetParts(hit.snippet)} /> …</p>}
          {hit.matched && hit.matched !== "title" && query.trim() && <p className="mt-0.5 text-[11px] text-[#8593A3]">Matched in {MATCHED_LABEL[hit.matched] ?? hit.matched}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {canRelate && (
            <button type="button" onClick={onToggle} aria-expanded={expanded} aria-label={`Show records related to ${hit.title}`} data-testid="os-search-related-toggle"
              className={cn("flex h-8 items-center gap-1 rounded-md px-1.5 text-xs text-[#3A4B60] hover:bg-[#E6EBF1]", ring)}>
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<span className="hidden sm:inline">Related</span>
            </button>
          )}
          <button type="button" onClick={() => onOpen(hit.url, false)} className={cn("hidden h-8 items-center rounded-md border border-[#E1E5EB] bg-white px-2 text-xs font-medium text-[#1F2D3D] hover:border-[#C9D1DB] sm:flex", ring)}
            aria-label={`Open ${hit.title}`}>Open</button>
        </div>
      </div>
      {expanded && <RelatedPanel hit={hit} related={related} onOpen={onOpen} />}
    </div>
  );
}

function RelatedPanel({ hit, related, onOpen }: { hit: Hit; related: Related[] | "loading" | "error" | undefined; onOpen: (href: string, nt: boolean) => void }) {
  const { supabase } = useOs();
  const [doc, setDoc] = useState<{ drive_url: string | null; drive_folder_id: string | null } | null>(null);
  useEffect(() => {
    if (hit.entity_type !== "document") return;
    void supabase.from("os_documents").select("drive_url, drive_folder_id").eq("id", hit.entity_id).maybeSingle().then(({ data }) => setDoc(data ?? null));
  }, [hit, supabase]);
  const quick: { label: string; href: string; external?: boolean; icon: typeof Search }[] = [];
  if (hit.project_id && hit.entity_type !== "project") quick.push({ label: "View project", href: `/os/projects/${hit.project_id}`, icon: Briefcase });
  if (hit.owner_person_id && hit.entity_type !== "person") quick.push({ label: "View owner", href: `/os/people/${hit.owner_person_id}`, icon: User });
  if (hit.entity_type === "project") quick.push({ label: "Milestones on the timeline", href: `/os/timeline?view=list&p=${hit.entity_id}`, icon: Flag });
  if (doc?.drive_url) quick.push({ label: "Open file in Drive", href: doc.drive_url, external: true, icon: ExternalLink });
  if (doc?.drive_folder_id) quick.push({ label: "Open folder", href: `https://drive.google.com/drive/folders/${doc.drive_folder_id}`, external: true, icon: FolderOpen });
  return (
    <div className="ml-9 mt-2 space-y-2 border-l-2 border-[#E1E7EE] pl-3" data-testid="os-search-related">
      {quick.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((a) => a.external
            ? <a key={a.label} href={a.href} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1 rounded-md border border-[#E1E5EB] bg-white px-2 py-1 text-xs font-medium text-[#1F2D3D] hover:border-[#C9D1DB]", ring)}><a.icon size={12} />{a.label}</a>
            : <button key={a.label} type="button" onClick={() => onOpen(a.href, false)} className={cn("inline-flex items-center gap-1 rounded-md border border-[#E1E5EB] bg-white px-2 py-1 text-xs font-medium text-[#1F2D3D] hover:border-[#C9D1DB]", ring)}><a.icon size={12} />{a.label}</button>)}
        </div>
      )}
      {related === "loading" && <p className="text-xs text-[#66768A]">Loading related records…</p>}
      {related === "error" && <p className="text-xs text-[#A12A2F]">Couldn&apos;t load related records.</p>}
      {Array.isArray(related) && related.length === 0 && <p className="text-xs text-[#66768A]">No linked records you can open.</p>}
      {Array.isArray(related) && related.length > 0 && (
        <ul className="space-y-0.5">
          {related.map((r) => {
            const I = ICON[r.entity_type] ?? FileText;
            return (
              <li key={`${r.entity_type}:${r.entity_id}:${r.relation}`}>
                <Link href={r.url} onClick={(e) => { e.preventDefault(); onOpen(r.url, e.ctrlKey || e.metaKey); }}
                  className={cn("flex items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-[#EEF2F6]", ring)}>
                  <I size={13} className="shrink-0 text-[#66768A]" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[#1F2D3D]"><span className="font-mono text-[#8593A3]">{/^[A-Z]{2,5}-\d/.test(r.entity_id) ? `${r.entity_id} ` : ""}</span>{r.title}</span>
                  <span className="shrink-0 text-[#8593A3]">{r.relation}{r.status ? ` · ${r.status}` : ""}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SimpleRow({ item, active, query, onOpen }: { item: Item; active: boolean; query: string; onOpen: (newTab: boolean) => void }) {
  const Icon = ICON[item.kind] ?? ArrowRight;
  return (
    <a href={item.href} onClick={(e) => { if (e.button !== 0 || e.ctrlKey || e.metaKey) return; e.preventDefault(); onOpen(false); }}
      className={cn("flex items-start gap-2.5 rounded-lg border px-2.5 py-2", ring, active ? "border-[#C9D6E3] bg-[#F3F6FA]" : "border-transparent")}>
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#EEF2F6] text-[#3A4B60]"><Icon size={15} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[#1F2D3D]"><Marked parts={highlight(item.title ?? "", query)} /></span>
        {item.sub && <span className="block truncate text-xs text-[#66768A]">{item.sub}</span>}
      </span>
    </a>
  );
}

function FilterSelect({ label, value, onChange, options, placeholderLabel = "Any" }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholderLabel?: string | null }) {
  return (
    <label className="min-w-0 text-xs text-[#66768A]">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(input, "mt-1 min-h-9 py-1 pr-7 text-sm")}>
        {placeholderLabel !== null && <option value="">{placeholderLabel}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function HomeSuggestions({ recent, onPick, onClear, onQuick, apprentice }: { recent: string[]; onPick: (s: string) => void; onClear: () => void; onQuick: (g: SearchGroup, f: Partial<Filters>) => void; apprentice: boolean }) {
  return (
    <div className="space-y-3 p-2" data-testid="os-search-home">
      {recent.length > 0 && (
        <div>
          <div className="flex items-center justify-between pb-1">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8593A3]">Recent searches</h3>
            <button type="button" onClick={onClear} className={cn("text-xs text-[#66768A] hover:underline", ring)}>Clear</button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((r) => (
              <button key={r} type="button" onClick={() => onPick(r)} className={cn("inline-flex items-center gap-1 rounded-full border border-[#E1E5EB] bg-white px-2.5 py-1 text-xs text-[#1F2D3D] hover:border-[#C9D1DB]", ring)}>
                <Clock size={12} className="text-[#8593A3]" aria-hidden="true" />{r}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <h3 className="pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#8593A3]">Quick filters</h3>
        <div className="flex flex-wrap gap-1.5">
          <Quick label="Overdue tasks" onClick={() => onQuick("tasks", { state: "overdue" })} />
          <Quick label="Blocked work" onClick={() => onQuick("all", { state: "blocked" })} />
          <Quick label="Due this week" onClick={() => onQuick("all", { date: "this week", state: "open", sort: "deadline" })} />
          {!apprentice && <Quick label="Documents updated this month" onClick={() => onQuick("documents", { date: "this month", sort: "recent" })} />}
          {!apprentice && <Quick label="Upcoming meetings" onClick={() => onQuick("calendar", { date: "this week", sort: "deadline" })} />}
        </div>
      </div>
      <p className="text-xs leading-relaxed text-[#66768A]">
        Try <Example onPick={onPick} text="overdue tasks" />, <Example onPick={onPick} text="GIF partnership" />, <Example onPick={onPick} text="TSK-0342" /> or <Example onPick={onPick} text="how to submit a report" />.
        Words like <em>tasks</em>, <em>overdue</em>, <em>this week</em>, <em>pdf</em> or a person&apos;s name become filters you can remove.
      </p>
    </div>
  );
}
const Quick = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={cn("rounded-full border border-[#E1E5EB] bg-white px-2.5 py-1 text-xs font-medium text-[#3A4B60] hover:border-[#C9D1DB]", ring)}>{label}</button>
);
const Example = ({ text, onPick }: { text: string; onPick: (s: string) => void }) => (
  <button type="button" onClick={() => onPick(text)} className={cn("font-medium text-[#2F4157] underline-offset-2 hover:underline", ring)}>{text}</button>
);

function Skeleton() {
  return (
    <div className="space-y-2 p-2" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex gap-2.5">
          <div className="h-7 w-7 animate-pulse rounded-md bg-[#EEF1F4]" />
          <div className="flex-1 space-y-1.5"><div className="h-3.5 w-2/3 animate-pulse rounded bg-[#EEF1F4]" /><div className="h-3 w-1/3 animate-pulse rounded bg-[#F3F5F8]" /></div>
        </div>
      ))}
    </div>
  );
}

function NoResults({ hasFilters, onBroaden, query }: { hasFilters: boolean; onBroaden: () => void; query: string }) {
  return (
    <div className="px-4 py-8 text-center" data-testid="os-search-empty">
      <p className="text-sm font-semibold text-[#1F2D3D]">No results{query.trim() ? <> for &ldquo;{query.trim()}&rdquo;</> : null}</p>
      <ul className="mx-auto mt-2 max-w-sm space-y-1 text-left text-xs text-[#66768A]">
        <li>· Check the spelling, or try a shorter or broader word.</li>
        <li>· Search by ID, for example TSK-0342 or DOC-0140.</li>
        {hasFilters && <li>· Remove a filter or category.</li>}
        <li>· Some records are private to their team; search only shows what you can open.</li>
      </ul>
      {hasFilters && <button type="button" onClick={onBroaden} className={cn(btn, "mt-3")}>Search everything instead</button>}
    </div>
  );
}
