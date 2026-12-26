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
// Then the monthly manager report: compile this month (and last month during the first three days of a month, so work
// closed on the last evening still counts), then send the open-task reminders.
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
    const managers = await managerReports(service);
    const out = { rebuilt, docs, reviews, managers };
    console.info(`[search] nightly ${JSON.stringify(out)}`);
    return NextResponse.json(out);
  } catch (e) {
    console.error("[search] nightly", (e as Error).message);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

// Monthly manager report (founders only) and open-task reminders. A failure here is logged and never stops the search job.
async function managerReports(service: NonNullable<ReturnType<typeof osServiceClient>>) {
  try {
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // Jakarta date
    const month = `${today.slice(0, 7)}-01`;
    const months = [month];
    if (Number(today.slice(8, 10)) <= 3) {
      const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1);
      months.unshift(d.toISOString().slice(0, 10));
    }
    const compiled: Record<string, number> = {};
    for (const m of months) {
      const { data, error } = await service.rpc("os_manager_reports_compile", { p_month: m });
      if (error) throw new Error(error.message);
      compiled[m.slice(0, 7)] = Number(data ?? 0);
    }
    const { data: reminders, error } = await service.rpc("os_manager_reminders_sweep");
    if (error) throw new Error(error.message);
    return { compiled, reminders };
  } catch (e) {
    console.error("[manager-reports] nightly", (e as Error).message);
    return { error: (e as Error).message.slice(0, 200) };
  }
}
