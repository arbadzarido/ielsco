// Step Up payment service (server-only). Same gateway, signature check, status re-read and reconcile as IELScourse
// (src/lib/ielscourse/payments.ts); prices, capacity and fulfilment live in Postgres
// (supabase/migrations/20270111000000_step_up.sql). New checkouts also need the Company OS switch stepup_settings.checkout_open.
// docs/STEP-UP.md.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { adminClient } from "@/lib/integrations/elco";
import { classify, signatureOk } from "@/lib/payments/midtrans";
import {
  canonicalSite, COURSE_ORDER_TTL_MIN, courseGateway, createSnap, fetchCourseStatus, newStepUpOrderId, serverKeyFor, STEPUP_ORDER_ID_RE,
  type CourseEnv, type Gateway,
} from "@/lib/payments/gateway";

export class StepUpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

type OrderRow = {
  order_id: string; registration_id: string; package_code: string; item_name: string; list_price_idr: number; amount_idr: number; early_bird: boolean;
  environment: CourseEnv; status: string; invoice_no: string; receipt_no: string | null; snap_token: string | null; snap_redirect_url: string | null;
  expires_at: string | null; paid_at: string | null; created_at: string; payment_type: string | null;
};

function db(): SupabaseClient {
  const c = adminClient();
  if (!c) throw new StepUpError(503, "server_not_configured", "Checkout isn't available right now.");
  return c;
}

export const orderOut = (o: OrderRow) => ({
  order_id: o.order_id, registration_id: o.registration_id, package_code: o.package_code, item_name: o.item_name, list_price_idr: o.list_price_idr,
  amount_idr: o.amount_idr, early_bird: o.early_bird, status: o.status, invoice_no: o.invoice_no, receipt_no: o.receipt_no,
  expires_at: o.expires_at, paid_at: o.paid_at, created_at: o.created_at, payment_type: o.payment_type,
});

const MESSAGES: Record<string, [number, string]> = {
  not_found: [404, "We couldn't find your registration."],
  already_paid: [409, "This registration is already paid."],
  not_submitted: [409, "Please finish and submit your registration first."],
  checkout_closed: [409, "Payment for Step Up isn't open yet. Your registration is saved and we'll tell you when it opens."],
  cohort_not_open: [409, "Registration for this cohort isn't open right now."],
  package_unavailable: [409, "That package isn't available. Please choose another."],
  cohort_full: [409, "This cohort is full. Your registration is saved; we'll offer you the next cohort."],
  elite_full: [409, "Elite places for this cohort are taken. You can choose Professional, or wait for the next cohort."],
};
function fromDb(message: string): StepUpError {
  const code = Object.keys(MESSAGES).find((k) => message.includes(k));
  if (code) return new StepUpError(MESSAGES[code][0], code, MESSAGES[code][1]);
  console.error("[stepup] db error", message.slice(0, 200));
  return new StepUpError(500, "order_failed", "Couldn't start the payment. Please try again.");
}

export async function stepUpConfig() {
  const c = adminClient();
  const { gateway } = courseGateway();
  const { data } = c ? await c.from("stepup_settings").select("registration_open, checkout_open").eq("id", true).maybeSingle() : { data: null };
  const open = Boolean(gateway && data?.checkout_open);
  return open && gateway ? { checkout_open: true, client_key: gateway.clientKey, snap_js: gateway.snapJs, environment: gateway.env } : { checkout_open: false };
}

export async function startStepUpCheckout(user: User, registrationId: string) {
  const { gateway: g } = courseGateway();
  if (!g) throw new StepUpError(503, "payments_unavailable", "Online payment isn't available right now. Please try again later.");
  const c = db();
  const { data, error } = await c.rpc("stepup_create_order", {
    p_user: user.id, p_registration: registrationId, p_order_id: newStepUpOrderId(), p_environment: g.env, p_ttl_min: COURSE_ORDER_TTL_MIN,
  });
  if (error) throw fromDb(error.message);
  const o = data as OrderRow;
  const checkout = { client_key: g.clientKey, snap_js: g.snapJs, environment: g.env };
  if (o.snap_token) return { order: orderOut(o), token: o.snap_token, redirect_url: o.snap_redirect_url, ...checkout };
  const { data: profile } = await c.from("stepup_registrations").select("full_name").eq("id", registrationId).maybeSingle();
  const site = canonicalSite();
  try {
    const snap = await createSnap(g, {
      orderId: o.order_id, amount: Number(o.amount_idr), itemId: `stepup-${o.package_code}`, itemName: o.item_name, product: o.package_code,
      customField: `product:stepup_${o.package_code}`,
      customer: { firstName: profile?.full_name || "Step Up participant", email: user.email ?? "" },
      finishUrl: `${site}/dashboard/step-up?order_id=${o.order_id}`,
      notificationUrl: `${site}/api/payments/midtrans/notification`,
    });
    await c.rpc("stepup_order_snap", { p_order_id: o.order_id, p_token: snap.token, p_redirect: snap.redirect_url });
    console.info(`[stepup] order ${o.order_id} package=${o.package_code} amount=${o.amount_idr} env=${g.env}`);
    return { order: orderOut({ ...o, status: "pending" }), token: snap.token, redirect_url: snap.redirect_url, ...checkout };
  } catch (e) {
    await c.rpc("stepup_order_snap", { p_order_id: o.order_id, p_token: null, p_redirect: null });
    console.warn(`[stepup] snap create failed ${o.order_id}: ${(e as Error).message}`);
    throw new StepUpError(502, "checkout_failed", "Couldn't open the payment window. Please try again.");
  }
}

type Source = "notification" | "return" | "reconcile" | "admin";

async function logEvent(c: SupabaseClient, orderId: string, source: Source, st: Record<string, unknown> | null, valid: boolean | null, outcome: string) {
  const dedupe = source === "notification" && st ? `${orderId}|${st.transaction_id ?? ""}|${st.transaction_status ?? ""}|${st.status_code ?? ""}|${outcome}` : null;
  const row = {
    order_id: orderId.slice(0, 80), source, transaction_status: (st?.transaction_status as string) ?? null, fraud_status: (st?.fraud_status as string) ?? null,
    status_code: st?.status_code != null ? String(st.status_code).slice(0, 8) : null, midtrans_transaction_id: (st?.transaction_id as string) ?? null,
    signature_valid: valid, outcome, dedupe_key: dedupe,
  };
  const { error } = dedupe ? await c.from("stepup_payment_events").upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true }) : await c.from("stepup_payment_events").insert(row);
  if (error) console.warn(`[stepup] event log failed ${orderId}: ${error.message}`);
}

async function applyFromMidtrans(c: SupabaseClient, g: Gateway, orderId: string, source: Source): Promise<string> {
  const st = await fetchCourseStatus(g, orderId);
  let outcome: string;
  if (!st) outcome = "no_transaction";
  else if (String(st.order_id) !== orderId) outcome = "order_mismatch";
  else {
    const { data, error } = await c.rpc("stepup_apply_payment", {
      p_order_id: orderId, p_result: classify(st as { transaction_status?: string; fraud_status?: string }),
      p_gross_amount: Number(st.gross_amount), p_currency: (st.currency as string) || "IDR",
      p_transaction_id: (st.transaction_id as string) ?? null, p_payment_type: (st.payment_type as string) ?? null,
      p_transaction_status: (st.transaction_status as string) ?? null, p_fraud_status: (st.fraud_status as string) ?? null,
    });
    if (error) throw new Error(`apply_failed: ${error.message}`);
    outcome = data as string;
  }
  if (source !== "notification") await logEvent(c, orderId, source, st, null, outcome);
  return outcome;
}

const verifyGateway = (env: CourseEnv): Gateway | null => {
  const g = courseGateway({ ...process.env, IELSCOURSE_CHECKOUT_ENABLED: "true" }).gateway;
  return g && g.env === env ? g : null;
};

// Midtrans HTTP notification for an IELS-S- order. 200 processed (duplicates included), 403 bad signature, 404 unknown order,
// 503 Midtrans unreachable or this environment isn't configured (Midtrans retries).
export async function handleStepUpNotification(n: Record<string, unknown>): Promise<{ status: number; outcome: string }> {
  const c = db();
  const orderId = String(n.order_id ?? "");
  const { data: o } = STEPUP_ORDER_ID_RE.test(orderId)
    ? await c.from("stepup_orders").select("order_id, environment").eq("order_id", orderId).maybeSingle()
    : { data: null };
  if (!o) {
    await logEvent(c, orderId || "-", "notification", n, false, "unknown_order");
    return { status: 404, outcome: "unknown_order" };
  }
  const key = serverKeyFor(o.environment as CourseEnv);
  const g = verifyGateway(o.environment as CourseEnv);
  if (!key || !g) return { status: 503, outcome: "gateway_not_configured" };
  if (!signatureOk(n, key)) {
    await logEvent(c, orderId, "notification", n, false, "bad_signature");
    console.warn(`[stepup] notification rejected: bad signature ${orderId}`);
    return { status: 403, outcome: "bad_signature" };
  }
  let outcome: string;
  try {
    outcome = await applyFromMidtrans(c, g, orderId, "notification");
  } catch (e) {
    console.warn(`[stepup] notification ${orderId}: ${(e as Error).message}`);
    return { status: 503, outcome: "status_unavailable" };
  }
  await logEvent(c, orderId, "notification", n, true, outcome);
  return { status: 200, outcome };
}

// The participant's own order, re-checked with Midtrans while open (a redirect is never proof of payment).
export async function getMyStepUpOrder(user: User, orderId: string, refresh: boolean) {
  const c = db();
  const { data } = await c.from("stepup_orders").select("*").eq("order_id", orderId).eq("user_id", user.id).maybeSingle();
  if (!data) throw new StepUpError(404, "not_found", "Order not found.");
  let o = data as OrderRow;
  const g = verifyGateway(o.environment);
  if (refresh && g && ["created", "pending"].includes(o.status) && o.snap_token) {
    try {
      await applyFromMidtrans(c, g, orderId, "return");
      o = (await c.from("stepup_orders").select("*").eq("order_id", orderId).single()).data as OrderRow;
    } catch (e) { console.warn(`[stepup] refresh ${orderId}: ${(e as Error).message}`); }
  }
  return orderOut(o);
}

// Re-check open orders whose notification may have been missed, then expire abandoned ones. Never throws.
export async function stepUpDailyJob() {
  const c = adminClient();
  if (!c) return { checked: 0, changed: 0, expired: 0 };
  const since = new Date(Date.now() - 3 * 864e5).toISOString(), quiet = new Date(Date.now() - 60_000).toISOString();
  const { data } = await c.from("stepup_orders").select("order_id, environment").in("status", ["created", "pending"]).not("snap_token", "is", null)
    .gt("created_at", since).lt("updated_at", quiet).order("created_at", { ascending: false }).limit(200);
  let changed = 0;
  for (const r of data ?? []) {
    const g = verifyGateway(r.environment as CourseEnv);
    if (!g) continue;
    try {
      const out = await applyFromMidtrans(c, g, r.order_id, "reconcile");
      if (!["no_transaction", "pending", "already_paid", "ignored_stale"].includes(out)) changed++;
    } catch { /* next run */ }
  }
  const { data: expired } = await c.rpc("stepup_expire_stale");
  return { checked: data?.length ?? 0, changed, expired: expired ?? 0 };
}
