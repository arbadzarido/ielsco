import { NextResponse } from "next/server";
import { z } from "zod";
import { sessionUser } from "@/lib/membership/server";
import { adminClient, isSameSiteRequest } from "@/lib/integrations/elco";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

// IELScourse registration: what the learner tells us before the order summary. Saved for the signed-in learner only (the
// table has no client write access); the order then references it. With `waitlist: true` (no open group fits) the learner
// joins the waiting list for that package and level instead, and nothing is charged.
const Body = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  whatsapp: z.string().trim().regex(/^\+?[0-9][0-9 ()-]{6,22}$/),
  current_level: z.enum(["A1", "A2", "B1", "B2", "C1", "unsure"]),
  placement_level: z.enum(["A1", "A2", "B1", "B2", "C1"]).nullish(),
  placement_score: z.number().int().min(0).max(100).nullish(),
  transition: z.enum(["A1-A2", "A2-B1", "B1-B2", "B2-C1"]),
  purpose: z.enum(["study", "work", "daily", "personal", "other"]),
  purpose_other: z.string().trim().max(200).nullish(),
  main_skill: z.enum(["speaking", "listening", "reading", "writing", "grammar", "overall"]),
  package: z.enum(["collective", "studio", "one"]),
  preferred_schedule: z.string().trim().max(300).nullish(),
  waitlist: z.boolean().optional(),
});

export async function POST(request: Request) {
  if (!isSameSiteRequest(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized", message: "Please sign in first." }, { status: 401, headers: noStore });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return NextResponse.json({ error: "bad_request", field, message: field === "whatsapp" ? "Enter a WhatsApp number with digits only, e.g. +62 812 3456 7890." : "Please check the highlighted answer." }, { status: 400, headers: noStore });
  }
  const c = adminClient();
  if (!c) return NextResponse.json({ error: "server_not_configured", message: "Registration isn't available right now." }, { status: 503, headers: noStore });
  const { waitlist, ...b } = parsed.data;
  // "Not sure" without a placement result is allowed: the transition they picked stands and the tutor confirms it.
  const row = {
    student_id: user.id, full_name: b.full_name, email: b.email.toLowerCase(), whatsapp: b.whatsapp, current_level: b.current_level,
    placement_level: b.placement_level ?? null, placement_score: b.placement_score ?? null, transition: b.transition, purpose: b.purpose,
    purpose_other: b.purpose === "other" ? b.purpose_other || null : null, main_skill: b.main_skill, package: b.package,
    preferred_schedule: b.preferred_schedule || null, status: waitlist ? "waitlisted" : "submitted", updated_at: new Date().toISOString(),
  };
  // One open registration per learner: a learner who goes back and changes an answer updates it instead of adding rows.
  const { data: open } = await c.from("course_registrations").select("id").eq("student_id", user.id).in("status", ["submitted", "waitlisted"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const res = open
    ? await c.from("course_registrations").update(row).eq("id", open.id).select("id, status").single()
    : await c.from("course_registrations").insert(row).select("id, status").single();
  if (res.error || !res.data) {
    console.error("[ielscourse] registration", res.error?.message?.slice(0, 200));
    return NextResponse.json({ error: "save_failed", message: "Couldn't save your registration. Please try again." }, { status: 500, headers: noStore });
  }
  if (waitlist) {
    const { data: w } = await c.from("course_waitlist").select("id").eq("product", b.package).eq("student_id", user.id).eq("status", "waiting").maybeSingle();
    const wl = { preferred_times: b.preferred_schedule?.slice(0, 300) || null, level: b.transition, registration_id: res.data.id };
    const { error } = w ? await c.from("course_waitlist").update(wl).eq("id", w.id)
      : await c.from("course_waitlist").insert({ ...wl, product: b.package, student_id: user.id });
    if (error) console.warn("[ielscourse] waitlist", error.message.slice(0, 200));
  }
  // Keep the learner's profile WhatsApp/level in step when they have none yet (never overwrites what they set).
  await c.from("users").update({ phone: b.whatsapp }).eq("id", user.id).is("phone", null).then(() => undefined, () => undefined);
  return NextResponse.json({ registration: res.data }, { headers: noStore });
}
