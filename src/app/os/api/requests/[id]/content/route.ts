import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { createDocFromHtml, driveError, ensureFolder } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { matchRoute, type FolderRoute } from "@/lib/os/routes";
import { contentFolderName, projectCode } from "@/lib/os/content";
import { fmtDate } from "@/lib/os/meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Sets the content fields of a content-brief request and makes sure it has its Drive folder:
//   <HQ Creative folder> / Content Requests / <PROJECT> / <PROJECT>_<DATE>_<PLATFORM>_<Title>_<REQ-ID>
// with "00 Brief — <REQ-ID>" (a Google Doc of the brief) inside. Safe to call again: the folder is found by name
// and the brief is created once.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const { data: r } = await supabase.from("os_requests").select("id, type_code, title, brief, due_date, company_code").eq("id", id).maybeSingle();
  if (!r) return jsonError("Request not found.", 404);
  if (r.type_code !== "content_brief") return jsonError("Only content briefs have content fields.", 400);

  const { data: canShape } = await supabase.rpc("os_request_can_shape", { p_request: id });
  if (!canShape) return jsonError("Only the requester, Creative or a founder can change this request.", 403);
  const fields: Record<string, unknown> = {};
  for (const k of ["project_id", "pillar_id", "platform", "content_type", "publish_date", "deliverables", "caption", "figma_url", "campaign_item_id"]) if (k in body) fields[k] = body[k] ?? "";
  if (Object.keys(fields).length) {
    const { error } = await supabase.rpc("os_content_request_set", { p_request: id, p: fields });
    if (error) return jsonError(/Only/.test(error.message) ? error.message : "The content details couldn't be saved.", 403);
  }

  const service = osServiceClient();
  let { data: c } = await supabase.from("os_content_requests").select("*").eq("request_id", id).maybeSingle();
  // A brief with a publish date and no calendar item gets one, so Growth plans distribution on the same record.
  if (c && !c.campaign_item_id && c.publish_date) {
    const company = r.company_code === "HQ" ? "IEL" : r.company_code;
    const { data: item } = await supabase.from("os_campaign_items").insert({
      company_code: company, division_id: "DIV-10", title: r.title, channel: c.platform, format: c.content_type, planned_publish_date: c.publish_date,
      production_deadline: r.due_date, status: "In production", related_project_id: c.project_id, request_id: r.id,
    }).select("id").maybeSingle();
    if (item?.id) {
      await supabase.rpc("os_content_request_set", { p_request: id, p: { campaign_item_id: item.id } });
      ({ data: c } = await supabase.from("os_content_requests").select("*").eq("request_id", id).maybeSingle());
    }
  }
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return NextResponse.json({ content: c, drive: "unavailable" });
  if (c?.drive_folder_id && c?.brief_doc_url) return NextResponse.json({ content: c });

  const [{ data: project }, { data: pillar }, { data: routes }] = await Promise.all([
    c?.project_id ? supabase.from("os_projects").select("name, portfolio_key").eq("id", c.project_id).maybeSingle() : Promise.resolve({ data: null }),
    c?.pillar_id ? supabase.from("os_content_pillars").select("brand, code, name").eq("id", c.pillar_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved").eq("company_code", "HQ"),
  ]);
  const route = matchRoute((routes ?? []) as FolderRoute[], { company: "HQ", division: "DIV-04", docType: "REF", sensitivity: "Internal" });
  if (!route) return NextResponse.json({ content: c, drive: "no_route" });
  const code = projectCode(project?.portfolio_key, project?.name);
  const name = contentFolderName({ project: code, date: c?.publish_date ?? null, platform: c?.platform ?? null, title: r.title, requestId: r.id });
  try {
    const root = await ensureFolder("Content Requests", route.drive_folder_id);
    const proj = await ensureFolder(code, root.id);
    const folder = c?.drive_folder_id ? { id: c.drive_folder_id, webViewLink: c.drive_folder_url } : await ensureFolder(name, proj.id);
    let briefUrl = c?.brief_doc_url ?? null;
    if (!briefUrl) {
      const rows: [string, string][] = [["Request", r.id], ["Project", project?.name ?? "—"], ["Pillar", pillar ? `${pillar.brand} ${pillar.code} · ${pillar.name}` : "—"],
        ["Platform", c?.platform ?? "—"], ["Content type", c?.content_type ?? "—"], ["Publish date", c?.publish_date ? fmtDate(c.publish_date) : "—"],
        ["Deadline for Creative", fmtDate(r.due_date)], ["Deliverables", c?.deliverables ?? "—"], ["Figma", c?.figma_url ?? "—"]];
      const html = `<html><body style="font-family:Arial;font-size:11pt"><p style="font-size:9pt;color:#6B7A8C">IELSco HQ · Content request</p><h1 style="color:#304156">${esc(r.title)}</h1>
<table border="1" cellpadding="5" style="border-collapse:collapse;font-size:10pt">${rows.map(([k, v]) => `<tr><td style="background:#F3F5F7"><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join("")}</table>
<h2 style="color:#304156">Brief</h2>${esc(r.brief).split("\n").map((l) => `<p>${l || "&nbsp;"}</p>`).join("")}
<h2 style="color:#304156">Caption / copy</h2><p>${esc(c?.caption ?? "")}</p>
<p style="font-size:9pt;color:#6B7A8C">Files for each round are in the "Round N" folders next to this document. The final version is marked in Company OS (${esc(r.id)}).</p></body></html>`;
      const doc = await createDocFromHtml(`00 Brief — ${r.id}`, html, folder.id);
      briefUrl = doc.webViewLink;
    }
    await service.from("os_content_requests").upsert({ request_id: r.id, drive_folder_id: folder.id, drive_folder_url: folder.webViewLink, drive_folder_name: name, brief_doc_url: briefUrl, updated_at: new Date().toISOString() });
    const { data: after } = await supabase.from("os_content_requests").select("*").eq("request_id", id).maybeSingle();
    return NextResponse.json({ content: after });
  } catch (e) {
    console.error("[os request content] drive failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return NextResponse.json({ content: c, drive: "error", error: driveError(e) }, { status: 502 });
  }
}
