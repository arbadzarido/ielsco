// Reads the text inside Company OS documents so search can match it. Server-only.
//
// It only reads files that are registered as Company OS documents (os_documents.drive_file_id), with the Drive
// connection the founders set up. It never edits, moves, converts or copies a file: Google files are exported as text
// in memory, other files are downloaded in memory and parsed. The text is stored in os_search_doc_text, which nobody
// can read over the API; it reaches people only through search, and only for documents their own access lets them open.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { drive_v3 } from "googleapis";
import { GOOGLE_EXPORT, MAX_TEXT, extractFromBytes, readable, tidy } from "./doc-text.ts";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_ATTEMPTS = 3;

export type IndexRun = { checked: number; indexed: number; metadataOnly: number; failed: number; skipped: number; remaining: number; note?: string };

type DocRow = { id: string; drive_file_id: string; drive_mime_type: string | null; drive_modified_at: string | null; updated_at: string };
type TextRow = { document_id: string; status: string; drive_modified_at: string | null; attempts: number; updated_at: string };

/** Which documents need (re)reading: never read, changed in Drive since, or failed earlier (retried, at most 3 times). */
export function pickQueue(docs: DocRow[], texts: TextRow[], now = Date.now()): DocRow[] {
  const byId = new Map(texts.map((t) => [t.document_id, t]));
  const fresh: DocRow[] = [], changed: DocRow[] = [], retry: DocRow[] = [];
  for (const d of docs) {
    const t = byId.get(d.id);
    if (!t) { fresh.push(d); continue; }
    if (t.status === "failed") { if (t.attempts < MAX_ATTEMPTS && now - Date.parse(t.updated_at) > 6 * 3600_000) retry.push(d); continue; }
    if (d.drive_modified_at && (!t.drive_modified_at || Date.parse(d.drive_modified_at) > Date.parse(t.drive_modified_at))) changed.push(d);
  }
  return [...fresh, ...changed, ...retry];
}

async function readFile(drive: drive_v3.Drive, fileId: string): Promise<{ status: "indexed" | "metadata_only"; text: string | null; reason: string | null; mime: string; modified: string | null }> {
  const meta = await drive.files.get({ fileId, fields: "id, mimeType, size, modifiedTime, trashed", supportsAllDrives: true });
  const mime = meta.data.mimeType ?? "";
  const modified = meta.data.modifiedTime ?? null;
  if (meta.data.trashed) return { status: "metadata_only", text: null, reason: "The file is in the Drive trash", mime, modified };
  if (!readable(mime)) return { status: "metadata_only", text: null, reason: "This file type is not read; its name and details are searchable", mime, modified };
  let text = "", note: string | undefined;
  if (GOOGLE_EXPORT[mime]) {
    const res = await drive.files.export({ fileId, mimeType: GOOGLE_EXPORT[mime] }, { responseType: "text" });
    text = tidy(String(res.data ?? ""));
  } else {
    if (meta.data.size && Number(meta.data.size) > MAX_BYTES) return { status: "metadata_only", text: null, reason: "The file is larger than 15 MB, so only its name and details are searchable", mime, modified };
    const res = await drive.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" });
    const out = extractFromBytes(mime, new Uint8Array(res.data as ArrayBuffer));
    text = out.text; note = out.note;
  }
  if (text.replace(/\s/g, "").length < 20) return { status: "metadata_only", text: null, reason: note ?? "No readable text in the file", mime, modified };
  return { status: "indexed", text: text.slice(0, MAX_TEXT), reason: text.length >= MAX_TEXT ? "Only the first 200,000 characters are searchable" : null, mime, modified };
}

export async function indexDocuments(service: SupabaseClient, drive: drive_v3.Drive | null, opts: { limit?: number; budgetMs?: number } = {}): Promise<IndexRun> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const deadline = Date.now() + (opts.budgetMs ?? 45_000);
  const run: IndexRun = { checked: 0, indexed: 0, metadataOnly: 0, failed: 0, skipped: 0, remaining: 0 };
  if (!drive) return { ...run, note: "Google Drive is not connected; documents stay searchable by name and details." };

  const [docs, texts] = await Promise.all([
    service.from("os_documents").select("id, drive_file_id, drive_mime_type, drive_modified_at, updated_at").not("drive_file_id", "is", null).limit(5000),
    service.from("os_search_doc_text").select("document_id, status, drive_modified_at, attempts, updated_at").limit(5000),
  ]);
  if (docs.error) throw new Error(docs.error.message);
  if (texts.error) throw new Error(texts.error.message);
  const queue = pickQueue((docs.data ?? []) as DocRow[], (texts.data ?? []) as TextRow[]);
  const attempts = new Map(((texts.data ?? []) as TextRow[]).map((t) => [t.document_id, t.attempts]));

  for (const d of queue.slice(0, limit)) {
    if (Date.now() > deadline) break;
    run.checked++;
    const now = new Date().toISOString();
    try {
      const r = await readFile(drive, d.drive_file_id);
      await service.from("os_search_doc_text").upsert({
        document_id: d.id, status: r.status, reason: r.reason, text: r.text, chars: r.text?.length ?? 0, mime_type: r.mime,
        drive_modified_at: r.modified ?? d.drive_modified_at, attempts: 0, extracted_at: now, updated_at: now,
      });
      if (r.status === "indexed") run.indexed++; else run.metadataOnly++;
    } catch (e) {
      const msg = (e as { code?: number; message?: string }).code === 404 ? "The file was not found in Drive (deleted, or no longer shared with the Company OS account)" : `Could not read the file: ${String((e as Error).message ?? e).slice(0, 200)}`;
      await service.from("os_search_doc_text").upsert({
        document_id: d.id, status: "failed", reason: msg, text: null, chars: 0, mime_type: d.drive_mime_type,
        drive_modified_at: d.drive_modified_at, attempts: (attempts.get(d.id) ?? 0) + 1, updated_at: now,
      });
      run.failed++;
    }
  }
  run.remaining = Math.max(0, queue.length - run.checked);
  return run;
}
