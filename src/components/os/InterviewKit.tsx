"use client";

import { useMemo, useState } from "react";
import { Badge, Section, Select, linkCls, muted, panel } from "@/components/os/ui";
import { MAX_GROUP, SESSION_MINUTES } from "@/lib/os/interview-scheduling";
import { GENERAL_QUESTIONS, ROLES, RUBRIC, SESSION_PLAN, VIDEO_ROLE_QUESTIONS, VIDEO_SECTIONS } from "@/lib/os/interview-bank";
import { cn } from "@/lib/utils";

// The interview kit managers use in every session: the 45-minute plan, the rules, the question banks, the case cards,
// the rubric and the video alternative. The same content is in the manager PDF guide. A division and role filter sits
// at the top so a manager sees their role's questions and case cards straight away instead of scrolling past every
// other role; the choice is kept in the URL (?division=&role=) so a link opens the same view.
export function InterviewKit({ roles, divName, initialDivision, initialRole }: { roles: typeof ROLES; divName: (id: string | null) => string; initialDivision: string | null; initialRole: string | null }) {
  const divisions = useMemo(() => [...new Set(roles.map((r) => r.division))], [roles]);
  const startRole = roles.find((r) => r.key === initialRole);
  const [division, setDivision] = useState<string>(startRole?.division ?? (initialDivision && divisions.includes(initialDivision as never) ? initialDivision : divisions.length === 1 ? divisions[0] : ""));
  const [role, setRole] = useState<string>(startRole?.key ?? "");
  const divisionRoles = division ? roles.filter((r) => r.division === division) : roles;
  const shown = role ? divisionRoles.filter((r) => r.key === role) : divisionRoles;
  const sync = (d: string, r: string) => {
    const u = new URL(window.location.href);
    if (d) u.searchParams.set("division", d); else u.searchParams.delete("division");
    if (r) u.searchParams.set("role", r); else u.searchParams.delete("role");
    window.history.replaceState(window.history.state, "", u.toString());
  };
  const pickDivision = (d: string) => { setDivision(d); setRole(""); sync(d, ""); };
  const pickRole = (r: string) => { setRole(r); sync(division, r); };
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1.5 text-sm", on ? "border-[#2F4858] bg-[#2F4858] text-white" : "border-[#DDE2E8] bg-white text-[#1F2D3D] hover:border-[#577E90]");
  const jumps: [string, string][] = [["kit-roles", "Role questions & cases"], ["kit-plan", "Session plan"], ["kit-rules", "Rules"], ["kit-general", "General questions"], ["kit-rubric", "Rubric"], ["kit-video", "Video interview"]];
  return (
    <div className="space-y-6" data-testid="os-interview-kit">
      <div className={cn(panel, "space-y-3 p-3 shadow-sm md:sticky md:top-14 md:z-10 lg:top-0")} data-testid="os-kit-filter">
        <div className="flex flex-col gap-3 md:flex-row md:items-start">
          {divisions.length > 1 && (
            <label className="text-xs font-medium text-[#3A4B60] md:w-60 md:shrink-0">Division
              <Select className="mt-1" value={division} onChange={pickDivision} placeholder="All divisions" ariaLabel="Filter by division" options={divisions.map((d) => ({ value: d, label: divName(d) === "—" ? d : divName(d) }))} />
            </label>
          )}
          <div className="min-w-0 flex-1">
            <span className="text-xs font-medium text-[#3A4B60]">Role{division && divisions.length > 1 ? ` in ${divName(division)}` : ""}</span>
            <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Filter by role">
              <button type="button" className={chip(!role)} aria-pressed={!role} onClick={() => pickRole("")}>All roles</button>
              {divisionRoles.map((r) => <button key={r.key} type="button" className={chip(role === r.key)} aria-pressed={role === r.key} onClick={() => pickRole(r.key)} data-testid={`os-kit-role-${r.key}`}>{r.title}</button>)}
            </div>
          </div>
        </div>
        <nav aria-label="Jump to" className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{jumps.map(([id, label]) => <a key={id} href={`#${id}`} className={linkCls}>{label}</a>)}</nav>
      </div>
      <div id="kit-roles" className="scroll-mt-40 space-y-6">
        {shown.map((r) => (
          <Section key={r.key} title={<>{r.title} <span className={cn("font-normal", muted)}>· {divName(r.division) === "—" ? r.division : divName(r.division)}</span></>} id={`role-${r.key}`}>
            <p className={cn("mb-2 text-sm", muted)}>{r.summary}</p>
            <ol className="list-decimal space-y-2 pl-5 text-sm">{r.questions.map((q) => <li key={q.text}><Badge tone="neutral">{q.area}</Badge> {q.text}<span className={cn("block text-xs", muted)}>Look for: {q.look}</span></li>)}</ol>
            <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-[#66768A]">Case cards (one per candidate)</h3>
            <ul className="mt-1 grid gap-2 md:grid-cols-2">{r.cases.map((c, i) => <li key={c} className={cn(panel, "p-2.5 text-sm")}><span className="font-semibold">Case {String.fromCharCode(65 + i)}.</span> {c}</li>)}</ul>
            {VIDEO_ROLE_QUESTIONS[r.key] && <p className="mt-3 text-sm"><span className="text-xs font-semibold uppercase tracking-wide text-[#66768A]">Video interview role question:</span> {VIDEO_ROLE_QUESTIONS[r.key]}</p>}
          </Section>
        ))}
      </div>
      <Section title={`${SESSION_MINUTES}-minute group session (max ${MAX_GROUP} candidates)`} id="kit-plan" className="scroll-mt-40">
        <ol className="space-y-1.5 text-sm">{SESSION_PLAN.map(([t, a, d]) => <li key={t} className="grid gap-1 sm:grid-cols-[110px_200px_1fr]"><span className="font-mono text-xs text-[#3A4B60]">{t}</span><span className="font-medium">{a}</span><span className={muted}>{d}</span></li>)}</ol>
      </Section>
      <Section title="Rules (read them out at the start)" id="kit-rules" className="scroll-mt-40">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>60 seconds per answer</b>, with a visible timer. At 60 seconds: &ldquo;Thank you. I&apos;ll have to stop you there so we can give everyone equal time.&rdquo;</li>
          <li><b>No follow-up questions, hints or coaching.</b> Incomplete answers are noted in the evaluation.</li>
          <li><b>Equal opportunity:</b> same number of questions, comparable difficulty, a question about each person&apos;s allocated role.</li>
          <li><b>Individual case cards:</b> every candidate gets their own case; nobody answers someone else&apos;s.</li>
          <li><b>No public evaluation:</b> never say who did better; evaluate privately on the candidate page within 24 hours.</li>
          <li>Candidates: on time, real name in Zoom, microphone muted when not speaking, camera on if possible. Technical problems are never held against them: note it and arrange a fair alternative.</li>
        </ul>
      </Section>
      <Section title="General questions (all roles)" id="kit-general" className="scroll-mt-40">
        <ul className="space-y-2 text-sm">{GENERAL_QUESTIONS.map((q) => <li key={q.text}><Badge tone="neutral">{q.area}</Badge> {q.text}<span className={cn("block text-xs", muted)}>Look for: {q.look}</span></li>)}</ul>
      </Section>
      <Section title="Scoring rubric (1–5 per criterion)" id="kit-rubric" className="scroll-mt-40">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className={cn("text-left text-xs", muted)}><th className="py-2 pr-3">Criterion</th><th className="pr-3">Weight</th><th className="pr-3">1</th><th className="pr-3">3</th><th>5</th></tr></thead>
            <tbody>{RUBRIC.map((c) => <tr key={c.key} className="border-t border-[#EEF1F5] align-top"><td className="py-2 pr-3 font-medium">{c.label}</td><td className="pr-3">{c.weight}%</td><td className="pr-3">{c.one}</td><td className="pr-3">{c.three}</td><td>{c.five}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={cn("mt-2 text-xs", muted)}>Judge potential and learning ability, not years of experience or polish of English: is their communication enough for the role?</p>
      </Section>
      <Section title="Video interview (equal format, up to 7 minutes)" id="kit-video" className="scroll-mt-40">
        <ol className="list-decimal space-y-1 pl-5 text-sm">{VIDEO_SECTIONS.map((v) => <li key={v.n}><b>{v.title}</b> <span className={muted}>({v.seconds} s)</span>. {v.n === "3" ? "Their role question (below)." : v.n === "4" ? "Their own case study, shown only to them." : v.prompt}</li>)}</ol>
        <p className={cn("mt-2 text-xs", muted)}>Candidates choose the video format themselves in their dashboard (or you set it under Schedule → Need an alternative → Video). Opening their case fixes the format as video. They upload privately (MP4/MOV, max 7 minutes, 250 MB); watch it on the candidate&apos;s page and score it with the same rubric. Several takes and simple cuts are allowed; don&apos;t reward production polish.</p>
        <p className={cn("mt-2 text-xs", muted)}>Each role&apos;s video question is shown under that role at the top of this page.</p>
      </Section>
    </div>
  );
}
