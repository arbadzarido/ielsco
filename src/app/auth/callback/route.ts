// src/app/auth/callback/route.ts
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { safeNextPath, trustedBaseUrl } from '@/lib/safe-redirect'
import { ATTRIBUTION_COOKIE, parseAttribution } from '@/lib/attribution'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  // Security: only same-site relative paths (was an open redirect: `${base}${next}` with any `next`).
  const next = safeNextPath(searchParams.get('next'), '/dashboard')

  // Base URL from an allowlisted Host / X-Forwarded-Host only; otherwise the canonical site URL.
  const base = trustedBaseUrl(request.headers)

  if (code) {
    const cookieStore = await cookies()

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value
          },
          set(name: string, value: string, options: CookieOptions) {
            cookieStore.set({ name, value, ...options })
          },
          remove(name: string, options: CookieOptions) {
            cookieStore.delete({ name, ...options })
          },
        },
      }
    )

    // Exchange the auth code for a session
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      // Google sign-up: apply the optional marketing choice from the sign-up page (A-14), only for a brand-new account.
      const mkt = cookieStore.get('iels_mkt')?.value
      if (mkt !== undefined) {
        cookieStore.delete('iels_mkt')
        if (mkt === '1') {
          const { data: { user } } = await supabase.auth.getUser()
          if (user && Date.now() - new Date(user.created_at).getTime() < 15 * 60 * 1000) {
            await supabase.from('users')
              .update({ marketing_opt_in: true, marketing_consent_source: 'google_signup' })
              .eq('id', user.id).eq('marketing_opt_in', false)
          }
        }
      }
      // First-touch campaign attribution (F-5) for brand-new accounts, e.g. Google sign-up, which can't carry form data.
      // The database only accepts it while the row has none, so an existing account is never relabelled.
      const ft = parseAttribution(cookieStore.get(ATTRIBUTION_COOKIE)?.value)
      if (ft) {
        const { data: { user } } = await supabase.auth.getUser()
        if (user && Date.now() - new Date(user.created_at).getTime() < 15 * 60 * 1000) {
          await supabase.from('users')
            .update({
              signup_utm_source: ft.utm_source ?? null,
              signup_utm_medium: ft.utm_medium ?? null,
              signup_utm_campaign: ft.utm_campaign ?? null,
              signup_ref: ft.ref ?? null,
              signup_landing_path: ft.landing_path ?? null,
            })
            .eq('id', user.id).is('signup_attributed_at', null)
        }
      }
      return NextResponse.redirect(`${base}${next}`)
    }
  }

  // Failed / missing code: back to sign-in with an error flag (the old /auth/auth-code-error page never existed).
  return NextResponse.redirect(`${base}/sign-in?error=auth_callback`)
}
