import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { createDocFromHtml, driveError } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { matchRoute, type FolderRoute } from "@/lib/os/routes";
import { REPORT_TEMPLATE_KEY, REPORT_TEMPLATE_TITLE, renderReportHtml } from "@/lib/os/report-template";
import { departmentByKey, divisionById } from "@/lib/os/org";
import { fmtDate } from "@/lib/os/meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// "Create my report document": the person doing an assignment whose template is the Division Workflow report gets
// their own Google Doc copy, filed in the division's approved HQ folder, registered in Documents, linked to the task,
// and the assignment is marked started. Calling it again returns the same document.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase, personId } = auth;
  const { id } = await params;

  const { data: task } = await supabase.from("os_tasks").select("id, title, template_key, owner_person_id, reviewer_person_id, division_id, department, due_date, company_code")
    .eq("id", id).maybeSingle();
  if (!task) return jsonError("Task not found.", 404);
  if (task.template_key !== REPORT_TEMPLATE_KEY) return jsonError("This task has no report template.", 400);
  const { data: assignee } = await supabase.from("os_task_assignees").select("person_id").eq("task_id", id).eq("person_id", personId).maybeSingle();
  if (task.owner_person_id !== personId && !assignee) return jsonError("Only the person doing this assignment can create its document.", 403);

  const service = osServiceClient();
  if (!service) return jsonError("Company OS isn't fully configured on this deployment.", 503);

  // Already created: return it.
  const { data: links } = await supabase.from("os_document_links").select("document_id").eq("entity_type", "task").eq("entity_id", id);
  if (links?.length) {
    const { data: docs } = await supabase.from("os_documents").select("id, drive_url, owner_person_id, template_id, title").in("id", links.map((l) => l.document_id));
    const mine = (docs ?? []).find((d) => d.owner_person_id === personId && d.drive_url && d.title.startsWith(REPORT_TEMPLATE_TITLE));
    if (mine) return NextResponse.json({ id: mine.id, url: mine.drive_url, existing: true });
  }

  if (!oauthConfigured() || !(await driveConnection().catch(() => null))) return jsonError("Google Drive isn't connected yet (Admin → Integration health).", 503);
  const { data: routes } = await supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved").eq("company_code", "HQ");
  const route = matchRoute((routes ?? []) as FolderRoute[], { company: "HQ", division: task.division_id, docType: "RPT", sensitivity: "Internal" });
  if (!route) return jsonError("No approved HQ folder for this division yet. A founder approves one in Admin → Drive folder routes.", 409);

  const [{ data: me }, { data: reviewer }] = await Promise.all([
    supabase.from("os_people").select("full_name").eq("id", personId).maybeSingle(),
    task.reviewer_person_id ? supabase.from("os_people").select("full_name").eq("id", task.reviewer_person_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const division = divisionById(task.division_id)?.name ?? "HQ";
  const department = departmentByKey(task.department)?.name ?? "HQ";
  const title = `${REPORT_TEMPLATE_TITLE} — ${division} — ${me?.full_name ?? personId}`;

  const { data: doc, error } = await supabase.from("os_documents").insert({
    title, company_code: "HQ", division_id: task.division_id, doc_type: "RPT", sensitivity: "Internal", category: "Operations",
    owner_person_id: personId, status: "Draft",
  }).select("id").single();
  if (error || !doc) return jsonError("The document couldn't be registered for you.", 403);
  const year = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric" }).format(new Date()));
  const { data: n } = await supabase.rpc("os_next_doc_number", { p_company: "HQ", p_type: "RPT", p_year: year });
  const reference = typeof n === "number" ? `HQ-RPT-${year}-${String(n).padStart(3, "0")}` : doc.id;
  const html = renderReportHtml({
    reference, division, department, manager: me?.full_name ?? personId, reviewer: reviewer?.full_name ?? "—",
    due: fmtDate(task.due_date), taskId: task.id, createdOn: fmtDate(new Date().toISOString().slice(0, 10)),
  });
  try {
    const f = await createDocFromHtml(`${reference} — ${title}`, html, route.drive_folder_id);
    await service.from("os_documents").update({
      reference_number: typeof n === "number" ? reference : null, drive_file_id: f.id, drive_url: f.webViewLink, drive_mime_type: f.mimeType,
      drive_folder_id: route.drive_folder_id, folder_route_id: route.id, drive_modified_at: f.modifiedTime, version: "v1",
      notes: `Created from the ${REPORT_TEMPLATE_TITLE} template for task ${task.id}.`,
    }).eq("id", doc.id);
    await supabase.from("os_document_links").insert({ document_id: doc.id, entity_type: "task", entity_id: task.id });
    await service.rpc("os_task_signal_for", { p_task: task.id, p_person: personId, p_signal: "report_doc" });
    await service.from("os_audit_log").insert({ actor_person_id: personId, action: "document.generate", target_type: "document", target_id: doc.id, detail: { template: REPORT_TEMPLATE_KEY, task: task.id } });
    return NextResponse.json({ id: doc.id, url: f.webViewLink, reference });
  } catch (e) {
    console.error("[os report-doc] drive step failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    await service.from("os_documents").delete().eq("id", doc.id);
    return jsonError(driveError(e), 502);
  }
}
