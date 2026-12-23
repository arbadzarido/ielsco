import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { createDocFromHtml, driveError, ensureFolder } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { briefDocName, renderBriefHtml } from "@/lib/os/content-brief";
import { ensureContentFolder } from "@/lib/os/content-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Marketing: generate "Brief vN" for a content item from the form, in the TPL-D23 structure, into the item's Drive
// folder / Brief. Called right before the brief is submitted for review, so every submitted version has its own Doc
// and earlier versions stay untouched.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;
  const { id } = await params;
  const { data: roles } = await supabase.rpc("os_content_role", { p_item: id });
  const r = (roles as string[] | null) ?? [];
  if (!r.includes("marketing") && !r.includes("reviewer")) return jsonError("Only Marketing can generate the brief.", 403);
  const { data: c } = await supabase.from("os_campaign_items").select("*").eq("id", id).maybeSingle();
  if (!c || !c.workflow_stage) return jsonError("Content not found.", 404);
  if (!["draft", "brief_revision"].includes(c.workflow_stage)) return jsonError("The brief is locked at this stage.", 400);
  const service = osServiceClient();
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return jsonError("Google Drive isn't connected yet.", 503);

  const ids = [c.creator_person_id, c.reviewer_person_id, c.creative_person_id].filter(Boolean) as string[];
  const [{ data: pillar }, { data: project }, { data: people }] = await Promise.all([
    c.pillar_id ? supabase.from("os_content_pillars").select("brand, code, name").eq("id", c.pillar_id).maybeSingle() : Promise.resolve({ data: null }),
    c.related_project_id ? supabase.from("os_projects").select("name").eq("id", c.related_project_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("os_people").select("id, full_name").in("id", ids.length ? ids : ["-"]),
  ]);
  const name = (pid: string | null) => (pid ? `${(people ?? []).find((p) => p.id === pid)?.full_name ?? pid} (${pid})` : null);
  const brand = c.company_code === "ELC" ? "Elco AI" : c.company_code === "HQ" ? "Joint" : "IELSco";
  const version = (c.brief_version ?? 0) + 1;
  try {
    const folder = await ensureContentFolder(supabase, service, c);
    const sub = await ensureFolder("Brief", folder.id);
    const html = renderBriefHtml({
      id: c.id, version, title: c.title, brand, account: c.account_handles, contentType: c.content_type, pillar: pillar ? `${pillar.brand} ${pillar.code} · ${pillar.name}` : c.pillar,
      format: c.format, platform: c.channel, copyPic: name(c.creator_person_id), creativePic: name(c.creative_person_id), requestDate: new Date().toISOString().slice(0, 10),
      firstCutDue: c.creative_due, publishDate: c.planned_publish_date, approver: name(c.reviewer_person_id), objective: c.objective, audience: c.audience, keyMessage: c.key_message,
      hook: c.hook, cta: c.call_to_action, copy: c.copy_direction, visual: c.visual_direction, references: c.reference_links, assets: c.required_assets, caption: c.caption,
      project: (project as { name?: string } | null)?.name ?? null, campaign: c.campaign,
      channels: c.channel_plan, people: c.featured_people,
    });
    const doc = await createDocFromHtml(briefDocName(c.id, version, c.title, brand), html, sub.id);
    await service.rpc("os_content_set_drive", { p_item: c.id, p_folder_id: null, p_folder_url: null, p_folder_name: null, p_brief_url: doc.webViewLink });
    await service.from("os_content_files").insert({ item_id: c.id, kind: "brief", round: version, drive_file_id: doc.id, url: doc.webViewLink, file_name: `Brief v${version}.0`, mime_type: doc.mimeType });
    return NextResponse.json({ url: doc.webViewLink, version, folder: folder.url });
  } catch (e) {
    console.error("[os content brief] failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return jsonError(e instanceof Error && /route/.test(e.message) ? e.message : driveError(e), 502);
  }
}
