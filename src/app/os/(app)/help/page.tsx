"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, ChevronRight, Compass, PlayCircle, Search } from "lucide-react";
import { useViewer } from "@/components/os/apprentice-gate";
import { HandbookDocument } from "@/components/os/handbook";
import { useTour } from "@/components/os/tour/TourProvider";
import { useOsMe } from "@/components/os/OsProvider";
import { Empty, Loading, PageTitle, btn, btnPrimary, input, linkCls, muted, panel } from "@/components/os/ui";
import { HANDBOOK, handbookBySlug } from "@/content/os/handbook";
import { HELP_SECTIONS, searchArticles, visibleArticles, type HelpArticle } from "@/content/os/help";
import { divisionById } from "@/lib/os/org";
import { sopCodesFor } from "@/lib/os/apprenticeship";
import { TOURS } from "@/lib/os/tours";
import { cn } from "@/lib/utils";

// /os/help: the Help Center. Searchable; shows each person only the articles for their access level. The SOP Library
// lists the handbook SOPs and guides (an apprentice sees those for their division and general guides only).
export default function HelpPage() {
  const viewer = useViewer();
  const { me } = useOsMe();
  const search = useSearchParams();
  const router = useRouter();
  const { start, available } = useTour();
  const [q, setQ] = useState("");
  const [section, setSection] = useState("");
  const articles = useMemo(() => (viewer ? visibleArticles(viewer) : []), [viewer]);
  const apprenticeDivision = useApprenticeDivision(!!viewer?.apprentice);
  const sops = useMemo(() => HANDBOOK.filter((d) => {
    if (!["SOP", "Guide", "Workflow"].includes(d.kind) || d.slug === "division-workflow-report") return false;
    if (!viewer?.apprentice) return true;
    return !d.division || sopCodesFor(apprenticeDivision).includes(d.division);
  }), [viewer, apprenticeDivision]);
  if (!viewer) return <Loading />;

  const openA = search.get("a"), openSop = search.get("sop");
  const back = () => router.push("/os/help");
  if (openSop) {
    const doc = sops.find((d) => d.slug === openSop) ? handbookBySlug(openSop) : null;
    return (
      <div className="mx-auto max-w-4xl" data-testid="os-help-sop">
        <PageTitle title={doc?.title ?? "SOP"} description={doc?.summary} crumbs={[{ label: "Help Center", href: "/os/help" }]} />
        {doc ? <HandbookDocument doc={doc} /> : <Empty title="Not available" body="This document isn't in your SOP library." action={<button type="button" className={btn} onClick={back}>Help Center</button>} />}
      </div>
    );
  }
  const article = openA ? articles.find((a) => a.slug === openA) : null;
  if (openA) {
    return (
      <div className="mx-auto max-w-3xl" data-testid="os-help-article">
        <PageTitle title={article?.title ?? "Help"} description={article?.summary} crumbs={[{ label: "Help Center", href: "/os/help" }]} />
        {article ? <ArticleBody a={article} related={articles} onTour={(k) => start(k as never)} canTour={(k) => available.includes(k as never)} /> : <Empty title="Not available" body="This article isn't available for your access level." />}
      </div>
    );
  }

  const shown = searchArticles(articles, q).filter((a) => !section || a.section === section);
  const sopShown = sops.filter((d) => !q || `${d.title} ${d.summary}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div data-testid="os-help">
      <PageTitle title="Help Center" description={viewer.apprentice ? "Guides for your apprenticeship, the SOPs for your work and answers to common questions." : "Guides, tutorials, SOPs and answers for working in the Company OS."} />
      <div className={cn(panel, "mb-5 flex flex-wrap items-center gap-3 p-4")}>
        <Compass size={22} className="text-[#577E90]" aria-hidden="true" />
        <div className="min-w-0 flex-1"><p className="font-semibold">Guided tours</p><p className={cn("text-sm", muted)}>Walk through the real Company OS step by step. Progress is saved.</p></div>
        {available.map((k) => <button key={k} type="button" className={k === available[0] ? btnPrimary : btn} onClick={() => start(k)} data-testid={`os-help-tour-${k}`}><PlayCircle size={15} aria-hidden="true" />{TOURS[k].title}</button>)}
      </div>
      <label className="relative mb-3 block"><span className="sr-only">Search the Help Center</span>
        <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8593A3]" />
        <input className={cn(input, "pl-9")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: tasks, video, access, SOP…" data-testid="os-help-search" />
      </label>
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Help sections">
        {[{ key: "", label: "All" }, ...HELP_SECTIONS].filter((s) => !s.key || s.key === "sop" || articles.some((a) => a.section === s.key)).map((s) => (
          <button key={s.key} type="button" role="tab" aria-selected={section === s.key} onClick={() => setSection(s.key)}
            className={cn("rounded-full border px-3 py-1 text-sm", section === s.key ? "border-[#2F4157] bg-[#2F4157] text-white" : "border-[#DDE2E8] bg-white hover:border-[#577E90]")}>{s.label}</button>
        ))}
      </div>
      <div className="space-y-6">
        {HELP_SECTIONS.filter((s) => s.key !== "sop" && (!section || section === s.key)).map((s) => {
          const list = shown.filter((a) => a.section === s.key);
          if (!list.length) return null;
          return (
            <section key={s.key} id={s.key} aria-labelledby={`h-${s.key}`}>
              <h2 id={`h-${s.key}`} className="mb-2 text-sm font-semibold text-[#3A4B60]">{s.label}</h2>
              <ul className="grid gap-2 md:grid-cols-2">{list.map((a) => (
                <li key={a.slug}><Link href={`/os/help?a=${a.slug}`} className={cn(panel, "flex items-start gap-2 p-3 hover:border-[#577E90]")} data-testid="os-help-item">
                  <span className="min-w-0 flex-1"><span className="block font-medium">{a.title}</span><span className={cn("block text-sm", muted)}>{a.summary}</span></span><ChevronRight size={16} className="mt-1 text-[#8593A3]" aria-hidden="true" />
                </Link></li>
              ))}</ul>
            </section>
          );
        })}
        {(!section || section === "sop") && (
          <section id="sop" aria-labelledby="h-sop">
            <h2 id="h-sop" className="mb-2 text-sm font-semibold text-[#3A4B60]">SOP Library</h2>
            {sopShown.length ? (
              <ul className="grid gap-2 md:grid-cols-2" data-testid="os-help-sops">{sopShown.map((d) => (
                <li key={d.slug}><Link href={`/os/help?sop=${d.slug}`} className={cn(panel, "flex items-start gap-2 p-3 hover:border-[#577E90]")}>
                  <BookOpen size={16} className="mt-0.5 text-[#577E90]" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{d.title}</span><span className={cn("block text-xs", muted)}>{d.ref} · {d.division ? divisionCodeName(d.division) : "All divisions"} · {d.status}</span></span>
                </Link></li>
              ))}</ul>
            ) : <p className={cn("text-sm", muted)}>No SOPs match.</p>}
            {!viewer.apprentice && <p className={cn("mt-2 text-xs", muted)}>The full Handbook (department and division guides) is under <Link className={linkCls} href="/os/handbook">Handbook</Link>.</p>}
          </section>
        )}
        {!shown.length && !sopShown.length && <Empty title="Nothing found" body="Try other words, or ask your manager." />}
      </div>
      <p className={cn("mt-6 text-xs", muted)}>Signed in as {me.person.short_name || me.person.full_name}. Something missing or wrong in these guides? Tell the People division.</p>
    </div>
  );
}

function divisionCodeName(code: string) {
  const map: Record<string, string> = { OPS: "DIV-02", PAR: "DIV-06", PPL: "DIV-05", GRO: "DIV-03", MKT: "DIV-10", CRE: "DIV-04" };
  return divisionById(map[code])?.name ?? code;
}

function useApprenticeDivision(apprentice: boolean) {
  const { supabase } = useOsMe();
  const [d, setD] = useState<string | null>(null);
  useEffect(() => {
    if (!apprentice) return;
    supabase.rpc("os_my_apprenticeship").then(({ data }) => setD((data as { division_id?: string } | null)?.division_id ?? null));
  }, [apprentice, supabase]);
  return d;
}

function ArticleBody({ a, related, onTour, canTour }: { a: HelpArticle; related: HelpArticle[]; onTour: (k: string) => void; canTour: (k: string) => boolean }) {
  return (
    <div className={cn(panel, "space-y-3 p-5 text-sm leading-relaxed")}>
      {a.body?.map((p) => <p key={p}>{p}</p>)}
      {a.steps && <ol className="list-decimal space-y-1.5 pl-5">{a.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
      <div className="flex flex-wrap gap-2 pt-1">
        {a.tour && canTour(a.tour) && <button type="button" className={btnPrimary} onClick={() => onTour(a.tour!)} data-testid="os-help-article-tour"><PlayCircle size={15} aria-hidden="true" />Start the tour</button>}
        {a.links?.map((l) => <Link key={l.href} className={btn} href={l.href}>{l.label}</Link>)}
      </div>
      <p className={cn("border-t border-[#EEF1F5] pt-3 text-xs", muted)}>Related: {related.filter((x) => x.section === a.section && x.slug !== a.slug).slice(0, 3).map((x, i) => <span key={x.slug}>{i ? " · " : ""}<Link className={linkCls} href={`/os/help?a=${x.slug}`}>{x.title}</Link></span>)}</p>
    </div>
  );
}
