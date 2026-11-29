import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { createDocFromHtml, driveError } from "@/lib/os/drive";
import { matchRoute, type FolderRoute } from "@/lib/os/routes";
import { REPORT_TEMPLATE_TITLE, renderReportHtml } from "@/lib/os/report-template";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Founders: file the master copy of the Division Workflow report template in Documents (HQ · TPL → 02.1 Master
// Templates), so it is listed with the other master templates. Once only: an existing master is returned.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase, personId } = auth;
  const { data: founder } = await supabase.rpc("os_is_founder");
  if (!founder) return jsonError("Founders only.", 403);
  const service = osServiceClient();
  if (!service) return jsonError("Not configured.", 503);
  const title = `HQ-TPL — ${REPORT_TEMPLATE_TITLE} (TPL-D24)`;
  const { data: existing } = await supabase.from("os_documents").select("id, drive_url").eq("title", title).maybeSingle();
  if (existing?.drive_url) return NextResponse.json({ id: existing.id, url: existing.drive_url, existing: true });
  const { data: routes } = await supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved").eq("company_code", "HQ");
  const route = matchRoute((routes ?? []) as FolderRoute[], { company: "HQ", division: null, docType: "TPL", sensitivity: "Internal" });
  if (!route || route.doc_type !== "TPL") return jsonError("The HQ master templates folder route isn't approved.", 409);
  const { data: doc, error } = await supabase.from("os_documents").insert({ title, company_code: "HQ", division_id: null, doc_type: "TPL", sensitivity: "Internal", category: "Operations", owner_person_id: personId, status: "Approved" }).select("id").single();
  if (error || !doc) return jsonError("The template couldn't be registered.", 403);
  try {
    const html = renderReportHtml({ reference: "TPL-D24", division: "[Division]", department: "[Department]", manager: "[Manager]", reviewer: "[Reviewer]", due: "[Deadline]", taskId: "[Task ID]", createdOn: "[Date]" });
    const f = await createDocFromHtml(title, html, route.drive_folder_id);
    await service.from("os_documents").update({ drive_file_id: f.id, drive_url: f.webViewLink, drive_mime_type: f.mimeType, drive_folder_id: route.drive_folder_id, folder_route_id: route.id, version: "v1",
      notes: "Master template: copy, never edit. Managers get their own copy from their report task (Create my report document)." }).eq("id", doc.id);
    return NextResponse.json({ id: doc.id, url: f.webViewLink });
  } catch (e) {
    await service.from("os_documents").delete().eq("id", doc.id);
    return jsonError(driveError(e), 502);
  }
}
