// Partnership lifecycle, readiness and the approved Partnership Slides masters. Pure (imported by tests with the .ts
// extension). Mirrors supabase/migrations/20261218000000_company_os_partnerships_documents.sql.

export type Tone = "neutral" | "blue" | "amber" | "green" | "red";

export const LIFECYCLE: { value: string; label: string; tone: Tone; group: "prepare" | "engage" | "close" | "stopped"; hint: string }[] = [
  { value: "research", label: "Research", tone: "neutral", group: "prepare", hint: "Finding the organisation, its official contact route and why it fits" },
  { value: "qualification", label: "Qualification", tone: "neutral", group: "prepare", hint: "Concept, what we offer and need, deck and message being prepared" },
  { value: "ready", label: "Ready to approach", tone: "blue", group: "prepare", hint: "Checklist done; Business lead approved the outreach" },
  { value: "approached", label: "Approached", tone: "blue", group: "engage", hint: "First message sent" },
  { value: "follow_up", label: "Follow-up", tone: "amber", group: "engage", hint: "Waiting for a reply or following up" },
  { value: "meeting", label: "Meeting", tone: "blue", group: "engage", hint: "Meeting scheduled or held" },
  { value: "proposal", label: "Proposal", tone: "blue", group: "engage", hint: "Proposal or terms sent" },
  { value: "negotiation", label: "Negotiation", tone: "amber", group: "engage", hint: "Terms being agreed" },
  { value: "agreement", label: "MoU / agreement", tone: "amber", group: "close", hint: "MoU or agreement being drafted, approved or signed" },
  { value: "active", label: "Confirmed / active", tone: "green", group: "close", hint: "Signed agreement or accepted terms on file" },
  { value: "completed", label: "Completed", tone: "green", group: "close", hint: "Collaboration delivered" },
  { value: "on_hold", label: "On hold", tone: "neutral", group: "stopped", hint: "Paused on purpose" },
  { value: "unresponsive", label: "Unresponsive", tone: "neutral", group: "stopped", hint: "No reply after follow-ups" },
  { value: "declined", label: "Declined", tone: "red", group: "stopped", hint: "They said no" },
  { value: "lost", label: "Lost", tone: "red", group: "stopped", hint: "We stopped or lost it" },
];
export const lifecycleOf = (v: string | null | undefined) => LIFECYCLE.find((s) => s.value === v) ?? LIFECYCLE[0];
const RANK = ["research", "qualification", "ready", "approached", "follow_up", "meeting", "proposal", "negotiation", "agreement", "active", "completed"];
export const stageRank = (v: string) => RANK.indexOf(v) + 1;
export const isOpenStage = (v: string) => !["completed", "declined", "lost"].includes(v);

/** Saved views on the Partnerships page (?preset=key). Pure, so tests can check them. */
export interface ViewRow { lifecycle_stage: string; partner_category: string | null; streams: string[] | null; next_action: string | null; follow_up_date: string | null }
const has = (o: ViewRow, s: string) => (o.streams ?? []).includes(s);
const warm = (o: ViewRow) => /^(REPLY TO HANDLE|ACCEPTED)/i.test(o.next_action ?? "") || ["meeting", "proposal", "negotiation"].includes(o.lifecycle_stage);
export const PIPELINE_VIEWS: { key: string; label: string; match: (o: ViewRow, today: string) => boolean }[] = [
  { key: "gif-recruitment", label: "GIF · International recruitment partners", match: (o) => has(o, "GIF") && o.partner_category === "recruitment" },
  { key: "gif-media", label: "GIF · Media", match: (o) => has(o, "GIF") && o.partner_category === "media" },
  { key: "gif-community", label: "GIF · Community", match: (o) => has(o, "GIF") && o.partner_category === "community" },
  { key: "gif-institutional", label: "GIF · Institutional", match: (o) => has(o, "GIF") && o.partner_category === "academic" },
  { key: "elco-b2b", label: "Elco AI · B2B sales", match: (o) => has(o, "ELC") },
  { key: "warm", label: "Warm leads", match: (o) => warm(o) },
  { key: "followups-due", label: "Follow-ups due", match: (o, today) => isOpenStage(o.lifecycle_stage) && !!o.follow_up_date && o.follow_up_date <= today },
  { key: "meetings", label: "Meetings", match: (o) => o.lifecycle_stage === "meeting" },
  { key: "proposals", label: "Proposals pending", match: (o) => ["proposal", "negotiation"].includes(o.lifecycle_stage) },
  { key: "confirmed", label: "Confirmed partnerships", match: (o) => ["agreement", "active", "completed"].includes(o.lifecycle_stage) },
];
export const pipelineView = (key: string | null | undefined) => PIPELINE_VIEWS.find((v) => v.key === key) ?? null;

export const CHANNELS = [
  { value: "email", label: "Email" }, { value: "web_form", label: "Official enquiry form" }, { value: "linkedin", label: "LinkedIn" },
  { value: "instagram", label: "Instagram DM" }, { value: "whatsapp", label: "WhatsApp" }, { value: "phone", label: "Phone" },
  { value: "in_person", label: "In person" }, { value: "referral", label: "Referral / introduction" }, { value: "embassy_channel", label: "Embassy channel" },
];
export const EMAIL_STATUS = [
  { value: "unknown", label: "Not researched" }, { value: "not_found", label: "Not found publicly" }, { value: "general_inbox", label: "General office inbox" },
  { value: "published_official", label: "Published on an official page" }, { value: "confirmed_by_reply", label: "Confirmed by a reply" },
];

export interface ReadinessInput {
  owner_person_id: string | null; rationale: string | null; collaboration_concept: string | null; we_offer: string | null; channel: string | null;
  contact_email: string | null; contact_linkedin: string | null; website: string | null; next_action: string | null; readiness: Record<string, unknown> | null;
}
export const READINESS_TICKS = [
  { key: "contact_verified", label: "Contact route checked against an official source" },
  { key: "deck_ready", label: "Deck or proposal ready" },
  { key: "message_approved", label: "Outreach message approved by the Business lead" },
] as const;

/** Same rules as os_partnership_readiness_gaps: what still blocks "Ready to approach". */
export function readinessGaps(x: ReadinessInput): string[] {
  const blank = (s: string | null | undefined) => !s || !s.trim();
  const tick = (k: string) => x.readiness?.[k] === true;
  const gaps: string[] = [];
  if (!x.owner_person_id) gaps.push("a PIC");
  if (blank(x.rationale)) gaps.push("why this partner (rationale)");
  if (blank(x.collaboration_concept)) gaps.push("the collaboration concept");
  if (blank(x.we_offer)) gaps.push("what we offer");
  if (!x.channel) gaps.push("the approach channel");
  if (blank(x.contact_email) && blank(x.contact_linkedin) && blank(x.website)) gaps.push("a verified contact route");
  if (blank(x.next_action)) gaps.push("the next action");
  for (const t of READINESS_TICKS) if (!tick(t.key)) gaps.push(t.label.toLowerCase());
  return gaps;
}

export const VERSION_KINDS = [
  { value: "proposal", label: "Proposal" }, { value: "terms", label: "Terms" }, { value: "deck", label: "Deck" }, { value: "mou", label: "MoU draft" },
  { value: "agreement", label: "Agreement draft" }, { value: "offering_letter", label: "Offering letter" }, { value: "meeting_notes", label: "Meeting notes" }, { value: "other", label: "Other" },
];
export const EVENT_KINDS = [
  { value: "contact", label: "Contact sent" }, { value: "reply", label: "Reply received" }, { value: "meeting", label: "Meeting" },
  { value: "follow_up", label: "Follow-up" }, { value: "note", label: "Note" },
];

/**
 * The approved Partnership Slides masters (Drive folder 1MSPVlnQQz38h-zX9fKMjISMWk2O1FE3J). Company OS only ever COPIES
 * them into a partnership's own folder; the masters are never opened for editing from here.
 */
export const PARTNER_DECKS = [
  { id: "1zf8grqIORIXV0ciOR31zvTuzb3zdcnRi7wBPSedgv-4", name: "School & University Partnership", categories: ["academic"], use: "Universities, international offices, schools" },
  { id: "1szZgbMoOprHECeBpkTKBlVBwXFmsuXVJCiDfeHZJSDc", name: "Community Partnership", categories: ["community"], use: "Student associations (PPI), clubs, youth networks" },
  { id: "1fGxf48ygr6gKxyxw_sMou8oRpnJVTpGtAKS-IFwYW6M", name: "Corporate Partnership", categories: ["corporate", "recruitment"], use: "Companies, sponsors, vendors" },
  { id: "1-2WdgxV1x-G08v7yuD0ddZ_GjHaTNEWOG3dd3acpe5E", name: "Media Partnership", categories: ["media"], use: "Media partners and publications" },
  // v2.0 (13 Dec 2026): IELSco · Elco AI · GIF, replacing the Nov two-brand profile (17b_1xPu…, kept in Drive as history).
  { id: "1DmmfUiKv2PcXJiQhq-f8RY3ievfkSMY4UtDyTugLtD0", name: "Company Profile (IELSco · Elco AI · GIF)", categories: [], use: "Any partner who first needs to know who we are: all three business units" },
] as const;
export const PARTNER_GUIDE = { id: "1egfck0eVJWKo1byJiXEDC_dmqG7zeReAaVX8ORfVQCQ", name: "BD Partnership Proposal Guide (Internal)", url: "https://docs.google.com/document/d/1egfck0eVJWKo1byJiXEDC_dmqG7zeReAaVX8ORfVQCQ/edit" };
export const PARTNER_DECK_FOLDER = "https://drive.google.com/drive/folders/1MSPVlnQQz38h-zX9fKMjISMWk2O1FE3J";
export const isPartnerDeck = (id: string) => PARTNER_DECKS.some((d) => d.id === id);
export const recommendedDeck = (category: string | null | undefined) => PARTNER_DECKS.find((d) => (d.categories as readonly string[]).includes(category ?? "")) ?? PARTNER_DECKS[4];
/** Name of the copy in the partnership's folder. */
export const deckCopyName = (oppId: string, organisation: string, deck: string) => `${oppId} — ${organisation.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)} — ${deck}`;
/** The partnership's own Drive folder under the Business route. */
export const partnershipFolderName = (oppId: string, organisation: string) => `${oppId} ${organisation.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}`;
