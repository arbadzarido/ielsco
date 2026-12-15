// Saving a reviewer's evaluation. The database lets a reviewer write only these columns (column grants on
// os_recruitment_evaluations); which application and which kind of evaluation it is are fixed once it exists. Sending
// `kind` again on an update is what made every "submit after saving a draft" fail with "permission denied".
// The PGlite suite (tests/db/recruitment-interviews.pglite.mjs) runs saves with exactly these columns.
import type { SupabaseClient } from "@supabase/supabase-js";

export const EVALUATION_UPDATE_COLUMNS = ["ratings", "recommendation", "summary", "interview_feedback", "strengths", "concerns", "suggested_division_id", "status", "revision_reason", "disrupted"] as const;
export const EVALUATION_INSERT_COLUMNS = ["application_id", "kind", ...EVALUATION_UPDATE_COLUMNS] as const;

const pick = (row: Record<string, unknown>, cols: readonly string[]) => Object.fromEntries(cols.filter((c) => row[c] !== undefined).map((c) => [c, row[c]]));
export const updatePayload = (row: Record<string, unknown>) => pick(row, EVALUATION_UPDATE_COLUMNS);
export const insertPayload = (appId: string, row: Record<string, unknown>) => pick({ ...row, application_id: appId }, EVALUATION_INSERT_COLUMNS);

type Result = { error: { message: string } | null };

/** Insert or update, and only report success when the database returns the saved row in the expected status. */
export async function saveEvaluation(supabase: SupabaseClient, appId: string, existingId: string | null, row: Record<string, unknown>): Promise<Result> {
  const t = supabase.from("os_recruitment_evaluations");
  const { data, error } = await (existingId ? t.update(updatePayload(row)).eq("id", existingId) : t.insert(insertPayload(appId, row))).select("id, status");
  if (error) return { error: { message: saveError(error.message) } };
  const saved = (data as { id: string; status: string }[] | null)?.[0];
  if (!saved || (row.status && saved.status !== row.status)) return { error: { message: "The database didn't confirm the save. Reload the page and check before trying again." } };
  return { error: null };
}

export function saveError(message: string): string {
  if (/duplicate key|unique constraint/i.test(message)) return "You already have an evaluation for this candidate (perhaps from another tab). Copy your text, reload the page and continue from the saved one.";
  if (/permission denied|row-level security/i.test(message)) return "Your account isn't allowed to save this evaluation. Copy your text and tell People/HR.";
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "The connection dropped. Your text is still here; try again.";
  return message;
}
