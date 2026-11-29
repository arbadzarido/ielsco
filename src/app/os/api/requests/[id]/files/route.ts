import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { driveError, ensureFolder, uploadFile } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { deliverableName } from "@/lib/os/content";
import { MAX_FILE_BYTES, allowedUpload } from "@/lib/os/submissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Creative uploads a deliverable for a content request: one file per call (Vercel body limit), into the request's
// folder / "Round N" (N = revision rounds so far + 1), recorded in os_request_files. Marketing is told when Creative
// delivers the round (os_request_act 'deliver'), not on every file.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase, personId } = auth;
  const { id } = await params;

  const { data: r } = await supabase.from("os_requests").select("id, type_code, status, revision_rounds, owner_person_id, to_division_id").eq("id", id).maybeSingle();
  if (!r) return jsonError("Request not found.", 404);
  if (!["accepted", "in_progress"].includes(r.status)) return jsonError("Files are uploaded once the request is accepted and before it is delivered.", 400);
  const { data: canWork } = await supabase.rpc("os_workspace_access", { p_division: r.to_division_id, p_level: "edit" });
  if (!canWork && r.owner_person_id !== personId) return jsonError("Only the receiving division or the request owner can upload deliverables.", 403);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return jsonError("Choose a file.");
  if (file.size > MAX_FILE_BYTES) return jsonError(`${file.name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB. Put it in the request's Drive folder and paste the link in a comment.`);
  if (!allowedUpload(file.name, file.type)) return jsonError(`${file.name}: this file type isn't accepted.`);

  const service = osServiceClient();
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return jsonError("Google Drive isn't connected yet.", 503);
  const { data: c } = await supabase.from("os_content_requests").select("drive_folder_id").eq("request_id", id).maybeSingle();
  if (!c?.drive_folder_id) return jsonError("This request has no Drive folder yet. Open the request and choose “Create the Drive folder”.", 409);

  const round = (r.revision_rounds ?? 0) + 1;
  try {
    const sub = await ensureFolder(`Round ${round}`, c.drive_folder_id);
    const up = await uploadFile(deliverableName(r.id, round, file.name), file.type || "application/octet-stream", Readable.from(Buffer.from(await file.arrayBuffer())), sub.id);
    const { data: row, error } = await service.from("os_request_files").insert({ request_id: r.id, round, drive_file_id: up.id, url: up.webViewLink, file_name: file.name, mime_type: file.type || null, size_bytes: file.size, uploaded_by: personId })
      .select("id, round, url, file_name, is_final").single();
    if (error) throw error;
    await service.rpc("os_task_signal_person_for", { p_person: personId, p_signal: "request_upload" });
    return NextResponse.json({ file: row });
  } catch (e) {
    console.error("[os request files] upload failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return jsonError(driveError(e), 502);
  }
}
