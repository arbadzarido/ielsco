import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureFolder } from "./drive";
import { matchRoute, type FolderRoute } from "./routes";
import { contentFolderName, projectCode } from "./content";

// The Drive folder of one content item, inside the approved HQ Creative folder:
//   Content Requests / <PROJECT> / <PROJECT>_<YYYY-MM-DD>_<PLATFORM>_<Title>_<MKT-ID> /
//     Brief · References · Working Files · Round 1 · Round 2 … · Publication Proof
// The final round is marked Final in Company OS (files are never moved). Found again by name, so never duplicated.

export const SUBFOLDER: Record<string, (round: number) => string> = {
  brief: () => "Brief", reference: () => "References", working: () => "Working Files", delivery: (r) => `Round ${Math.max(1, r)}`, proof: () => "Publication Proof",
};

export interface ContentItemRow { id: string; title: string; planned_publish_date: string | null; channel: string | null; related_project_id: string | null; drive_folder_id: string | null; drive_folder_url: string | null }

export async function ensureContentFolder(supabase: SupabaseClient, service: SupabaseClient, c: ContentItemRow): Promise<{ id: string; url: string; name: string }> {
  if (c.drive_folder_id) return { id: c.drive_folder_id, url: c.drive_folder_url ?? `https://drive.google.com/drive/folders/${c.drive_folder_id}`, name: "" };
  const [{ data: project }, { data: routes }] = await Promise.all([
    c.related_project_id ? supabase.from("os_projects").select("name, portfolio_key").eq("id", c.related_project_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("os_folder_routes").select("id, company_code, division_id, doc_type, sensitivity, drive_folder_id, folder_name, status").eq("status", "approved").eq("company_code", "HQ"),
  ]);
  const route = matchRoute((routes ?? []) as FolderRoute[], { company: "HQ", division: "DIV-04", docType: "REF", sensitivity: "Internal" });
  if (!route) throw new Error("No approved HQ Creative folder route. A founder approves it in Admin → Drive folder routes.");
  const code = projectCode((project as { portfolio_key?: string } | null)?.portfolio_key, (project as { name?: string } | null)?.name);
  const name = contentFolderName({ project: code, date: c.planned_publish_date, platform: c.channel, title: c.title, requestId: c.id });
  const root = await ensureFolder("Content Requests", route.drive_folder_id);
  const proj = await ensureFolder(code, root.id);
  const folder = await ensureFolder(name, proj.id);
  await service.rpc("os_content_set_drive", { p_item: c.id, p_folder_id: folder.id, p_folder_url: folder.webViewLink, p_folder_name: name, p_brief_url: null });
  return { id: folder.id, url: folder.webViewLink, name };
}
