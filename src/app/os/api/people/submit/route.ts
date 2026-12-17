import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { PEOPLE_FIELDS, SEALED_COLUMN } from "@/lib/os/people-fields";
import { peopleSealReady, sealPeople } from "@/lib/os/people-private";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The secure people form. The person writes only their own row (os_people_private_submit checks who is calling), and
// sensitive values are encrypted here, before they reach the database. The response is a confirmation only: it never
// echoes what was submitted. Nothing in the body is logged.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  if (!peopleSealReady()) return jsonError("The secure form isn't available yet. Please try again later.", 503);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Fill in the form first.");
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const out: Record<string, unknown> = { consent: body.consent === true };
  for (const f of PEOPLE_FIELDS) {
    const v = str(f.key);
    if (f.required && !v) return jsonError(`${f.label} is required.`);
    if (v && f.max && v.length > f.max) return jsonError(`${f.label} is too long.`);
    if (!v) { out[SEALED_COLUMN[f.key] ?? f.key] = null; continue; }
    if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return jsonError("Check the email address.");
    if (f.type === "tel" && !/^\+?[0-9 ()-]{8,20}$/.test(v)) return jsonError("Check the WhatsApp number (digits, with country code if outside Indonesia).");
    if (f.type === "url" && !/^https:\/\/(www\.)?linkedin\.com\//i.test(v)) return jsonError("The LinkedIn link should start with https://www.linkedin.com/");
    if (f.key === "instagram_handle" && !/^@?[A-Za-z0-9._]{1,30}$/.test(v)) return jsonError("Check the Instagram handle.");
    if (f.key === "semester" && !(Number(v) >= 1 && Number(v) <= 16)) return jsonError("Semester should be between 1 and 16.");
    if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return jsonError("Check the date of birth.");
    out[SEALED_COLUMN[f.key] ?? f.key] = f.sealed ? sealPeople(v) : v;
  }
  const dob = str("birth_date");
  if (dob) {
    const d = new Date(`${dob}T00:00:00Z`); const now = new Date();
    const age = now.getUTCFullYear() - d.getUTCFullYear() - (now < new Date(Date.UTC(now.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) ? 1 : 0);
    if (!(age >= 10 && age <= 90)) return jsonError("Check the date of birth.");
    out.is_minor = age < 18;
  } else out.is_minor = null;
  const { data, error } = await auth.supabase.rpc("os_people_private_submit", { p: out });
  if (error) {
    const m = error.message;
    return jsonError(/Consent|legal name|WhatsApp|Sign in/.test(m) ? m : "Couldn't save the form. Please try again.", /Sign in/.test(m) ? 401 : 400);
  }
  return NextResponse.json({ ok: true, submitted_at: data }, { headers: { "Cache-Control": "no-store" } });
}
