"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ApprenticeInvitation } from "@/components/os/apprentice-gate";
import { btn, btnPrimary } from "@/components/os/ui";
import { createClient } from "@/lib/supabase/client";

// /os/apprenticeship: the one page an invited apprentice can open before People/HR activate their access. It shows only
// their own invitation (os_apprenticeship_invitation matches the signed-in Google account) and lets them accept it.
export default function ApprenticeshipInvitationPage() {
  const supabase = useMemo(() => createClient(), []);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setSignedIn(!!data.user)); }, [supabase]);
  return (
    <main className="min-h-dvh bg-[#F7F8FA] px-4 py-10 text-[#1F2D3D]">
      <div className="mx-auto mb-6 flex max-w-xl items-center gap-2 text-sm font-semibold"><Image src="/icon-192.png" alt="" width={24} height={24} className="rounded-md" />Company OS</div>
      {signedIn === null ? null : !signedIn ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-[#E1E5EB] bg-white p-6">
          <h1 className="text-xl font-semibold">Apprenticeship invitation</h1>
          <p className="mt-2 text-sm text-[#3A4B60]">Sign in with the Google account you were invited with to see and accept your invitation.</p>
          <Link className={`${btnPrimary} mt-4`} href="/os/login">Sign in with Google</Link>
        </div>
      ) : (
        <ApprenticeInvitation supabase={supabase} onAccepted={() => {}} fallback={
          <div className="mx-auto max-w-xl rounded-2xl border border-[#E1E5EB] bg-white p-6">
            <h1 className="text-xl font-semibold">No invitation for this account</h1>
            <p className="mt-2 text-sm text-[#3A4B60]">Make sure you signed in with the Google account the People team invited. If you already have access, open the Company OS.</p>
            <div className="mt-4 flex gap-2"><Link className={btnPrimary} href="/os">Open the Company OS</Link><form action="/os/auth/signout" method="post"><button type="submit" className={btn}>Sign out</button></form></div>
          </div>} />
      )}
    </main>
  );
}
