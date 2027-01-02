"use client";

// Business-unit workspaces (IELSco Group). Which units a person can see is decided by Postgres
// (20270204000000_company_os_business_units.sql); these components only show what comes back.
import type { ReactNode } from "react";
import { useQuery } from "./data";

export interface Unit { key: string; name: string; legal_name: string | null; entity_status: "established" | "planned" | "division"; promise: string | null; sort: number }

export function useUnits() {
  return useQuery<Unit[]>((s) => s.from("os_business_units").select("key, name, legal_name, entity_status, promise, sort").order("sort"), []);
}

export const ENTITY_LABEL: Record<Unit["entity_status"], string> = { established: "Company established", planned: "Company planned", division: "Division of the parent" };

const inline = (s: string): ReactNode[] =>
  s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));

/** The small Markdown subset unit pages use: headings, bullet lists, tables, bold and paragraphs. */
export function PageBody({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.split("\n").filter((l) => l.trim()));
  return (
    <div className="space-y-3 text-sm leading-6 text-[#1F2D3D]">
      {blocks.map((lines, i) => {
        if (!lines.length) return null;
        const out: ReactNode[] = [];
        let rest = lines;
        while (rest.length && /^#{1,3} /.test(rest[0])) {
          const level = rest[0].indexOf(" ");
          out.push(<h3 key={out.length} className={level === 1 ? "text-lg font-semibold" : "pt-1 text-base font-semibold"}>{inline(rest[0].slice(level + 1))}</h3>);
          rest = rest.slice(1);
        }
        if (rest.length && rest.every((l) => l.startsWith("|"))) {
          const rows = rest.filter((l) => !/^\|[\s:|-]+\|$/.test(l)).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
          out.push(
            <div key="t" className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead><tr>{rows[0]?.map((c, j) => <th key={j} className="border-b border-[#DDE2E8] px-2 py-1.5 text-left font-semibold">{inline(c)}</th>)}</tr></thead>
                <tbody>{rows.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className="border-b border-[#EEF1F4] px-2 py-1.5 align-top">{inline(c)}</td>)}</tr>)}</tbody>
              </table>
            </div>);
        } else if (rest.length && rest.every((l) => l.startsWith("- "))) {
          out.push(<ul key="l" className="list-disc space-y-1 pl-5">{rest.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>);
        } else if (rest.length) {
          out.push(<p key="p">{inline(rest.join(" "))}</p>);
        }
        return <div key={i} className="space-y-2">{out}</div>;
      })}
    </div>
  );
}
