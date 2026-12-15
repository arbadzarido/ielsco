import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { writerDrive } from "@/lib/os/drive-oauth";
import { osServiceClient } from "@/lib/os/server";
import { indexDocuments } from "@/lib/os/search-indexer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel Cron (vercel.json), nightly: rebuild the Company OS search index (picks up renamed people, projects and
// divisions everywhere) and read the text of documents that are new or changed in Drive.
// Vercel sends Authorization: Bearer $CRON_SECRET. Without CRON_SECRET set the job refuses to run.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (secret.length < 16 || given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const service = osServiceClient();
  if (!service) return NextResponse.json({ error: "no_service_key" }, { status: 500 });
  try {
    const drive = await writerDrive().catch(() => null);
    const docs = await indexDocuments(service, drive, { limit: 60, budgetMs: 40_000 });
    const { data: rebuilt, error } = await service.rpc("os_search_reindex");
    if (error) throw new Error(error.message);
    // Overdue reviews: one reminder per reviewer (the queues do the same when someone opens them).
    const { data: reviews } = await service.rpc("os_qc_sweep");
    const out = { rebuilt, docs, reviews };
    console.info(`[search] nightly ${JSON.stringify(out)}`);
    return NextResponse.json(out);
  } catch (e) {
    console.error("[search] nightly", (e as Error).message);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
