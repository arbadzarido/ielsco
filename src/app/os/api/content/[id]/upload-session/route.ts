import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { createUploadSession, driveError, ensureFolder } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { SUBFOLDER, ensureContentFolder } from "@/lib/os/content-drive";
import { deliverableName } from "@/lib/os/content";
import { allowedUpload } from "@/lib/os/submissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Starts a direct-to-Drive upload for one file of a content item. Checks who may upload what at which stage, makes
// sure the item's folder and the right subfolder exist, and returns a single-use Google upload URL. The browser sends
// the file straight to Google (no Vercel body limit), then calls upload-complete. Up to 2 GB per file.
const MAX = 2 * 1024 * 1024 * 1024;
const RULES: Record<string, { role: string[]; stages: string[] }> = {
  reference: { role: ["marketing", "reviewer", "creative"], stages: ["draft", "brief_revision", "brief_review", "brief_approved", "assigned", "in_production", "delivery_revision"] },
  working: { role: ["creative"], stages: ["assigned", "in_production", "delivery_review", "delivery_revision", "final_approved"] },
  delivery: { role: ["creative"], stages: ["assigned", "in_production", "delivery_revision"] },
  proof: { role: ["growth"], stages: ["final_approved", "scheduled", "published"] },
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { name?: string; mime?: string; size?: number; kind?: string } | null;
  const kind = body?.kind ?? "";
  const rule = RULES[kind];
  if (!rule) return jsonError("Choose what you are uploading.");
  const name = (body?.name ?? "").trim();
  const size = Number(body?.size ?? 0);
  if (!name || name.length > 250) return jsonError("The file needs a name.");
  if (!(size > 0) || size > MAX) return jsonError("Files can be up to 2 GB.");
  if (!allowedUpload(name, body?.mime ?? "")) return jsonError(`${name}: this file type isn't accepted.`);

  const { data: roles } = await supabase.rpc("os_content_role", { p_item: id });
  if (!rule.role.some((r) => ((roles as string[] | null) ?? []).includes(r))) return jsonError("You can't upload this kind of file to this content.", 403);
  const { data: c } = await supabase.from("os_campaign_items").select("id, title, planned_publish_date, channel, related_project_id, drive_folder_id, drive_folder_url, workflow_stage, delivery_round").eq("id", id).maybeSingle();
  if (!c?.workflow_stage) return jsonError("Content not found.", 404);
  if (!rule.stages.includes(c.workflow_stage)) return jsonError(`Uploads of this kind aren't possible while the content is "${String(c.workflow_stage).replace(/_/g, " ")}".`, 400);

  const service = osServiceClient();
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return jsonError("Google Drive isn't connected yet (Admin → Integration health).", 503);
  const origin = req.headers.get("origin") ?? new URL(req.url).origin;
  const round = kind === "delivery" ? Math.max(1, c.delivery_round ?? 0) : 0;
  try {
    const folder = await ensureContentFolder(supabase, service, c);
    const sub = await ensureFolder(SUBFOLDER[kind](round), folder.id);
    const fileName = kind === "delivery" ? deliverableName(c.id, round, name) : name;
    const uploadUrl = await createUploadSession(fileName, body?.mime || "application/octet-stream", size, sub.id, origin);
    return NextResponse.json({ uploadUrl, folderId: sub.id, round, fileName });
  } catch (e) {
    console.error("[os content upload-session] failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return jsonError(e instanceof Error && /route/.test(e.message) ? e.message : driveError(e), 502);
  }
}
