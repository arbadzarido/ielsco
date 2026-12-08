// Words printed on the Batch 3 Certificate of Completion. Pure, so tests can check them.

export type CertificateData = { id: string; full_name: string; division: string; role: string; issued_on: string };

export const CERT_ID_RE = /^IELSCO-B3-[0-9A-F]{8}$/;
export const SITE = "https://www.ielsco.com";
export const verifyUrl = (id: string) => `${SITE}/certificates/${id}`;

/** "2026-12-08" -> "8 December 2026" (the date as stored, no timezone shift). */
export function formatIssued(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${d} ${months[m - 1]} ${y}`;
}

/** Division names in the roster may already end in "Division"; don't print it twice. */
const divisionLabel = (division: string) => (/division$/i.test(division.trim()) ? division.trim() : `${division.trim()} Division`);

export function certificateText(c: CertificateData) {
  return {
    title: "Certificate of Completion",
    lead: "This certifies that",
    name: c.full_name,
    body: "has completed their term as a member of IELSco Batch 3",
    roleLine: `${c.role} · ${divisionLabel(c.division)}`,
    thanks: "With thanks for the time, ideas and work given to the IELSco community.",
    issued: formatIssued(c.issued_on),
    id: c.id,
    signatoryName: "Arbadza Rido Adzariyat",
    signatoryTitle: "Co-Founder & CEO, IELSco",
    verify: verifyUrl(c.id),
  };
}
