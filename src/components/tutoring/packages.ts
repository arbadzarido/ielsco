// Mentor title and the WhatsApp contact link for Elcourse One. The old session packages and the Rp90,000 single session
// were retired on 25 Dec 2026; plans and prices live in src/components/courses/products.ts.
import { WHATSAPP_URL } from "@/data/courses";

export const MENTOR_TITLE = "Lead English Mentor & Founder of IELSco and Elco AI";
export const MENTOR_FULL_TITLE = `Arbadza Rido — ${MENTOR_TITLE}`;

export function generalRequestUrl() {
  const msg = "Hi IELSco, I have a question about Elcourse One: ";
  return `${WHATSAPP_URL}?text=${encodeURIComponent(msg)}`;
}
