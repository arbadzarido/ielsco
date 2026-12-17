import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Encrypts small server-side secrets (a Google refresh token) before they are stored in the database. The key is
// derived from a server-only secret, so a database dump alone does not reveal the token. AES-256-GCM, versioned.
// `purpose` separates keys: the people database uses its own derived key, so one leaked key does not open the other.
function key(secret: string, purpose = "drive-refresh-token-v1"): Buffer {
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.from("company-os", "utf8"), Buffer.from(purpose, "utf8"), 32));
}
export function seal(plain: string, secret: string, purpose?: string): string {
  if (!secret) throw new Error("no sealing secret");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret, purpose), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}
export function unseal(sealed: string, secret: string, purpose?: string): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("bad sealed value");
  const d = createDecipheriv("aes-256-gcm", key(secret, purpose), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}
