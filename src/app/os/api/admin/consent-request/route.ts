import { NextResponse } from "next/server";
import { Resend } from "resend";
import { jsonError, requireOsPerson } from "@/lib/os/api";
import { osServiceClient } from "@/lib/os/server";
import { CONSENT_SUBJECT, consentRequestText } from "@/lib/consent-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One-time marketing-consent request (A-14). Founders only.
// GET: aggregate counts. POST { count: 1..50, confirm: "SEND" }: sends to that many eligible accounts, each at most once
// (the log row is written before the send; a failure is never retried). Returns counts only, never addresses.

async function founderOnly() {
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { data: founder } = await auth.supabase.rpc("os_is_founder");
  if (!founder) return jsonError("Founders only.", 403);
  const service = osServiceClient();
  if (!service) return jsonError("SUPABASE_SERVICE_ROLE_KEY isn't set on this deployment.", 503);
  return { ...auth, service };
}

export async function GET() {
  const ctx = await founderOnly();
  if (ctx instanceof NextResponse) return ctx;
  const { data, error } = await ctx.service.rpc("consent_request_stats");
  if (error) return jsonError("Couldn't read the counts.", 500);
  return NextResponse.json({ ...data, email_configured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) });
}

export async function POST(req: Request) {
  const ctx = await founderOnly();
  if (ctx instanceof NextResponse) return ctx;
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return jsonError("Email isn't configured (RESEND_API_KEY and EMAIL_FROM).", 503);
  const body = await req.json().catch(() => ({}));
  const count = Number(body?.count);
  if (body?.confirm !== "SEND" || !Number.isInteger(count) || count < 1 || count > 50) {
    return jsonError('Send { "count": 1-50, "confirm": "SEND" }.');
  }

  const { data: people, error } = await ctx.service.rpc("consent_request_candidates", { n: count });
  if (error) return jsonError("Couldn't list eligible accounts.", 500);
  const resend = new Resend(key);
  let sent = 0, failed = 0, skipped = 0;
  for (const p of (people ?? []) as { user_id: string; email: string; first_name: string | null }[]) {
    // Claim first: a second click or a parallel request can't send to the same person.
    const { data: claimed } = await ctx.service.from("consent_request_log")
      .upsert({ user_id: p.user_id, status: "sending", sent_by: ctx.personId }, { onConflict: "user_id", ignoreDuplicates: true })
      .select("user_id");
    if (!claimed?.length) { skipped++; continue; }
    try {
      const { data, error: sendError } = await resend.emails.send({
        from, to: [p.email], subject: CONSENT_SUBJECT, text: consentRequestText(p.first_name),
      });
      if (sendError) throw new Error(sendError.name);
      await ctx.service.from("consent_request_log").update({ status: "sent", provider_id: data?.id ?? null, sent_at: new Date().toISOString() }).eq("user_id", p.user_id);
      sent++;
    } catch (e) {
      console.error("[consent-request] send failed", (e as Error).message);
      await ctx.service.from("consent_request_log").update({ status: "failed" }).eq("user_id", p.user_id);
      failed++;
    }
  }
  return NextResponse.json({ requested: count, sent, failed, skipped });
}
