// Participant data for managers: the confidentiality statement managers sign in the Company OS before they can open
// the participant database, and the purposes they choose from when they reveal contact details.
// The version and statement keys must match os_participant_ack_version() and os_participant_ack_accept() in
// supabase/migrations/20270129000000_company_os_participant_data.sql. Changing the text means bumping both.
// The legal references were checked against the text of UU No. 27 Tahun 2022 in December 2026. They have NOT been
// reviewed by a lawyer; see docs/COMPANY-OS-PARTICIPANT-DATA.md.

export const PARTICIPANT_ACK_VERSION = "2026-12-v1";

export type StatementKey = "purpose_only" | "no_sharing" | "no_copying" | "report_incidents" | "law_and_agreement";

export const PARTICIPANT_ACK_INTRO = {
  id: "Data peserta IELSco dan Elco (nama, email, nomor WhatsApp, kota, institusi dan riwayat program) adalah Data Pribadi milik peserta, bukan milik saya. Perusahaan adalah Pengendali Data Pribadi; saya memprosesnya hanya atas perintah Perusahaan.",
  en: "IELSco and Elco participant data (names, emails, WhatsApp numbers, cities, institutions and programme history) is the participants' Personal Data, not mine. The Company is the data controller; I process it only on the Company's instructions.",
};

export const PARTICIPANT_STATEMENTS: { key: StatementKey; id: string; en: string }[] = [
  { key: "purpose_only",
    id: "Saya hanya membuka dan menggunakan data peserta untuk pekerjaan divisi saya di program IELSco atau Elco (administrasi program, dukungan peserta, logistik acara, sertifikat), dan hanya sebanyak yang diperlukan.",
    en: "I open and use participant data only for my division's work on IELSco or Elco programmes (programme administration, participant support, event logistics, certificates), and only as much as the task needs." },
  { key: "no_sharing",
    id: "Saya tidak membagikan, meneruskan, menjual atau mempublikasikan data peserta kepada siapa pun di luar Perusahaan, termasuk mitra, sponsor, teman atau grup WhatsApp, tanpa persetujuan tertulis dari founder.",
    en: "I do not share, forward, sell or publish participant data to anyone outside the Company, including partners, sponsors, friends or WhatsApp groups, without a founder's written approval." },
  { key: "no_copying",
    id: "Saya tidak menyalin, mengekspor, memotret layar atau menyimpan data peserta di akun, perangkat, spreadsheet atau aplikasi pribadi. Saya tidak menghubungi peserta untuk promosi kecuali mereka setuju menerima informasi pemasaran.",
    en: "I do not copy, export, screenshot or keep participant data in personal accounts, devices, spreadsheets or apps. I do not contact participants for promotion unless they agreed to receive marketing." },
  { key: "report_incidents",
    id: "Jika data peserta terkirim ke orang yang salah, bocor, atau saya melihat akses yang tidak semestinya, saya melapor kepada founder pada hari yang sama, agar Perusahaan dapat memenuhi kewajiban pemberitahuan 3 x 24 jam (Pasal 46 UU PDP).",
    en: "If participant data goes to the wrong person, leaks, or I see access that shouldn't happen, I tell a founder the same day, so the Company can meet its 3 x 24 hour notification duty (Article 46 of the PDP Law)." },
  { key: "law_and_agreement",
    id: "Saya memahami bahwa pernyataan ini adalah instruksi tertulis Perusahaan sebagaimana dimaksud Pasal 13 (Data Pribadi) dan Pasal 11 (Kerahasiaan) Perjanjian saya. Saya juga memahami bahwa menurut Pasal 65 ayat (2) jo. Pasal 67 ayat (2) UU No. 27 Tahun 2022, setiap orang yang dengan sengaja dan melawan hukum mengungkapkan Data Pribadi yang bukan miliknya dapat dipidana penjara paling lama 4 (empat) tahun dan/atau pidana denda; menggunakan Data Pribadi yang bukan miliknya secara melawan hukum diancam pidana paling lama 5 (lima) tahun (Pasal 67 ayat (3)). Pelanggaran dapat membuat akses saya dicabut dan Perjanjian saya diakhiri.",
    en: "I understand that this statement is the Company's written instruction under Article 13 (Personal Data) and Article 11 (Confidentiality) of my Agreement. I also understand that under Article 65(2) with Article 67(2) of Law No. 27 of 2022, anyone who intentionally and unlawfully discloses Personal Data that is not theirs can be sentenced to up to 4 years in prison and/or a fine, and unlawful use of Personal Data that is not theirs carries up to 5 years (Article 67(3)). A breach can lead to my access being withdrawn and my Agreement being ended." },
];

export const PARTICIPANT_PURPOSES = [
  { value: "programme_admin", label: "Programme administration (registration, status, follow-up)" },
  { value: "participant_support", label: "Answering a participant's question or request" },
  { value: "event_logistics", label: "Event or session logistics" },
  { value: "certificate", label: "Certificate or attendance record" },
  { value: "other", label: "Other (describe)" },
] as const;

export const PARTICIPANT_PROGRAMMES = [
  { value: "", label: "All participants" },
  { value: "events", label: "Registered for an event" },
  { value: "course", label: "Elcourse" },
  { value: "stepup", label: "Step Up" },
  { value: "gif", label: "GIF delegates" },
  { value: "member", label: "Active members" },
] as const;

export const REVEALS_PER_DAY = 25;

/** Whether a typed signature matches the person's name the way the database checks it (case and spacing ignored). */
export function signatureMatches(typed: string, fullName: string): boolean {
  const n = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return n(typed).length >= 2 && n(typed) === n(fullName);
}
