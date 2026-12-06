# Associate recruitment 2027 — phase 2 (Founder Introduction + division group interviews)

Founder decision, 4 December 2026. Builds on Company OS Recruitment (`20261112010000`, `20261121000000`); no parallel system.

## Lifecycle

Application received → Screening → Shortlisted (stage `interview`) → Founder Introduction (attendance recorded, never changes the stage) → Interview availability → Interview scheduled → Interview completed → Final review (`final_evaluation`) → Selected (`accepted`) / Not selected (`rejected`) / Withdrawn (`withdrawn`, only on an explicit withdrawal).

The steps inside "Shortlisted" are derived from `os_recruitment_candidates` fields (`lifecycleStep()` in `src/lib/os/interview-scheduling.ts`), so earlier stage history stays valid.

## Timeline

One source: `RECRUITMENT.timeline` in `src/data/careers/recruitment.ts` (careers page, applicant dashboard, OS handbook, OS interviews page, PDF guides). The availability deadline is also stored in `os_recruitment_settings` (enforced by the database): change both together.

## Data (migration `20261221000000_recruitment_interviews.sql`)

- `os_recruitment_candidates`: `assigned_division_id`, `phase1_status`, `phase1_note`, `whatsapp_status`, `availability_*`, `no_slot_works`, `interview_slot_id`, `interview_status`, `interview_kind`, `alt_arrangement`, `comms` (email log).
- `os_interview_slots`: manager availability (division, start, length, timezone, max group size, format, notes, meeting link, status open → proposed → confirmed / cancelled).
- `os_interview_votes`: applicant availability, written only by `set_my_interview_availability()` (own division, before the deadline).
- `os_recruitment_evaluations`: interview evaluations reuse kind `interview`, plus `strengths`, `concerns`, `suggested_division_id`.

## Access

- Recruitment admins (`os_recruitment_admin()`): founders, the People manager (DIV-05), `recruitment` edit grants. See every division.
- Division managers: add and edit times for divisions they manage; see evaluations and team notes only for candidates allocated to their divisions (or their own).
- Applicants: `my_recruitment_journey()` returns only their own status, division, their division's slot times, their votes, their confirmed interview and the onboarding checklist. Never other applicants or internal notes.
- `os_recruitment_onboarding()`: booleans only (profile complete, public, connections) for the team.

## Screens

- Company OS → Recruitment → **Interviews & scheduling** (`/os/recruitment/interviews`): Overview (People dashboard), Interview times (manager availability), Schedule (proposal → save → publish; alternatives), Candidates (founder session, WhatsApp, step, interview, evaluation, Elco-Pass checklist).
- Candidate page: "Associate recruitment (phase 2)" box and the interview evaluation form.
- Applicants: `/dashboard/passport` shows the recruitment card (status, division, Phase 1, availability voting, confirmed interview, onboarding checklist, timeline).

## Scheduling rules

`proposeSchedule()`: most-available slot first, never above the group size, one division per group, one interview per candidate, no interviewer in overlapping slots, candidates without a common slot flagged for an individual/video interview (never rejected). A person saves the proposal and publishes it; publishing notifies the interviewer.

## Tests

`npm test` (scheduler + timeline) and `tests/db/recruitment-interviews.pglite.mjs` (42 checks: RLS, votes, deadline, placement guard, publishing, notifications, division-scoped assessments, withdrawals).

## Group interview system (6 Dec 2026, migration `20261222000000`)

- **Format:** Zoom, role-based group interviews of at most **6 candidates** and **45 minutes** (enforced on `os_interview_slots`; the scheduler never fills more than 6). Slots can be tied to one role (`role_key`).
- **Roles:** every candidate has an `assigned_role` inside their division (12 roles, `src/lib/os/interview-bank.ts`), editable on the candidate page and the Candidates tab.
- **Interview kit** (Company OS → Recruitment → Interviews → Interview kit): 45-minute plan, rules (60-second answers, no follow-ups), general questions, a question bank per role and six case cards per role. Saving a schedule gives every same-role candidate in a session a different case (`case_index`); the case card shows on the candidate page.
- **Rubric:** interview evaluations score six weighted criteria 1–5 (15/15/20/25/15/10) with four recommendations (strongly recommended … not recommended). The evaluation trigger accepts these for `kind = 'interview'`.
- **Video alternative:** People records "Video" under Schedule → Need an alternative; the candidate's case is copied to `video_case`; the applicant sees the five prompts and submits a private link with `set_my_video_interview()` before `video_closes_at` (Sat 12 Dec 23:59 WIB).
- **Revised dates:** applicants choose slots until Tue 8 Dec 12:00 WIB; interviews 9–12 Dec.
