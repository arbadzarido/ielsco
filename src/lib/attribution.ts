// First-touch sign-up attribution (founder decision F-5, OD-0041, 20 Dec 2026).
// We remember which campaign link first brought a visitor (utm_source / utm_medium / utm_campaign, a partner or
// referral code, and the landing path) in a first-party cookie, and copy it onto the account when they sign up.
// No new personal data: only campaign labels we put in our own links. First touch wins; later links never overwrite it.

export const ATTRIBUTION_COOKIE = "iels_ft";
const MAX_AGE_DAYS = 90;

export type Attribution = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  ref?: string;
  landing_path?: string;
};

// Campaign labels only: letters, digits and - _ . : / + ~, cut to a sane length. Anything else is dropped.
function clean(value: string | null | undefined, max = 100): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase().replace(/[^a-z0-9\-_.:/+~]/g, "").slice(0, max);
  return v || undefined;
}

/** Reads campaign parameters from a URL. Returns null when the URL carries none (a plain visit). */
export function attributionFromUrl(href: string): Attribution | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const p = url.searchParams;
  const a: Attribution = {
    utm_source: clean(p.get("utm_source")),
    utm_medium: clean(p.get("utm_medium")),
    utm_campaign: clean(p.get("utm_campaign")),
    // Partner, ambassador and referral codes share one field: ?ref=, ?partner= or ?code=.
    ref: clean(p.get("ref") ?? p.get("partner") ?? p.get("code"), 64),
  };
  if (!a.utm_source && !a.utm_medium && !a.utm_campaign && !a.ref) return null;
  a.landing_path = clean(url.pathname, 200);
  return a;
}

export function serializeAttribution(a: Attribution): string {
  return encodeURIComponent(JSON.stringify(a));
}

export function parseAttribution(raw: string | null | undefined): Attribution | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(decodeURIComponent(raw));
    if (!o || typeof o !== "object") return null;
    const a: Attribution = {
      utm_source: clean(o.utm_source),
      utm_medium: clean(o.utm_medium),
      utm_campaign: clean(o.utm_campaign),
      ref: clean(o.ref, 64),
      landing_path: clean(o.landing_path, 200),
    };
    return a.utm_source || a.utm_medium || a.utm_campaign || a.ref ? a : null;
  } catch {
    return null;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : null;
}

/** Browser: store the first campaign touch, if this page view carries one and none is stored yet. */
export function captureAttribution(): void {
  if (typeof window === "undefined") return;
  if (readCookie(ATTRIBUTION_COOKIE)) return;
  const a = attributionFromUrl(window.location.href);
  if (!a) return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ATTRIBUTION_COOKIE}=${serializeAttribution(a)}; Max-Age=${MAX_AGE_DAYS * 86400}; Path=/; SameSite=Lax${secure}`;
}

/** Browser: the stored first touch, for the sign-up form. */
export function storedAttribution(): Attribution | null {
  return parseAttribution(readCookie(ATTRIBUTION_COOKIE));
}
