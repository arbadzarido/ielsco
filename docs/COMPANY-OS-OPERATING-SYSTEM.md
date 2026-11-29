# Company OS as the operating system (26 Nov 2026)

What this release adds to `os.ielsco.com`, where its data comes from, and what still needs a founder decision.
Migration: `supabase/migrations/20261214000000_company_os_operating_system.sql` (additive, re-runnable; nothing deleted).

## 1. Structure

| Department | Divisions (manager) | Lead |
| --- | --- | --- |
| Operations | Operations (Ren), Business (Shafira), People (Yasmine) | Farrel (COO) |
| Growth | Growth (Didi), Marketing (Acha), Creative (Mojo) | Arba (CEO) |

- `os_divisions` gains `department`, `active`, `purpose`. DIV-06 is renamed **Business** (same id and code `PAR`, so every
  rule and record keeps working). **Marketing** is new: `DIV-10`, code `MKT`, owner PPL-0008 (Acha, manager).
- Community (DIV-01) and Courses & Learning (DIV-07) are **inactive**, not deleted: `os_my_workspaces()` no longer lists
  them; their timeline rows keep their labels. Neither had a task. Acha's old Growth membership is left for a founder to
  remove once the handover is agreed.
- Routes from the retired divisions (`marketing_collaboration`, `student_engagement`) are switched off. New routes:
  `content_brief` (Marketing → Creative), `distribution_plan` (Marketing → Growth), `creative_operations`,
  `creative_business`. Requests already link a project through `related_type/related_id`.
- Static names and order: `src/lib/os/org.ts`. Database membership stays the source of truth.

## 2. Screens

| Screen | What it does |
| --- | --- |
| `/os/departments`, `/os/departments/[operations\|growth]` | Org overview; per department: divisions with manager and live task counts, project matrix (Lead/Support per division), active work (task table), guides and SOPs, meetings and decisions, KPIs |
| `/os/d/<code>?tab=workflow` | Division working surface. **Growth**: content to distribute (next 30 days), distribution requests, KOL & UGC creator tracker, growth experiments. **Marketing**: send a structured content brief to Creative, review deliveries, briefs sent, calendar, campaigns. **Creative**: production queue with status, PIC, project, deadline, priority and revision rounds. **Business**: partners by category or by project, follow-ups due. **People**: recruitment pipeline by stage, onboarding, records, reviews, announcements, delegate and community follow-ups. **Operations**: the four project dashboards, overdue across projects |
| `/os/d/<code>?tab=guide` | Division guide with the manager's job description, decision rights, KPIs, deliverables, rhythm, workflows, team roles, tools, templates |
| `/os/portfolio`, `/os/portfolio/[circle\|gif\|elco\|course]` | Project dashboards: status, owner, open/overdue/blocked/due-14-days, live numbers, objectives, deadlines, priorities, KPIs, workstreams, budget note, TBC list; tabs for tasks (table), timeline (live TL status), team and division responsibilities, risks and dependencies, documents |
| `/os/tasks` | Spreadsheet-style task table: one row per task; inline Status (coloured), PIC, Department, Division, Project, Deadline, Priority; filters (project, department, division, month, status, PIC, search) and grouping (project, department, division, month, status, PIC); views All, My tasks, By project, By department, By month, Overdue, Upcoming deadlines, Needs cleanup. Quick-add row. The old Board stays as a secondary view |
| `/os/handbook`, `/os/handbook/[slug]` | Department guides, division guides (with job descriptions), SOPs, guides, project responsibility guides and the HQ Leaders Meeting #1 pack |
| `/os/api/files/[key]` | The meeting deck and four project learning decks, staff only, OS host only, fixed file list |
| `/os/partnerships` | Category and project fields, filters, "By category" view. Communication history is the record's comments |

## 3. Data sources (no guessed tables)

| Project | Live source | Function |
| --- | --- | --- |
| GIF | `gif.applications`, `gif.participants`, `gif.payments` (cohort `summer-2027`) | `os_programme_live_stats` (existing) via `os_portfolio_live_stats('gif')`; paid totals for founders and programme approvers only |
| IELS Circle | `event_registrations` (`event_id like 'circle%'`), `circle_session_checkins`, `circles` + `circle_members` | `os_portfolio_live_stats('circle')` |
| IELS Course | `course_memberships`, `course_cohorts`, `course_waitlist`, `course_payment_orders` (production), `tutoring_enrolments` | `os_portfolio_live_stats('course')` |
| Elco AI | `elco_account_links`, `elco_benefit_grants` | `os_portfolio_live_stats('elco')` |

All four return counts only, to staff only. **Missing source:** Elco users, subscriptions and usage live in Elco's own
database (Railway). Smallest step: a signed, aggregate-only endpoint on the Elco API (sign-ups, active, paying by day)
that the OS reads server-side, using the existing IELSco ↔ Elco integration signing.

Static facts (objectives, milestones, division lines, risks, TBC) are in `src/content/os/portfolio.json`, generated from
`scripts/company-os/hq-decks/facts.py`, which also builds the decks. Sources: live OS (26 Nov), site source on main
5db3f4e, the six Division Manager Appointment Agreements, recorded founder decisions.

## 4. Existing data

- Tasks: only the new `department` column is written (from each task's division) with row triggers paused for that one
  statement, so `updated_at`, notifications and activity are untouched. 174 tasks before and after.
- Partnerships: `partner_category` set only where unambiguous (University/Institution → academic; Student
  organisation/Youth community → community). Coordinators and vendors stay uncategorised.
- Two projects added: **Elco AI** (ELC) and **IELS Course** (IEL), owner Arba until the founders name one, no invented
  dates or targets. PRJ-0032 (IELS Circle) and PRJ-0033 (GIF Summer 2027) get portfolio keys.

### Task cleanup proposal (nothing was changed)

On 26 Nov: 147 open tasks, 21 overdue, 9 in Backlog past their deadline (6 in IELSco Recruitment Batch 4, 2 in 7 Day
English Learning, 1 in GIF), 15 open tasks without a division. Proposal: each PIC works the **Needs cleanup** and
**Overdue** views this week: new deadline, move it on, or **Cancelled** with the reason in the task (cancelled tasks stay
searchable). Founders review the list weekly until it is empty. Projects PRJ-0029 (ends 30 Nov) and PRJ-0031
(Cancelled) can be closed by their owner after that.

## 5. Tests

```bash
node --test tests/company-os-*.test.mjs                                   # 165, incl. company-os-org.test.mjs
node tests/db/company-os-operating-system.pglite.mjs supabase/migrations  # 37: structure, tasks, partners, Growth registers, routes, portfolio, live stats, RLS
```
The earlier PGlite suites (company-os 157, work 128, workspaces 53, requests 98, programmes 70, subdivisions 53,
division-foundation 34) pass unchanged.

## 6. Decisions for the founders

1. Confirm the Lead/Support matrix per project (proposed: Circle → People; GIF → Operations + Business; Elco AI → Growth; IELS Course → Operations).
2. Where former Community and Learning work sits; where role L1 Learning Content Developer goes; confirm the proposed moves of G1, G4 (Marketing), C1 (People), C2 (Growth), L2 (Operations).
3. Marketing ↔ Growth scope in writing (the agreements require it).
4. Owners, PICs and 2027 targets for Elco AI and IELS Course; IELS Course cohort calendar; Circle next cohort.
5. Remove Acha's old Growth membership (Admin) when ready; give recruiters a `recruitment` grant.
6. GIF facts register still shows USD 899; the site uses USD 799 / 999 since 24 Nov: update `/os/gif` facts.
7. Timeline items whose lead division was Community or Courses & Learning (TL-063–TL-080) need a new lead division.
8. Approve the Handbook drafts (status "Draft for HQ Leaders review").

## 7. Assignments, proof of work and review (29 Nov 2026)

Migrations `20261215000000_company_os_submissions.sql` (additive) and `20261215010000_company_os_assignments_nov30.sql`
(12 assignments, idempotent by `assignment_key`).

- **Lifecycle on the existing statuses:** Assigned (Backlog/Ready) → Started (In Progress) → Under review (In Review)
  → Revision requested (In Progress) → Approved (Done). A task with `submission_required` reaches In Review or Done only
  through `os_task_submit` / `os_task_review`; a direct status change is refused for everyone (Cancel still works). Only
  the creator, the reviewer, a founder, or a division lead who isn't the owner can change what must be submitted.
- **Submissions:** `os_task_submissions` (rounds) + `os_task_submission_items` (Google Doc/Sheet/Drive folder links,
  other links, PDF/Word/image/any file uploads, written explanation). Settings per task: accepted types, minimum files,
  Drive link required, evidence required, review required, reviewer and chain. Every round stays readable.
  Files are uploaded one per request (Vercel's ~4.5 MB body limit, so 4 MB per file) to
  `<approved folder>/OS Submissions/<TSK-id> <title>` in Drive; larger files are shared as a Drive link.
- **Review:** approve, request a revision (comment required), or approve and pass to another reviewer (a Director).
  `os_task_review_events` keeps every step.
- **Automatic start:** `auto_start_on` signals per task: `report_doc` (Create my report document), `document` (a
  document linked to the task), `submission_upload`, `campaign_item`, `content_request` (a content brief),
  `partnership`, `recruitment` (a candidate stage change), `creator`. The person's own action starts their open
  assignment once; opening a page never does. `content_pillar`, `request_upload`, `checklist` are reserved for the
  Creative/Growth release.
- **Notifications:** `tracked` (the person's own "You've started / submitted", shown once as a small toast at the top
  centre and kept in Notifications), `submission_new` (to the reviewer), `submission_reviewed` (to the owner).
- **Board:** `/os/assignments` (view `os_assignment_board`): Manager reports · 30 Nov, Division assignments · 7 Dec,
  Needs my review, Mine, All.
- **Report template:** `src/lib/os/report-template.ts`; each Manager's copy comes from
  `POST /os/api/tasks/[id]/report-doc` (Google Doc in the division's HQ folder, registered and linked to the task).
  Founders file the master copy with `POST /os/api/tasks/report-template` (02.1 Master Templates, TPL-D24).
- **Drive folders:** Company OS may now create subfolders inside approved route folders (`ensureFolder`, found again by
  exact name). It still never renames, moves or deletes folders or changes sharing.

## 8. Content workflow: Marketing → Creative → Growth → proof → archive (29 Nov 2026)

Migrations `20261216000000_company_os_content_workflow.sql` and `20261216010000_company_os_project_tasks.sql`.

- **One record per piece of content:** the content-brief request (`os_requests`) + `os_content_requests` (project,
  pillar, platform, type, publish date, deliverables, caption, Figma, calendar item, Drive folder, brief Doc). The
  calendar item (`os_campaign_items.request_id`) points back at it; Creative's queue, Growth's calendar and the request
  page are views of the same record.
- **Drive:** sending a brief creates `<HQ Creative folder>/Content Requests/<PROJECT>/<PROJECT>_<YYYY-MM-DD>_<PLATFORM>_<Title>_<REQ-ID>`
  with `00 Brief — REQ-ID` (Google Doc). Creative uploads deliverables on the request (one file per call, 4 MB) into
  `Round N`, named `REQ-ID_RN_<file>`, recorded in `os_request_files`. When Marketing accepts the delivery the last round
  is marked final. Nothing is moved or deleted in Drive.
- **Calendar:** a brief with a publish date and no calendar item gets one (status In production, division Marketing).
  Growth marks it Published with the post link as proof.
- **Pillars:** `os_content_pillars`, eight starting pillars from `strategy/content-pillars.md`; weekly frequency left
  for Marketing to set. Growth's planner suggests slots from the frequency and lists gaps (pillar below its weekly
  frequency) and conflicts (more than two items a day on one platform).
- **Partner and creator distribution:** `os_partner_distributions` (Media Partner story, feed, collaboration, KOL, UGC):
  partner, content, requested date, availability confirmation, PIC, status; Published requires the proof link.
- **Signals:** `content_pillar` (Marketing adds a pillar) and `request_upload` (Creative uploads a deliverable) now start
  the matching assignment.
- **Project tasks:** 21 SMART tasks (7 each for IELS Circle, Elco AI, IELS Course) with owner, reviewer, deadline,
  definition of done and required proof. GIF already had 121 tasks, so none were added there.

## 9. Content review gates (29 Nov 2026)

Migration `20261217000000_company_os_content_review.sql`. Replaces the release-2 request flow for new content (those
tables stay, empty, for history). Production audit found 0 content requests ever created; Creative's upload control only
appeared after a request was accepted and its Drive folder existed, and server uploads were capped near 4 MB by Vercel.

- **One record:** `os_campaign_items` (Content ID `MKT-NNNN`, the same ID as TPL-D23 and the calendar row) with
  `workflow_stage`: draft → brief_review → (brief_revision ↺) → brief_approved → assigned → in_production →
  delivery_review → (delivery_revision ↺) → final_approved → scheduled → published; plus on_hold, rejected, cancelled.
  Calendar `status` follows the stage. Stage, people and Drive columns change only through `os_content_act`.
- **Brief:** Marketing fills the form (pillar, objective, platform/format, audience, key message, hook, copy and visual
  direction, references, assets, CTA, caption, date). Submit generates `Brief vN` as a Google Doc in TPL-D23's
  structure and snapshots the fields in `os_content_brief_versions`. The brief is locked while in review/production.
- **Review:** the Marketing Manager (DIV-10 owner, else its manager; founders too) approves, requests a revision
  (comment required) or rejects (reason required), never on their own brief. Then assigns the Creative PIC and deadline.
- **Creative:** uploads go from the browser straight to Drive through a resumable upload session (up to 2 GB per file;
  the server checks the file landed in this item's folder before recording it in `os_content_files`). Folder:
  `HQ Creative/Content Requests/<PROJECT>/<PROJECT>_<DATE>_<PLATFORM>_<Title>_<MKT-ID>/` with Brief, References,
  Working Files, Round N, Publication Proof. Figma link and notes on the item. Submit delivery needs a file in the round.
- **Delivery review:** accept (that round's files become final), revise (comment; 2 revision rounds by default, the
  Manager can allow more), reject. Every round is kept.
- **Growth:** gets the final files, caption and date; the DIV-03 owner/manager is the default distribution PIC.
  Schedule, then Publish with the live https link, which is stored as proof. Published can't be typed in directly.
- **Tracker:** `/os/content` (view `os_content_tracker`): views Active, Needs my action, In review, Creative queue,
  Ready to publish, All; filters brand, project, stage, platform, PIC, search. Detail page shows brief versions, files
  by round and the full history (`os_content_events`). Notifications go to whoever must act next.
- **Tests:** `tests/db/company-os-content-review.pglite.mjs` (38 checks), `tests/company-os-content-brief.test.mjs` (3).

## 10. Partnerships, formal documents, streams and templates (29 Nov 2026)

Migrations `20261218000000_company_os_partnerships_documents.sql` and `20261218010000_company_os_gif_prospect_research.sql`.

- **Lifecycle** (`os_partnerships.lifecycle_stage`): Research → Qualification → Ready to approach → Approached →
  Follow-up → Meeting → Proposal → Negotiation → MoU / agreement → Confirmed / active → Completed, plus On hold,
  Unresponsive, Declined, Lost. The old `stage` column follows automatically. "Ready" needs a PIC, rationale, concept,
  what we offer, channel, a contact route, the next action and three ticks (route checked, deck ready, message approved
  by the Business lead). "Confirmed" needs a signed agreement or an accepted proposal / terms version.
- **History** (`os_partnership_events`): every stage change (written by the database), contact, reply, meeting,
  follow-up, note, version and signing step. Nobody can edit or delete it.
- **Versions** (`os_partnership_versions`): proposals, terms, decks, MoU / agreement drafts, offering letters and
  meeting notes. Adding a version supersedes the open one; accepted / rejected needs who and how.
- **Research profile:** country, website, rationale, contact (only names and professional emails from official pages;
  email status says how it was found), channel, concept, what we offer / need, strategy, SND, sources, notes.
  The 16 GIF Summer 2027 prospects (PRJ-0033) were researched on 29 Nov 2026: university international offices with
  official inboxes (UM, UTM, Chula), NUS through its enquiry form, PERMITHA's published inbox; PPI Singapura / Malaysia,
  campus clubs, vendors and embassy details are marked as not found or not researched. All stay in Research.
- **Decks:** the five approved Partnership Slides masters (folder `1MSPVlnQQz38h-zX9fKMjISMWk2O1FE3J`) are copied into
  `<Business folder>/Partnerships/<OPP-ID Organisation>/` and recorded as a deck version; masters are never edited.
  If the connected account can't read a master, the page gives Google's "Make a copy" link instead. There is no
  GIF-specific pitch deck among the masters: flagged on every partnership.
- **Numbering:** MoU (`MOU`), Partnership Agreement (`PKS`) and Offering Letter (`OL`) rules for IELSco and Elco AI,
  next to the Official Letter (`SK`). Same engine as before (locked counter + register), founders configure formats.
- **Signing** (`os_signing_update`, `os_signing_events`): parties, signatories, sent / signed dates, final signed file
  and outcome, on agreements and letters. Only after approval and numbering; "Signed" needs the file, the date and an
  explicit confirmation. Business can draft an MoU or agreement from a partnership; signers still approve it.
- **Streams:** HQ / IELSco / Elco AI / GIF labels on projects, tasks, partnerships, content, documents, agreements and
  letters (from company, GIF for records tied to a GIF project). Labels only; access is unchanged. Ported from PR #76
  without its access changes; PR #76 itself stays unmerged.
- **Templates:** scope (general / division / project / formal), purposes and title examples; the picker filters by
  purpose, scope, division, category, type and company, and formal templates explain that numbers come only from Legal.
- **Recruiters:** People division members can screen; founders or the People manager grant or remove the recruiter
  grant on the Recruitment page.
- **Elco metrics:** product KPIs whose source was "to be confirmed" are documented as manual weekly entry from the Elco
  admin dashboard (owner logs it) until the automatic feed exists.
- **GIF preparation pathway task:** owner Business (Shafira), Operations (Ren) supporting.
- **Tests:** `tests/db/company-os-partnerships-documents.pglite.mjs` (48), `tests/company-os-partnerships.test.mjs`. Follow-up `20261218020000_company_os_template_catalog_fixes.sql`: the 33 Drive masters registered in the picker (legal ones founders-only internal drafts), the content reviewer can be changed only by the Marketing Manager or a founder, and new records get a stream from their company or GIF project.
