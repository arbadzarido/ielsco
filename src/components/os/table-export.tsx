"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Mail } from "lucide-react";
import { btn, muted } from "@/components/os/ui";
import { buildMatrix, collectEmails, exportFileName, toCsv, toTsv, type ExportColumn } from "@/lib/os/table-export";
import { cn } from "@/lib/utils";

export type { ExportColumn } from "@/lib/os/table-export";

// Copy and download for a tracker table. Works on the rows passed in, so the current filters and search apply.
//   Copy emails: every unique address in the email columns, "a@x.com, b@y.com", ready for Gmail or a Google Group.
//   Copy table:  the whole table as cells; paste into Google Sheets, Excel or Docs and each value lands in its cell.
//   CSV:         the same columns as a file.
// The columns can include fields the on-screen table doesn't show (emails, phone, LinkedIn).
export function TableExport<T>({ rows, columns, name, className, testId }: {
  rows: readonly T[]; columns: readonly ExportColumn<T>[]; name: string; className?: string; testId?: string;
}) {
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const flash = (text: string) => { setNote(text); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setNote(null), 3500); };

  const hasEmail = columns.some((c) => c.email);
  const emails = hasEmail ? collectEmails(rows, columns) : [];
  const none = rows.length === 0;

  const copyEmails = async () => {
    if (!emails.length) { flash("No email addresses in these rows."); return; }
    flash(await writeClipboard(emails.join(", ")) ? `Copied ${emails.length} email${emails.length === 1 ? "" : "s"}.` : "Couldn't copy. Use Download CSV instead.");
  };
  const copyTable = async () => {
    const ok = await writeClipboard(toTsv(rows, columns), toHtml(buildMatrix(rows, columns)));
    flash(ok ? `Copied ${rows.length} row${rows.length === 1 ? "" : "s"}. Paste into Google Sheets or Excel.` : "Couldn't copy. Use Download CSV instead.");
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows, columns)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: exportFileName(name) });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(`Downloaded ${rows.length} row${rows.length === 1 ? "" : "s"}.`);
  };

  const small = cn(btn, "min-h-9 px-2.5 text-xs md:min-h-8");
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} data-testid={testId ?? "os-table-export"}>
      {hasEmail && (
        <button type="button" className={small} onClick={copyEmails} disabled={none} title="Copy every email address in the rows shown, separated by commas">
          <Mail size={14} aria-hidden="true" />Copy emails{emails.length ? ` (${emails.length})` : ""}
        </button>
      )}
      <button type="button" className={small} onClick={copyTable} disabled={none} title="Copy the rows shown as a table you can paste into Google Sheets or Excel">
        <Copy size={14} aria-hidden="true" />Copy table
      </button>
      <button type="button" className={small} onClick={download} disabled={none} title="Download the rows shown as a CSV file">
        <Download size={14} aria-hidden="true" />CSV
      </button>
      <span role="status" aria-live="polite" className={cn("inline-flex items-center gap-1 text-xs", muted)}>
        {note && <><Check size={13} aria-hidden="true" />{note}</>}
      </span>
    </div>
  );
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function toHtml(m: string[][]) {
  const [head, ...body] = m;
  return `<table><thead><tr>${head.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

async function writeClipboard(text: string, html?: string): Promise<boolean> {
  try {
    if (html && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
      return true;
    }
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the older way */ }
  try {
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}
