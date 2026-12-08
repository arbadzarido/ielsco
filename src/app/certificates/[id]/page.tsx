import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { publicSupabase } from "@/lib/supabase/public";
import { CERT_ID_RE, formatIssued } from "@/lib/batch3/certificate-text";

// Public check for an IELSco Batch 3 Certificate of Completion. Shows only what is printed on the certificate.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Certificate verification — IELSco",
  robots: { index: false, follow: false },
};

type Result = { id: string; full_name: string; division: string; role: string; issued_on: string; valid: boolean; test: boolean } | null;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = decodeURIComponent(raw).trim().toUpperCase();
  let r: Result = null;
  let failed = false;
  if (CERT_ID_RE.test(id)) {
    const { data, error } = await publicSupabase().rpc("b3_verify_certificate", { p_id: id });
    if (error) failed = true;
    else r = (data as Result) ?? null;
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] px-4 py-10 text-[#1A2534]">
      <div className="mx-auto max-w-lg">
        <Link href="/" aria-label="IELSco home" className="inline-block"><Image src="/images/logos/iels_horizontal_navy.png" alt="IELSco" width={120} height={31} /></Link>
        <div className="mt-6 rounded-2xl border border-[#E6E9EE] bg-white p-6 sm:p-8">
          {r && r.valid ? (
            <>
              <p className="flex items-center gap-2 text-[15px] font-semibold text-[#2E7D5B]"><BadgeCheck className="h-5 w-5" aria-hidden /> Valid certificate</p>
              <h1 className="mt-3 text-2xl font-extrabold [font-family:var(--font-heading)]">{r.full_name}</h1>
              <p className="mt-1 text-[15px] text-[#4A5A6E]">Certificate of Completion · IELSco Batch 3</p>
              <dl className="mt-6 grid grid-cols-1 gap-4 text-[15px] sm:grid-cols-2">
                <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Role</dt><dd>{r.role}</dd></div>
                <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Division</dt><dd>{r.division}</dd></div>
                <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Issued</dt><dd>{formatIssued(r.issued_on)}</dd></div>
                <div><dt className="text-[12px] font-semibold uppercase tracking-wide text-[#66768A]">Certificate ID</dt><dd className="font-mono">{r.id}</dd></div>
              </dl>
              <p className="mt-6 text-[13px] text-[#66768A]">Issued by IELSco. Signed by Arbadza Rido Adzariyat, Co-Founder &amp; CEO.</p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-[15px] font-semibold text-[#A12D2F]"><ShieldAlert className="h-5 w-5" aria-hidden /> {failed ? "We couldn't check this right now" : r?.test ? "Test certificate, not valid" : "No valid certificate found"}</p>
              <h1 className="mt-3 text-xl font-bold [font-family:var(--font-heading)]">{id || "Missing ID"}</h1>
              <p className="mt-2 text-[15px] text-[#4A5A6E]">{failed ? "Please try again in a minute." : "Check the ID on the certificate. It looks like IELSCO-B3-XXXXXXXX. If it still doesn't match, contact hello@ielsco.com."}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
