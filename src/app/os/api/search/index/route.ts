import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { writerDrive } from "@/lib/os/drive-oauth";
import { osServiceClient } from "@/lib/os/server";
import { indexDocuments } from "@/lib/os/search-indexer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Founders only: read the text of documents that are new or changed in Drive ("Index documents now"), or rebuild the
// whole search index ({ rebuild: true }). Nothing in Drive is changed.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Not allowed.", 403);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { data: founder } = await auth.supabase.rpc("os_is_founder");
  if (!founder) return jsonError("Founders only.", 403);
  const body = (await req.json().catch(() => ({}))) as { rebuild?: unknown; limit?: unknown };
  if (body.rebuild === true) {
    const { data, error } = await auth.supabase.rpc("os_search_reindex");
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ rebuilt: data });
  }
  const service = osServiceClient();
  if (!service) return jsonError("The server has no service key, so documents can't be read.", 409);
  try {
    const drive = await writerDrive().catch(() => null);
    const run = await indexDocuments(service, drive, { limit: typeof body.limit === "number" ? body.limit : 25 });
    return NextResponse.json(run);
  } catch (e) {
    console.error("[search] index documents", (e as Error).message);
    return jsonError("Indexing failed. Try again in a minute.", 500);
  }
}
