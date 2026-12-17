import "server-only";
import { seal, unseal } from "./seal";
import { sealingSecret } from "./drive-oauth";
import { PEOPLE_DATA_PURPOSE } from "./people-fields";

// Key for the confidential people database. Prefer a dedicated secret (OS_PEOPLE_DATA_KEY); without one it falls back
// to the server sealing secret. Rotating the key requires re-encrypting existing rows first.
function secret(): string { return process.env.OS_PEOPLE_DATA_KEY || sealingSecret(); }
export function peopleSealReady(): boolean { return Boolean(secret()); }
export function sealPeople(v: string): string { return seal(v, secret(), PEOPLE_DATA_PURPOSE); }
export function unsealPeople(v: string | null): string | null {
  if (!v) return null;
  try { return unseal(v, secret(), PEOPLE_DATA_PURPOSE); } catch { return "(cannot be decrypted)"; }
}
