import { NextResponse } from "next/server";
import { jsonError, requireOsPerson, sameOrigin } from "@/lib/os/api";
import { unsealPeople } from "@/lib/os/people-private";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Decrypts one person's encrypted fields for someone allowed by RLS, and records the reveal (who, whose, when).
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad request", 400);
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;
  const body = (await req.json().catch(() => null)) as { person?: string } | null;
  const person = String(body?.person ?? "");
  if (!/^PPL-\d{4,}$/.test(person)) return jsonError("Choose a person.");
  const { data, error } = await supabase.from("os_people_private").select("phone_sealed, personal_email_sealed, birth_date_sealed, emergency_sealed").eq("person_id", person).maybeSingle();
  if (error || !data) return jsonError("Not found or not allowed.", 404);
  const { error: logErr } = await supabase.rpc("os_people_private_log", { p_person: person, p_action: "reveal" });
  if (logErr) return jsonError("Not allowed.", 403);
  return NextResponse.json({
    phone: unsealPeople(data.phone_sealed), personal_email: unsealPeople(data.personal_email_sealed),
    birth_date: unsealPeople(data.birth_date_sealed), emergency_contact: unsealPeople(data.emergency_sealed),
  }, { headers: { "Cache-Control": "no-store, private" } });
}
