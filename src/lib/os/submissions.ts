// Submissions: kinds, labels, link detection and upload rules shared by the server routes and the task page. Pure
// (imported by tests with the .ts extension). The database (os_task_submit) checks every rule again.

export type SubmissionKind = "gdoc" | "gsheet" | "gdrive" | "link" | "pdf" | "word" | "image" | "file" | "text";
export const SUBMISSION_KINDS: { value: SubmissionKind; label: string }[] = [
  { value: "gdoc", label: "Google Doc link" }, { value: "gsheet", label: "Google Sheet link" }, { value: "gdrive", label: "Google Drive folder link" },
  { value: "pdf", label: "PDF upload" }, { value: "word", label: "Word upload" }, { value: "image", label: "Image or photo" },
  { value: "file", label: "Any file upload" }, { value: "link", label: "Other link" }, { value: "text", label: "Written explanation" },
];
export const kindLabel = (k: string) => SUBMISSION_KINDS.find((x) => x.value === k)?.label ?? k;
export const FILE_KINDS: SubmissionKind[] = ["pdf", "word", "image", "file"];
// Vercel limits a request body to about 4.5 MB, so files go one per request and larger ones are shared as a Drive link.
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_FILES = 20;

/** What a pasted link is, from its address. */
export function linkKind(url: string): SubmissionKind {
  const u = url.trim().toLowerCase();
  if (/^https:\/\/docs\.google\.com\/document\//.test(u)) return "gdoc";
  if (/^https:\/\/docs\.google\.com\/spreadsheets\//.test(u)) return "gsheet";
  if (/^https:\/\/drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(u)) return "gdrive";
  if (/^https:\/\/drive\.google\.com\/file\//.test(u)) return /\.pdf($|\?)/.test(u) ? "pdf" : "file";
  return "link";
}

const EXT: Record<string, SubmissionKind> = {
  pdf: "pdf", doc: "word", docx: "word", png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image", heic: "image",
  pptx: "file", ppt: "file", xlsx: "file", xls: "file", csv: "file", zip: "file", fig: "file", mp4: "file", mov: "file", svg: "image", txt: "file",
};
const ext = (name: string) => (name.split(".").pop() ?? "").toLowerCase();
export function fileKind(name: string, mime?: string | null): SubmissionKind {
  if (mime?.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  return EXT[ext(name)] ?? "file";
}
export function allowedUpload(name: string, mime?: string | null): boolean {
  if (ext(name) in EXT) return true;
  return Boolean(mime && (mime.startsWith("image/") || mime === "application/pdf"));
}

export interface SubmissionRules { types: string[]; minFiles: number; driveLink: boolean; evidence: boolean }
export interface DraftItem { kind: SubmissionKind; url?: string; text?: string; file_name?: string; drive_file_id?: string; mime_type?: string | null; size_bytes?: number }

/** The same checks as os_task_submit, so the form can say what is missing before sending. */
export function checkSubmission(items: DraftItem[], r: SubmissionRules): string | null {
  if (!items.length) return "Add at least one link, file or explanation.";
  for (const it of items) {
    if (it.kind === "text" && !it.text?.trim()) return "An explanation can't be empty.";
    if (it.kind !== "text" && !/^https:\/\//.test(it.url ?? "")) return "Every link must start with https://";
    if (r.types.length && !(r.types.includes(it.kind) || (["pdf", "word", "image"].includes(it.kind) && r.types.includes("file")))) return `This task doesn't accept: ${kindLabel(it.kind)}.`;
  }
  const files = items.filter((i) => FILE_KINDS.includes(i.kind)).length;
  if (files < r.minFiles) return `This task expects at least ${r.minFiles} file${r.minFiles === 1 ? "" : "s"}.`;
  if (r.driveLink && !items.some((i) => ["gdoc", "gsheet", "gdrive"].includes(i.kind))) return "Add the Google Drive link (Doc, Sheet or folder).";
  if (r.evidence && !items.some((i) => i.kind !== "text")) return "Add supporting evidence: a link or a file, not only text.";
  return null;
}

/** The person-facing lifecycle label for a task's state. */
export function lifecycle(t: { status: string; review_state: string; submission_required: boolean; started_at: string | null }): string {
  if (t.status === "Cancelled") return "Cancelled";
  if (t.status === "Done") return t.submission_required ? "Approved" : "Completed";
  if (t.review_state === "submitted") return "Under review";
  if (t.review_state === "revision_requested") return "Revision requested";
  if (t.status === "In Progress" || t.started_at) return "Started";
  return "Assigned";
}
