import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { driveError, ensureFolder, uploadFile } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { matchRoute, type FolderRoute } from "@/lib/os/routes";
import { fileKind, MAX_FILE_BYTES, MAX_FILES, allowedUpload } from "@/lib/os/submissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Uploads submission files for a task into Google Drive: <approved folder for the task's company/division>
// / "OS Submissions" / "<TSK-id> <title>". Returns the items for os_task_submit; nothing is submitted here.
// Only the person doing the task may upload, and the first upload marks the assignment started.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase, personId } = auth;
  const { id } = await params;

  const { data: task } = await supabase.from("os_tasks").select("id, title, owner_person_id, division_id, company_code, status").eq("id", id).maybeSingle();
  if (!task) return jsonError("Task not found.", 404);
  const { data: assignee } = await supabase.from("os_task_assignees").select("person_id").eq("task_id", id).eq("person_id", personId).maybeSingle();
  if (task.owner_person_id !== personId && !assignee) return jsonError("Only the person doing this task can upload files for it.", 403);
  if (["Done", "Cancelled"].includes(task.status)) return jsonError("This task is closed.", 400);

  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("files") ?? []).filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  if (!files.length) return jsonError("Choose at least one file.");
  if (files.length > MAX_FILES) return jsonError(`Upload at most ${MAX_FILES} files at once.`);
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return jsonError(`${f.name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB. Put it in Google Drive and add the link instead.`);
    if (!allowedUpload(f.name, f.type)) return jsonError(`${f.name}: this file type isn't accepted. Use PDF, Word, PowerPoint, Excel, images, ZIP or Figma files, or share a Drive link.`);
  }

  const service = osServiceClient();
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return jsonError("Google Drive isn't connected yet, so files can't be stored. Share a Drive link instead.", 503);
  const { data: routes } = await supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved").eq("company_code", task.company_code);
  const route = matchRoute((routes ?? []) as FolderRoute[], { company: task.company_code, division: task.division_id, docType: "REF", sensitivity: "Internal" });
  if (!route) return jsonError("No approved Drive folder for this task's division yet. Share a Drive link instead, or ask a founder to approve a folder route.", 409);

  try {
    const root = await ensureFolder("OS Submissions", route.drive_folder_id);
    const folder = await ensureFolder(`${task.id} ${task.title}`, root.id);
    const items = [];
    for (const f of files) {
      const buf = Buffer.from(await f.arrayBuffer());
      const up = await uploadFile(f.name, f.type || "application/octet-stream", Readable.from(buf), folder.id);
      items.push({ kind: fileKind(f.name, f.type), url: up.webViewLink, drive_file_id: up.id, file_name: f.name, mime_type: f.type || null, size_bytes: f.size });
    }
    await service.rpc("os_task_signal_for", { p_task: task.id, p_person: personId, p_signal: "submission_upload" });
    return NextResponse.json({ items, folder: folder.webViewLink });
  } catch (e) {
    console.error("[os task files] upload failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return jsonError(driveError(e), 502);
  }
}
