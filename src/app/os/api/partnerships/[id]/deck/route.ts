import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { copyFile, driveError, ensureFolder } from "@/lib/os/drive";
import { driveConnection, oauthConfigured } from "@/lib/os/drive-oauth";
import { matchRoute, type FolderRoute } from "@/lib/os/routes";
import { PARTNER_DECKS, deckCopyName, partnershipFolderName } from "@/lib/os/partnerships";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Copies one of the approved Partnership Slides masters into the partnership's own Drive folder
// (<Business folder>/Partnerships/<OPP-ID Organisation>/) and records it as a new "deck" version. The master itself is
// only read, never edited. If the connected account can't read the master, the caller gets Google's "Make a copy" link
// instead, and nothing is recorded.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { deckId?: string } | null;
  const deck = PARTNER_DECKS.find((d) => d.id === body?.deckId);
  if (!deck) return jsonError("Choose one of the approved partnership decks.");
  const { data: canEdit } = await supabase.rpc("os_partnership_can_edit", { p_id: id });
  if (!canEdit) return jsonError("Only the partnership's PIC or Business can do this.", 403);
  const { data: x } = await supabase.from("os_partnerships").select("id, organisation, company_code, drive_folder_id, drive_folder_url").eq("id", id).maybeSingle();
  if (!x) return jsonError("Partnership not found.", 404);
  const fallback = `https://docs.google.com/presentation/d/${deck.id}/copy`;
  const service = osServiceClient();
  if (!service || !oauthConfigured() || !(await driveConnection().catch(() => null))) return NextResponse.json({ fallback, reason: "Google Drive isn't connected, so make the copy yourself." });
  try {
    let folderId = x.drive_folder_id as string | null, folderUrl = x.drive_folder_url as string | null;
    if (!folderId) {
      const { data: routes } = await supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved");
      const all = (routes ?? []) as FolderRoute[];
      const route = matchRoute(all, { company: "HQ", division: "DIV-06", docType: "PRP", sensitivity: "Confidential" })
        ?? matchRoute(all, { company: x.company_code, division: "DIV-06", docType: "PRP", sensitivity: "Confidential" });
      if (!route) return NextResponse.json({ fallback, reason: "No approved Business Drive folder yet (Admin → Drive folder routes), so make the copy yourself and add its link as a deck version." });
      const root = await ensureFolder("Partnerships", route.drive_folder_id);
      const own = await ensureFolder(partnershipFolderName(x.id, x.organisation), root.id);
      folderId = own.id; folderUrl = own.webViewLink;
      await service.rpc("os_partnership_set_drive", { p_id: x.id, p_folder_id: folderId, p_folder_url: folderUrl });
    }
    let copy;
    try { copy = await copyFile(deck.id, deckCopyName(x.id, x.organisation, deck.name), folderId!); }
    catch (e) {
      const code = (e as { code?: number })?.code;
      if (code === 403 || code === 404) return NextResponse.json({ fallback, folderUrl, reason: "The connected account can't read this master, so make the copy yourself into the partnership folder." });
      throw e;
    }
    const { error } = await supabase.rpc("os_partnership_add_version", { p_partnership: x.id, p_kind: "deck", p_title: deck.name, p_url: copy.webViewLink, p_summary: "Copied from the approved master", p_status: "draft" });
    if (error) throw error;
    return NextResponse.json({ url: copy.webViewLink, folderUrl });
  } catch (e) {
    console.error("[os partnership deck] failed", (e as { code?: number })?.code ?? (e as Error)?.message);
    return jsonError(driveError(e), 502);
  }
}
