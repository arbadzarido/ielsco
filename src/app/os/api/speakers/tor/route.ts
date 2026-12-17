import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { createDocFromHtml, driveError, ensureFolder } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { matchRoute, type FolderRoute } from "@/lib/os/routes";
import { TOR_FIELDS, renderTorHtml, torTitle, type TorInput } from "@/lib/os/speaker-tor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Generates a speaker TOR as an editable Google Doc in the responsible division's documents folder (subfolder
// "Speaker TOR"), registers it in Documents and links it to the approach. Reads go through the caller's session, so
// only people who may edit the speaker tracker can generate one. mode "preview" returns the HTML without Drive.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase, personId } = auth;
  const body = (await req.json().catch(() => null)) as { approach_id?: string; inputs?: Record<string, unknown>; mode?: string } | null;
  const id = String(body?.approach_id ?? "");
  if (!/^SPA-\d{4,}$/.test(id)) return jsonError("Choose an approach.");
  const { data: canEdit } = await supabase.rpc("os_speakers_access", { p_level: "edit" });
  if (canEdit !== true) return jsonError("Only Operations, People, managers and founders can generate a TOR.", 403);
  const { data: a } = await supabase.from("os_speaker_approaches").select("id, speaker_id, programme, session_label, topic, responsible_division, pic_person_id, fee_basis, tor_document_id").eq("id", id).maybeSingle();
  if (!a) return jsonError("Approach not found.", 404);
  const [{ data: s }, { data: pic }] = await Promise.all([
    supabase.from("os_speakers").select("full_name, position, organization").eq("id", a.speaker_id).maybeSingle(),
    a.pic_person_id ? supabase.from("os_people").select("full_name").eq("id", a.pic_person_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!s) return jsonError("Speaker not found.", 404);
  const raw = body?.inputs ?? {};
  const inp: Record<string, string> = {};
  for (const f of TOR_FIELDS) { const x = typeof raw[f.key] === "string" ? (raw[f.key] as string).trim() : ""; if (x.length > 4000) return jsonError(`${f.label} is too long.`); inp[f.key] = x; }
  const input: TorInput = { ...inp, programme: a.programme, session_title: inp.session_title || a.session_label || a.topic || "", fee_basis: a.fee_basis ?? undefined,
    speaker_name: s.full_name, speaker_position: s.position, speaker_organization: s.organization, pic_name: (pic as { full_name?: string } | null)?.full_name ?? null };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const html = renderTorHtml(input, today);
  const title = torTitle(input);
  if (body?.mode === "preview") return NextResponse.json({ html, title });

  const service = osServiceClient();
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return jsonError("Google Drive isn't connected yet (Admin → Integration health).", 503);
  const { data: routes } = await supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved");
  const rs = (routes ?? []) as FolderRoute[];
  const route = matchRoute(rs, { company: "IEL", division: a.responsible_division, docType: "REF", sensitivity: "Internal" })
    ?? matchRoute(rs, { company: "HQ", division: a.responsible_division, docType: "REF", sensitivity: "Internal" });
  if (!route) return jsonError("No approved Drive folder for this division's documents yet. A founder approves one in Admin → Drive folder routes.", 409);
  const company = route.company_code;
  const { data: doc, error } = await supabase.from("os_documents").insert({ title: title.slice(0, 300), company_code: company, division_id: a.responsible_division, doc_type: "REF", sensitivity: "Internal", category: "Speaker TOR", owner_person_id: personId, status: "Draft" }).select("id").single();
  if (error || !doc) return jsonError("You can't create documents for this division.", 403);
  try {
    const folder = await ensureFolder("Speaker TOR", route.drive_folder_id);
    const f = await createDocFromHtml(title, html, folder.id);
    await service.from("os_documents").update({ drive_file_id: f.id, drive_url: f.webViewLink, drive_mime_type: f.mimeType, drive_folder_id: folder.id, folder_route_id: route.id, drive_modified_at: f.modifiedTime, inputs: { approach_id: id, ...inp } }).eq("id", doc.id);
    const { error: upErr } = await supabase.from("os_speaker_approaches").update({ tor_document_id: doc.id, tor_url: f.webViewLink, tor_status: "drafting" }).eq("id", id);
    if (upErr) console.error("[os speakers tor] link failed", upErr.code);
    await service.from("os_audit_log").insert({ actor_person_id: personId, action: "document.generate", target_type: "document", target_id: doc.id, detail: { kind: "speaker_tor", approach_id: id } });
    return NextResponse.json({ id: doc.id, url: f.webViewLink });
  } catch (e) {
    console.error("[os speakers tor] drive step failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    await service.from("os_documents").delete().eq("id", doc.id);
    return jsonError(driveError(e), 502);
  }
}
