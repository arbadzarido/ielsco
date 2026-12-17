// Texts people accept inside the Company OS. The version must match os_policy_version() in the database: changing a
// text means bumping both, so everyone is asked to accept the new version. These texts were written for IELSco's
// operations and have NOT been reviewed by a lawyer; they describe expectations and consequences inside IELSco only and
// do not claim any legal penalty. A legal review is recommended before relying on them in a dispute.

export const POLICY_VERSION = "2026-12-v1";
export type PolicyKey = "confidentiality" | "acceptable_use" | "people_data_notice";

export const POLICIES: Record<PolicyKey, { title: string; summary: string; body: string[] }> = {
  confidentiality: {
    title: "Confidentiality undertaking",
    summary: "What you see in the Company OS stays inside IELSco.",
    body: [
      "Inside the Company OS you can see information that belongs to IELSco and to the people and partners we work with: plans, projects, documents, partner details, member information and internal discussions. All of it is confidential unless it has already been published by IELSco.",
      "I will use this information only for my work at IELSco. I will not copy, forward, photograph, screenshot, download, publish or otherwise share it with anyone outside IELSco, or with people inside IELSco who don't need it for their work, without permission from my manager or a founder.",
      "I will not try to open parts of the Company OS that are not shared with me, and I will tell my manager or People/HR straight away if I see something I should not have access to, or if I think information has been shared by mistake.",
      "This undertaking continues after my apprenticeship or role ends.",
      "If I don't follow this undertaking, IELSco may limit or remove my access and end my apprenticeship or role. IELSco may also take other steps that the law allows.",
    ],
  },
  acceptable_use: {
    title: "Acceptable use of the Company OS",
    summary: "How to use your account safely.",
    body: [
      "My account is personal. I sign in only with my own Google account and I never share my sign-in, my session or a device that is signed in.",
      "As an Apprentice I have view-only access to my onboarding, my own profile, my tasks and the Help Center. I don't create, edit or assign work for others, generate documents or change projects until my manager confirms my upgrade.",
      "I don't bulk-copy, scrape, export or automate downloads from the Company OS, and I don't use third-party tools to capture its content.",
      "Access is recorded. IELSco keeps a log of sign-ins and of access to sensitive areas to protect the organisation and its members, and reviews unusual activity.",
      "Screens may carry my name as a watermark. Technology can't stop every screenshot or copy, so this depends on my care and good faith.",
    ],
  },
  people_data_notice: {
    title: "How IELSco uses your personal information",
    summary: "Privacy notice for the internal people form (UU PDP No. 27/2022).",
    body: [
      "Purpose: IELSco uses this information to run its internal team: to contact you about your work, to prepare agreements and certificates, to plan by university and city, and to reach someone you name in an emergency during IELSco activities.",
      "Who can see it: only IELSco's founders and the People division manager, plus anyone a founder authorises for a specific People task. Other team members, including Associates and Apprentices, can't see it. Every view is recorded.",
      "Protection: your phone number, personal email, date of birth and emergency contact are encrypted before they are stored, and they are never shown on profile pages, in search or in exports.",
      "Optional fields: only your legal name and WhatsApp number are required. Everything else is optional and you can leave it empty. IELSco does not ask for bank details or identity card numbers in this form.",
      "Retention: IELSco keeps it while you are part of the team and for up to 12 months after you leave (for certificates and references), then deletes it. You can ask People/HR at any time to see, correct or delete your information, or to withdraw your consent.",
    ],
  },
};
