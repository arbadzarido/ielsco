// Export and copy helpers for Company OS tracker tables (speakers, partnerships, people, accounts). Pure functions, so
// `node --test` can import this file directly. The UI is components/os/table-export.tsx.
//
// Three outputs, all built from the rows currently shown (filters and search applied):
//   - CSV: for Excel / Google Sheets import. UTF-8 with BOM (so Excel shows names with accents correctly), CRLF.
//   - TSV: what "Copy table" puts on the clipboard; pasting into Google Sheets or Excel fills one cell per value.
//   - Email list: unique, valid addresses joined by ", " for Gmail's To/Bcc or a Google Group's "Add members" box.
// A value that starts with = + - @ is prefixed with ' so a spreadsheet never runs it as a formula (CSV injection).

export type Cell = string | number | boolean | null | undefined | readonly string[];
export interface ExportColumn<T> { label: string; value: (row: T) => Cell; email?: boolean }

const FORMULA = /^[=+\-@\t\r]/;

export function cellText(v: Cell): string {
  if (v == null || v === false) return "";
  if (v === true) return "Yes";
  const s = Array.isArray(v) ? v.filter(Boolean).join("; ") : String(v);
  const t = s.trim();
  // Negative numbers stay numbers; anything else that looks like a formula is neutralised.
  if (FORMULA.test(t) && !/^-\d+([.,]\d+)?$/.test(t)) return `'${t}`;
  return t;
}

export function csvCell(v: Cell): string {
  const s = cellText(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildMatrix<T>(rows: readonly T[], columns: readonly ExportColumn<T>[]): string[][] {
  return [columns.map((c) => c.label), ...rows.map((r) => columns.map((c) => cellText(c.value(r))))];
}

export function toCsv<T>(rows: readonly T[], columns: readonly ExportColumn<T>[]): string {
  const lines = [columns.map((c) => csvCell(c.label)), ...rows.map((r) => columns.map((c) => csvCell(c.value(r))))];
  return "\uFEFF" + lines.map((l) => l.join(",")).join("\r\n") + "\r\n";
}

// Tabs and line breaks inside a value would split it across cells when pasted, so they become spaces.
export function toTsv<T>(rows: readonly T[], columns: readonly ExportColumn<T>[]): string {
  return buildMatrix(rows, columns).map((l) => l.map((s) => s.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
}

const EMAIL = /[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Every valid address in the email columns, lower-cased, without duplicates, in table order. */
export function collectEmails<T>(rows: readonly T[], columns: readonly ExportColumn<T>[]): string[] {
  const seen = new Set<string>();
  const cols = columns.filter((c) => c.email);
  for (const r of rows) for (const c of cols) {
    const v = c.value(r);
    const text = Array.isArray(v) ? v.join(" ") : v == null ? "" : String(v);
    for (const m of text.match(EMAIL) ?? []) seen.add(m.toLowerCase().replace(/^'+/, ""));
  }
  return [...seen];
}

/** File name like "speakers-2026-12-20.csv", dated in Jakarta time. */
export function exportFileName(base: string, now = new Date()): string {
  const day = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export";
  return `${slug}-${day}.csv`;
}
