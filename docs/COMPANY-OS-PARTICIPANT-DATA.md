# Company OS: participant data for managers

Status: built December 2026, **switched off**. Founders open it in `/os/participants` after approving the rules below.
**Recommended: review by an Indonesian lawyer familiar with UU PDP No. 27/2022 before opening it to managers.**

"Participants" are the people in the member and programme tables of the public site: `public.users` (about 640
accounts in December 2026, a few of them under 18), `member_profiles`, `event_registrations`, `course_registrations`
(Elcourse), `stepup_registrations`, `gif_delegates` and `membership_periods`. The internal team's own data is a separate
module, the people database (`docs/COMPANY-OS-PEOPLE-DATA.md`).

## Who sees what

| Who | Access |
| --- | --- |
| Founders (two-step verified) | Everything below, full names of under-18s, reveal without a daily cap, the switch, oversight and the access log |
| Managers (`org_role = manager`, active) | Only while a founder has the module **open**, and only after signing the statement (current version, 12 months) |
| Associates, Apprentices, guests | Nothing. The page says so; the database functions refuse |

What a manager sees in the list: name, participant code, masked email (`a•••@gmail.com`), masked phone (`••••••890`),
city, institution, occupation, English level, join date, whether they agreed to marketing, and which programmes they
are in (GIF, Step Up, Elcourse, member, number of events). 25 rows per page.

Reveal: full email and phone for **one** participant, after choosing a purpose (programme administration, participant
support, event logistics, certificate, or other with a description). At most 25 reveals per manager per 24 hours.

Never shown to managers by this module: date of birth (only an "Under 18" flag), gender, goals, bio, sign-up
attribution, GIF passport, travel, emergency-contact, guardian, health and dietary fields, payment records. No export,
no CSV, no copy button, no bulk endpoint, nothing in search or the AI assistant.

Under-18 participants: managers see initials only, can't find them by name, and can't reveal their contact details.
UU PDP Article 25 requires parental or guardian consent to process children's data; contact goes through a founder.

## The flow

1. **Founders approve** this flow (this document), then press "Open for managers" in `/os/participants` with a note.
   The switch, who changed it and why are kept in the access log and the audit log.
2. **Each manager signs** the Participant Data Confidentiality Statement in the OS (Indonesian with English): an
   intro (participants own their data; the Company is the controller and the manager processes on its instructions,
   UU PDP Article 51) and five statements, all required:
   1. use only for division work on IELSco/Elco programmes, only as much as needed;
   2. no sharing outside the Company (partners, sponsors, friends, WhatsApp groups) without a founder's written approval;
   3. no copying, exporting, screenshots or personal storage; no promotions to people who didn't agree to marketing;
   4. report a mistake, leak or wrong access to a founder the same day (the Company must notify within 3 x 24 hours,
      Article 46);
   5. this is the Company's written instruction under Articles 13 and 11 of the manager's signed Agreement, and
      unlawful disclosure of personal data that is not theirs carries up to 4 years' imprisonment and/or a fine
      (Article 65(2) with 67(2)); unlawful use up to 5 years (Article 67(3)). A breach can end access and the Agreement.

   They type their full name (must match the OS record). Version, time, typed name and browser are stored.
   The signature expires after 12 months, or when the text's version changes.
3. **Daily use**: search and filter, open a participant, reveal with a purpose when needed. A name watermark sits on
   every screen. Every list (with the search text and row count) and every reveal (with the purpose) is logged.
4. **Oversight**: founders see who signed, reveals and rows per manager in the last 24 hours, alerts at 10+ reveals or
   200+ rows listed in 24 hours, and the last 100 log entries. A founder can **withdraw** a manager (they must sign
   again) or **close** the module for all managers at once.
5. **When a manager leaves**: withdraw their signature; their OS access ends with their status. Article 21.1 of the
   Agreement already requires deleting personal data from personal devices within 7 days and confirming in writing.

## Legal basis used (checked against the law's text, December 2026)

- UU No. 27 Tahun 2022 (PDP): Article 25 (children's data needs parent/guardian consent), Article 46 (written
  notification of a failure of protection within 3 x 24 hours), Article 51 (a processor acts on the controller's
  instructions), Article 65(2)/(3) (unlawful disclosure/use of someone else's personal data is prohibited), Article 67(2)
  (up to 4 years and/or a fine of up to Rp4 billion in the original text) and 67(3) (up to 5 years and/or up to
  Rp5 billion). UU No. 1 Tahun 2026 (Penyesuaian Pidana) restated criminal fines across laws; the statement therefore
  says "a fine" without an amount. A lawyer should confirm the current fine figures before any amount is quoted.
- Manager Agreements (signed versions in `final-contracts/`): Article 11 (Confidential Information includes
  participants and Personal Data; survives indefinitely for Personal Data), Article 13.1 (process only for the
  Company's purposes and in line with its written data-protection instructions) and 13.2 (no personal storage, care
  with children's data), Article 15.2 (account security), Article 21.1 (deletion on exit).

## Implementation

- Migration `20270129000000_company_os_participant_data.sql`: `os_participant_access_config` (the switch, starts off),
  `os_participant_data_acks`, `os_participant_access_log`, `os_participant_access_level()` / `_status()`,
  `os_participant_ack_accept/revoke`, `os_participant_access_set`, `os_participants_list` (masked),
  `os_participant_reveal` (purpose, cap, minors), `os_participant_oversight` (founders). All security definer with an
  empty search path; managers have no direct access to `public.users` through this.
- Statement text: `src/lib/os/participant-data.ts` (version `2026-12-v1`, must match the database).
- Page: `/os/participants`, linked under Programmes for founders and managers.
- Tests: `tests/company-os-participant-data.test.mjs` (in `npm test`), `tests/db/company-os-participant-data.pg.mjs`
  (53 checks on a real PostgreSQL with stand-ins).

## Not in this version (possible later, each a founder decision)

- Access for named Associates on a specific programme, time-limited.
- Per-division scoping (for example Operations sees only event registrants).
- Retention and deletion schedule for `public.users` itself (the public site's privacy policy governs it today).
- The access log has no purge; decide a retention period (suggested 2 years).
