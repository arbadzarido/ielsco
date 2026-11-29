import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { driveError, writerFileInfo } from "@/lib/os/drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Records a file the browser uploaded straight to Drive. Trusts nothing from the browser except the file ID: the server
// reads the file from Drive and accepts it only if it sits in the folder its upload session was opened for, which in
// turn must be inside this content item's folder.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase, personId } = auth;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { fileId?: string; folderId?: string; kind?: string; round?: number; note?: string } | null;
  if (!body?.fileId || !body.folderId || !["reference", "working", "delivery", "proof"].includes(body.kind ?? "")) return jsonError("Bad request");
  const { data: roles } = await supabase.rpc("os_content_role", { p_item: id });
  if (!((roles as string[] | null) ?? []).length) return jsonError("Not allowed.", 403);
  const { data: c } = await supabase.from("os_campaign_items").select("id, drive_folder_id").eq("id", id).maybeSingle();
  if (!c?.drive_folder_id) return jsonError("Content not found.", 404);
  const service = osServiceClient();
  if (!service) return jsonError("Not configured.", 503);
  try {
    const [f, sub] = await Promise.all([writerFileInfo(body.fileId), writerFileInfo(body.folderId)]);
    if (!f || !sub || !f.parents.includes(body.folderId) || !sub.parents.includes(c.drive_folder_id)) return jsonError("That file isn't in this content's Drive folder.", 400);
    const { data: row, error } = await service.from("os_content_files").insert({
      item_id: c.id, kind: body.kind, round: body.kind === "delivery" ? Math.max(1, Number(body.round) || 1) : 0, drive_file_id: f.id, url: f.webViewLink,
      file_name: f.name, mime_type: f.mimeType, size_bytes: f.size, note: body.note?.slice(0, 2000) || null, uploaded_by: personId,
    }).select("id").single();
    if (error) throw error;
    if (body.kind === "delivery") await service.rpc("os_task_signal_person_for", { p_person: personId, p_signal: "request_upload" });
    return NextResponse.json({ id: row.id, url: f.webViewLink, name: f.name });
  } catch (e) {
    console.error("[os content upload-complete] failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return jsonError(driveError(e), 502);
  }
}
