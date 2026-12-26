// How long a Company OS sign-in lasts. The database enforces it (public.os_session_ok: the Google sign-in recorded in
// the access token's `amr` claim must be under 12 hours old); refreshing the token does not extend it. This module only
// reads the same claim so the app can say "your session ended" instead of "this page isn't available to you".
export const OS_SESSION_HOURS = 12;

type AmrEntry = { method?: unknown; timestamp?: unknown };

/** When the Google sign-in behind these access-token claims happened (ms since epoch), or null if unknown. */
export function signedInAt(claims: Record<string, unknown> | null | undefined): number | null {
  const amr = claims?.amr;
  if (!Array.isArray(amr)) return null;
  const times = (amr as AmrEntry[])
    .filter((a) => a?.method === "oauth" && typeof a.timestamp === "number")
    .map((a) => (a.timestamp as number) * 1000);
  return times.length ? Math.max(...times) : null;
}

/** When the Company OS session for these claims ends (ms since epoch), or null if unknown. */
export function sessionEndsAt(claims: Record<string, unknown> | null | undefined): number | null {
  const at = signedInAt(claims);
  return at === null ? null : at + OS_SESSION_HOURS * 3_600_000;
}

/** Whether these claims belong to a session that has passed the Company OS time limit. */
export function sessionExpired(claims: Record<string, unknown> | null | undefined, now = Date.now()): boolean {
  const end = sessionEndsAt(claims);
  return end !== null && now >= end;
}

/** Decodes an access token's payload without verifying it. Only for display decisions; RLS checks the real token. */
export function decodeClaims(accessToken: string | null | undefined): Record<string, unknown> | null {
  const part = accessToken?.split(".")[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}
