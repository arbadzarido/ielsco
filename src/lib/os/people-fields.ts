// The internal people form: every field, why IELSco asks for it, and whether it is required. Data minimisation: only
// the legal name and a WhatsApp number are required. No bank details and no identity numbers (founders decide
// separately, through a payment process, if they are ever needed). Sealed fields are encrypted on the server before
// they are stored and are only decrypted for founders and the People manager on request, with each reveal logged.

export type PeopleField = {
  key: string; label: string; why: string; required?: boolean; sealed?: boolean;
  type?: "text" | "email" | "tel" | "date" | "url" | "number" | "select"; options?: { value: string; label: string }[]; max?: number;
};

export const PEOPLE_FIELDS: PeopleField[] = [
  { key: "legal_name", label: "Full legal name", why: "For agreements and certificates.", required: true, max: 160 },
  { key: "preferred_name", label: "Name you like to be called", why: "So the team addresses you the way you prefer.", max: 60 },
  { key: "phone", label: "WhatsApp number", why: "To reach you about your work and add you to team groups.", required: true, sealed: true, type: "tel", max: 30 },
  { key: "personal_email", label: "Personal email (if different from your sign-in)", why: "A backup way to reach you.", sealed: true, type: "email", max: 200 },
  { key: "university", label: "University or institution", why: "To plan campus programmes and partnerships.", max: 160 },
  { key: "faculty", label: "Faculty", why: "Optional, for the same reason.", max: 160 },
  { key: "major", label: "Major / study programme", why: "To match work to your field.", max: 160 },
  { key: "education_status", label: "Current status", why: "To plan workload around studies.", type: "select", options: [
    { value: "high_school", label: "High school" }, { value: "undergraduate", label: "Undergraduate" }, { value: "postgraduate", label: "Postgraduate" },
    { value: "graduated", label: "Graduated" }, { value: "not_studying", label: "Not studying / working" }, { value: "other", label: "Other" },
  ] },
  { key: "semester", label: "Semester (if studying)", why: "To plan around exams.", type: "number" },
  { key: "domicile_city", label: "City you live in", why: "To plan offline events and time zones. City only, no street address.", max: 120 },
  { key: "linkedin_url", label: "LinkedIn profile", why: "Optional, for the team directory and references.", type: "url", max: 300 },
  { key: "instagram_handle", label: "Instagram handle", why: "Optional, to tag you when IELSco features your work.", max: 60 },
  { key: "birth_date", label: "Date of birth", why: "Only to know whether a guardian must agree for anyone under 18. Optional.", sealed: true, type: "date" },
  { key: "emergency_contact", label: "Emergency contact (name, relation, phone)", why: "Only used in an emergency during an IELSco activity. Optional.", sealed: true, max: 300 },
];

export const SEALED_COLUMN: Record<string, string> = {
  phone: "phone_sealed", personal_email: "personal_email_sealed", birth_date: "birth_date_sealed", emergency_contact: "emergency_sealed",
};
export const PEOPLE_DATA_PURPOSE = "people-private-v1";
