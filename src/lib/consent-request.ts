// One-time marketing-consent request (A-14). Server-only. The wording was approved by the founder on 13 Dec 2026:
// an account notice with no offer, sent once, bilingual (English, then Bahasa Indonesia).

export const CONSENT_SETTINGS_URL = "https://www.ielsco.com/dashboard/settings#email";
export const CONSENT_SUBJECT = "New in your IELSco account: choose your emails";

export function consentRequestText(firstName: string | null) {
  const hi = firstName ? `Hi ${firstName},` : "Hi,";
  const hai = firstName ? `Hai ${firstName},` : "Hai,";
  return `${hi}

We've added a new setting to your IELSco account: news, events and offers by email.

It's off for everyone right now. You'll keep getting emails about your account, payments and applications either way.

If you'd like to hear about new events, programmes and offers from IELSco and Elco AI, you can turn it on here:
${CONSENT_SETTINGS_URL}

If you do nothing, nothing changes, and we won't ask again.

Arba
IELSco

---

${hai}

Kami menambahkan satu pengaturan baru di akun IELSco kamu: kabar, acara, dan penawaran lewat email.

Saat ini pengaturan ini mati untuk semua orang. Email soal akun, pembayaran, dan pendaftaran kamu tetap dikirim seperti biasa.

Kalau kamu mau dapat info acara, program, dan penawaran dari IELSco dan Elco AI, nyalakan di sini:
${CONSENT_SETTINGS_URL}

Kalau kamu tidak melakukan apa-apa, tidak ada yang berubah, dan kami tidak akan bertanya lagi.

Arba
IELSco

---
You're receiving this one-time account notice because you have an IELSco account. Privacy policy: https://www.ielsco.com/privacy-policy
`;
}
