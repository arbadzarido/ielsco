import { NextResponse } from "next/server";
import { jsonError, requireOsPerson } from "@/lib/os/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The confidential people database, list view. RLS (os_people_db_access: founders, the People manager and anyone with
// a live People grant) decides what comes back; everyone else gets 403 and nothing. Encrypted fields are never sent
// in the list: only whether each is filled. Every list view is logged.
const COLS = "person_id, legal_name, preferred_name, university, faculty, major, education_status, semester, domicile_city, batch, linkedin_url, instagram_handle, phone_sealed, personal_email_sealed, birth_date_sealed, emergency_sealed, is_minor, consent_version, consent_at, submitted_at, contract_sent_on, contract_signed_on, certificate_issued_on, admin_notes, retain_until, updated_at";

export async function GET() {
  const auth = await requireOsPerson();
  if (auth instanceof NextResponse) return auth;
  const { supabase } = auth;
  const { data: ok } = await supabase.rpc("os_people_db_access");
  if (ok !== true) return jsonError("Only founders and authorised People managers can open the people database.", 403);
  const [{ data, error }, people] = await Promise.all([
    supabase.from("os_people_private").select(COLS),
    supabase.from("os_people").select("id, full_name, org_role, status").in("status", ["invited", "onboarding", "active"]).order("full_name"),
  ]);
  if (error) return jsonError("Couldn't load the people database.", 500);
  await supabase.rpc("os_people_private_log", { p_person: null, p_action: "list" });
  const rows = (data ?? []).map((r) => {
    const x = { ...r } as Record<string, unknown>;
    for (const k of ["phone_sealed", "personal_email_sealed", "birth_date_sealed", "emergency_sealed"]) { x[k.replace("_sealed", "_filled")] = !!x[k]; delete x[k]; }
    return x;
  });
  return NextResponse.json({ rows, people: people.data ?? [] }, { headers: { "Cache-Control": "no-store, private" } });
}
