-- Company OS: manager feedback decision matrix, partner deliverables, automatic partner follow-up dates (14 Dec 2026).
--
-- 1. os_improvement_items: every suggestion from the "Division Workflow & Company OS Improvement Report" assignments
--    (TSK-0256…0261), with the manager's ORIGINAL words kept verbatim, plus the problem, proposed solution, benefit,
--    complexity, priority and a decision (Implement Now / Later / Already Exists / Not Recommended / Needs Clarification).
--    Seeded from the four submitted reports and the one partial People draft (read 14 Dec 2026). The Creative report was
--    not written, so it has no rows. Founders decide and edit; managers read the matrix; nobody deletes rows.
-- 2. os_partnership_deliverables: what was promised to and by each partner, with owner, deadline, status and proof
--    (Business report, priority 1). Same visibility as the partnership.
-- 3. A partnership moved to "approached" or "follow_up" gets a follow-up date 7 days out when none is set (Business
--    report: the Follow Up column stayed empty). A follow-up date still in the future is never changed.
--
-- Additive and re-runnable: new tables, one new trigger, seed rows keyed by item_key (never inserted twice, never
-- overwritten once a founder edits them). Nothing existing is changed or deleted.
-- Docs: docs/COMPANY-OS-WORK-MODEL.md. Tests: tests/db/company-os-work-model.pglite.mjs.

-- ── 1. Decision matrix ─────────────────────────────────────────────────────────────────────────────────────────────

create sequence if not exists public.os_improvement_seq;

create table if not exists public.os_improvement_items (
  id                 text primary key default ('IMP-' || lpad(nextval('public.os_improvement_seq')::text, 4, '0')),
  item_key           text not null unique,
  source_task_id     text references public.os_tasks (id) on delete set null,
  source_ref         text,                       -- the report reference, e.g. HQ-RPT-2026-003 § 6
  source_status      text not null default 'submitted' check (source_status in ('submitted', 'draft')),
  division_id        text references public.os_divisions (id),
  author_person_id   text references public.os_people (id) on delete set null,
  original_feedback  text not null check (length(trim(original_feedback)) > 0),
  problem            text,
  proposed_solution  text,
  benefit            text,
  complexity         text not null default 'medium' check (complexity in ('low', 'medium', 'high')),
  priority           text not null default 'P3 Normal' check (priority in ('P1 Critical', 'P2 High', 'P3 Normal', 'P4 Low')),
  decision           text not null default 'needs_clarification'
                       check (decision in ('implement_now', 'later', 'already_exists', 'not_recommended', 'needs_clarification')),
  decision_note      text,
  where_in_os        text,                       -- where it lives (or will live) in Company OS
  status             text not null default 'open' check (status in ('open', 'in_progress', 'done', 'deferred', 'closed')),
  implemented_ref    text,                       -- PR or release that implemented it
  decided_by         text references public.os_people (id) on delete set null,
  decided_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists os_improvement_items_div_idx on public.os_improvement_items (division_id, decision);

alter table public.os_improvement_items enable row level security;
revoke all on public.os_improvement_items from anon, authenticated;
grant select on public.os_improvement_items to authenticated;
grant update (problem, proposed_solution, benefit, complexity, priority, decision, decision_note, where_in_os, status, implemented_ref)
  on public.os_improvement_items to authenticated;
grant insert (item_key, source_task_id, source_ref, source_status, division_id, author_person_id, original_feedback, problem, proposed_solution,
              benefit, complexity, priority, decision, decision_note, where_in_os, status, implemented_ref)
  on public.os_improvement_items to authenticated;
grant select, insert, update on public.os_improvement_items to service_role;
grant usage on sequence public.os_improvement_seq to authenticated, service_role;

-- Founders and managers read the whole matrix (it is about how the company works, not about any person); the author
-- always sees their own rows. Only founders write. The original feedback can never be edited (no column grant).
drop policy if exists os_improvement_items_read on public.os_improvement_items;
create policy os_improvement_items_read on public.os_improvement_items for select to authenticated
  using (public.os_is_founder() or author_person_id = public.os_current_person()
         or exists (select 1 from public.os_person_divisions d join public.os_people p on p.id = d.person_id
                    where d.person_id = public.os_current_person() and d.is_manager and p.org_role in ('manager', 'founder')));
drop policy if exists os_improvement_items_write on public.os_improvement_items;
create policy os_improvement_items_write on public.os_improvement_items for update to authenticated
  using (public.os_is_founder()) with check (public.os_is_founder());
drop policy if exists os_improvement_items_insert on public.os_improvement_items;
create policy os_improvement_items_insert on public.os_improvement_items for insert to authenticated
  with check (public.os_is_founder());

create or replace function public.os_improvement_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and (new.decision is distinct from old.decision or new.decision_note is distinct from old.decision_note) then
    new.decided_by := coalesce(public.os_current_person(), new.decided_by);
    new.decided_at := now();
  end if;
  if tg_op = 'UPDATE' then
    new.original_feedback := old.original_feedback;   -- managers' words are never rewritten
    new.item_key := old.item_key;
  end if;
  return new;
end $$;
revoke all on function public.os_improvement_touch() from public, anon, authenticated;
drop trigger if exists os_improvement_items_touch on public.os_improvement_items;
create trigger os_improvement_items_touch before insert or update on public.os_improvement_items
  for each row execute function public.os_improvement_touch();

-- Seed. Original feedback is quoted exactly as written in each report (Indonesian kept as written). The author and
-- division come from the report task, so the rows only appear where those tasks exist (production), not in a fresh DB.
insert into public.os_improvement_items (item_key, source_task_id, source_ref, source_status, division_id, author_person_id,
  original_feedback, problem, proposed_solution, benefit, complexity, priority, decision, decision_note, where_in_os, status, decided_at)
select v.k, t.id, v.ref, v.src, t.division_id, t.owner_person_id, v.orig, v.problem, v.solution, v.benefit, v.cx, v.pr, v.dec, v.note, v.loc,
       case v.dec when 'already_exists' then 'closed' when 'later' then 'deferred' when 'implement_now' then 'in_progress' else 'open' end, now()
from (values
  -- Operations · Ren · TSK-0259 · HQ-RPT-2026-001
  ('ops-01', 'TSK-0259', 'HQ-RPT-2026-001 § 8, § 13', 'submitted',
   $q$Operation Manager Dashboard: CTA Tracker for Ops Division, project timeline, progress by project, upcoming milestones, overdue tasks, pending decisions, cross-division requests, team workload, risks, Approved reusable templates, checklists, SOPs. · Build a manager-level Operations Command Center that aggregates project progress, milestones, overdue tasks, pending decisions, cross-division requests, and team workload. Jadi satu tab udah centralized semua kebutuhan manager.$q$,
   'A manager has to open several pages to see the state of the division.', 'Assignments → Overview: one manager view with due/overdue work, reviews waiting, blocked items and team workload for the selected month or week; links to requests, milestones and templates.',
   'One place to run the division each week.', 'medium', 'P1 Critical', 'implement_now', 'Built as the Overview and Workload views in Assignments & Reports (one data source, no new tracker).', 'Assignments → Overview'),
  ('ops-02', 'TSK-0259', 'HQ-RPT-2026-001 § 3, § 12', 'submitted',
   $q$aku butuuh sheet untuk mengerjakan seluruh CTA ku di company OS, karena aku terbiasa make spreadsheet yang tercentralized jadi i hope workingsheetnya bentuknya familiar dan memudahkan untuk planning projectt$q$,
   'The manager did not find a spreadsheet-like place to plan all CTAs.', 'Use the Tasks table view (group by project, division, month, status or PIC); the tours now point to it.',
   'Familiar sheet-like planning without leaving the OS.', 'low', 'P2 High', 'already_exists', 'Tasks → table view already groups and edits like a sheet; discoverability fixed in the Manager tour and Help.', 'Tasks → Table'),
  ('ops-03', 'TSK-0259', 'HQ-RPT-2026-001 § 3', 'submitted',
   $q$team kadang suka males update status cta di tracker, they only confirmed by whatsapp · buat dashboard yang gamang di akses tanpa perlu banyak klik dan nyari-nyari folder$q$,
   'Status updates happen in chat because updating the tracker takes too many clicks.', 'My Work: one list per person with Start / Submit in one click; status follows real activity (start, submit, review).',
   'The record stays current without extra work.', 'medium', 'P1 Critical', 'implement_now', 'My Work view in Assignments & Reports; status already follows activity (since #85).', 'Assignments → My Work'),
  ('ops-04', 'TSK-0259', 'HQ-RPT-2026-001 § 8, § 10', 'submitted',
   $q$Cross-Division Request Tracker: disini keliatan requestan dari div operation ke semua divisi yang ada di iels not only creative karena operation juga butuh partners, speakers, delegates dll. · Synergy Tracker$q$,
   'Ops needs to request work from every division and track it.', 'Requests already route between divisions with PIC, due date, status, revisions and final files.',
   'No new tracker to maintain.', 'low', 'P2 High', 'already_exists', 'Use Requests (the "Synergy Tracker"). Routes cover Creative, Business, People, Growth and Marketing; a missing route is added on request.', 'Requests'),
  ('ops-05', 'TSK-0259', 'HQ-RPT-2026-001 § 8', 'submitted',
   $q$Central Document Centre: Searchable documents by project, phase, document type, year/batch, owner, version, and approval status.$q$,
   'Documents must be findable by project and owner.', 'Documents already filters by type, status, division, sensitivity and category, with version and approver fields; an owner and project filter is the gap.',
   'Faster retrieval.', 'low', 'P3 Normal', 'later', 'Add owner and project filters to Documents in a later small release.', 'Documents'),
  ('ops-06', 'TSK-0259', 'HQ-RPT-2026-001 § 8, § 13', 'submitted',
   $q$Create separate but interconnected workspaces for Project Manager, Course Manager, and Delegate Experience, with clear ownership and shared project/programme data.$q$,
   'Three functional areas, none staffed yet.', 'Programme dashboards (GIF, Circle, Course) and the GIF workspace already hold shared programme data; role workspaces follow when the roles are filled.',
   'Avoids building screens nobody uses yet.', 'high', 'P3 Normal', 'later', 'Revisit when the Course Manager and Delegate Experience roles are staffed (recruitment phase 2).', 'Project dashboards'),
  ('ops-07', 'TSK-0259', 'HQ-RPT-2026-001 § 12', 'submitted',
   $q$butuh semua template persuratan, butuh template SOP require apa ajaa, pokoknya guideline operation manager dan segala kebutuhan documentnnyaa, butuh template project management sheet segera$q$,
   'The manager does not know which templates exist and which are missing.', 'Templates and the SOP library exist (Documents → New from template, Help → SOPs). The list of missing Ops templates needs to be agreed.',
   'No duplicate templates.', 'medium', 'P2 High', 'needs_clarification', 'Ren to list the three templates needed first (e.g. rundown, RAB, risk log); Ops lead confirms; then they are added to the catalogue.', 'Documents → Templates'),
  ('ops-08', 'TSK-0259', 'HQ-RPT-2026-001 § 10', 'submitted',
   $q$belum ada synergy tracker yang lengkap dan aku belum begitu mengerti partnership bakalan bantu nyari apa aja? Apakah include speakers, mentor, dll? Apa itu urusan people?$q$,
   'Scope between Business and People for speakers, mentors and delegates is unclear.', 'A founder decision on who sources speakers and mentors (Business) versus delegates and volunteers (People).',
   'Clear hand-offs.', 'low', 'P1 Critical', 'needs_clarification', 'Reserved founder decision (division boundary). Recommendation: Business sources external speakers, mentors and venues; People handles delegates, volunteers and internal staffing.', 'Departments → Guide'),
  ('ops-09', 'TSK-0259', 'HQ-RPT-2026-001 § 13', 'submitted',
   $q$Implement the project/CTA and cross-division request workflows before advanced automation. Standardise required fields, statuses, PIC accountability, deadlines, evidence links, and handover rules first.$q$,
   'Tasks are created without purpose, outcome or a link to a project.', 'One work model: every task needs a purpose, a link (objective, project or recurring responsibility), an expected outcome, an owner and a deadline; category and effort recorded.',
   'Comparable, accountable work across divisions.', 'medium', 'P1 Critical', 'implement_now', 'The work model fields and checks ship with the work model release.', 'Tasks → New task'),
  -- Growth · Didi · TSK-0256 · HQ-RPT-2026-003
  ('gro-01', 'TSK-0256', 'HQ-RPT-2026-003 § 6, § 13', 'submitted',
   $q$Knowing what belongs in Company OS or in chat. Outcome: one simple rule shown in the workspace · make Company OS the single record for requests, feedback and approvals. Use WhatsApp only to notify, follow up and clarify.$q$,
   'People are unsure what must be recorded in the OS.', 'One rule shown in Assignments and the Help Center: requests, feedback, approvals and final files live in the OS; chat is for notice, follow-up and quick questions. Urgent chat approvals are recorded the same day.',
   'Nothing gets lost in chat.', 'low', 'P1 Critical', 'implement_now', 'Rule published in Help ("Company OS or chat?") and shown on Assignments. Urgent approver: the division manager, or a founder for spending and public statements.', 'Assignments, Help Center'),
  ('gro-02', 'TSK-0256', 'HQ-RPT-2026-003 § 9', 'submitted',
   $q$A request is sent, or a review waits more than 48 hours · Company OS notifies the owner or approver$q$,
   'Reviews wait without anyone noticing.', 'A 48-hour review window: Reviews shows how long each submission has waited; the reviewer gets a reminder in Notifications → Needs attention once it passes 48 hours.',
   'Fewer items stuck in review.', 'low', 'P1 Critical', 'implement_now', 'Review window is configurable (default 48 h).', 'Assignments → Reviews, Notifications'),
  ('gro-03', 'TSK-0256', 'HQ-RPT-2026-003 § 9', 'submitted',
   $q$7 days after publishing · Remind the Social Media Manager to fill results and reasons; draft the weekly recap$q$,
   'Day-7 results stay blank.', 'Published content without results after 7 days appears in the Growth owner''s Needs attention list.',
   'Weekly analysis has data.', 'low', 'P2 High', 'implement_now', 'Reminder only; results are still entered by a person.', 'Notifications'),
  ('gro-04', 'TSK-0256', 'HQ-RPT-2026-003 § 6', 'submitted',
   $q$A tracker for UGC creators, KOLs and Brand Ambassadors. Outcome: status, deliverables and pay in one place$q$,
   'Creator work needs one record.', 'The Growth creator register already tracks KOL, UGC and community creators with status, follow-up, deliverables and results.',
   'No parallel sheet.', 'medium', 'P2 High', 'already_exists', 'Brand Ambassador type and pay fields wait for the UGC/BA budget decision (see gro-05).', 'Growth → Creators'),
  ('gro-05', 'TSK-0256', 'HQ-RPT-2026-003 § 6, § 9, § 13', 'submitted',
   $q$UGC pay calculation. Outcome: enter verified views once and pay is calculated · Decisions needed from the founders: the UGC rate and monthly budget (proposed Rp2,000 per 1,000 views and Rp2,000,000 per month)$q$,
   'Pay depends on a rate and budget that are not approved.', 'After the founders approve the rate and budget, add a calculated (never automatic) pay estimate to the creator register; payment stays a manual, approved step.',
   'Fewer calculation errors.', 'medium', 'P2 High', 'needs_clarification', 'Reserved founder decision: rate and monthly budget. No pay is calculated or promised in the OS until then.', 'Growth → Creators'),
  ('gro-06', 'TSK-0256', 'HQ-RPT-2026-003 § 6', 'submitted',
   $q$Recording one request in both Sheets and Company OS. Outcome: record once · Request flow split across WhatsApp, Sheets and Company OS. Outcome: one record from request to approval$q$,
   'The same work is entered twice.', 'Requests and the content flow already carry a request from brief to approval; new tasks are now checked for duplicates before they are created.',
   'Record once.', 'low', 'P2 High', 'implement_now', 'Duplicate check on task creation ships with the work model; the rule (gro-01) retires the parallel sheet.', 'Tasks → New task'),
  ('gro-07', 'TSK-0256', 'HQ-RPT-2026-003 § 6', 'submitted',
   $q$Feedback happens in chat, so decisions are easy to lose. Outcome: feedback written on the work item$q$,
   'Feedback in chat is lost.', 'Review comments on submissions, task comments and content review notes already record feedback on the item.',
   'Decisions are kept.', 'low', 'P2 High', 'already_exists', 'Covered by the rule in gro-01.', 'Task → Submission and review'),
  ('gro-08', 'TSK-0256', 'HQ-RPT-2026-003 § 6', 'submitted',
   $q$I am still a bit confused because I am not used to it yet. Outcome: new members know where to start$q$,
   'New managers do not know where to start.', 'Updated Manager and Associate tours explain Project → Task → Assignment → Report → Review → Performance with a demo, restartable from Help.',
   'Faster onboarding.', 'medium', 'P2 High', 'implement_now', 'Ships with the tours update.', 'Help Center → Tours'),
  ('gro-09', 'TSK-0256', 'HQ-RPT-2026-003 § 8', 'submitted',
   $q$Growth Dashboard (social media analysis): Weekly and monthly results per brand, best and weak posts and why (a Docs report is the fallback)$q$,
   'No performance view.', 'Collect the 4-week baseline in the content results first, then build the view.',
   'Data before dashboards.', 'medium', 'P4 Low', 'later', 'The report marks it optional; revisit after the baseline (end of January 2027).', 'Content'),
  ('gro-10', 'TSK-0256', 'HQ-RPT-2026-003 § 13', 'submitted',
   $q$the boundary between Growth and Marketing$q$,
   'Both divisions plan campaign content.', 'Division purposes already state it: Marketing owns message, briefs and approval; Growth owns distribution, creators and results. One shared content calendar.',
   'No overlap.', 'low', 'P2 High', 'already_exists', 'Written in Departments → Guide and the content flow (Marketing creates, Growth distributes). Founders may refine it.', 'Departments, Content'),
  -- Business · Shafira · TSK-0261 · HQ-RPT-2026-005
  ('bus-01', 'TSK-0261', 'HQ-RPT-2026-005 § 4, § 8, § 12', 'submitted',
   $q$Deliverables Tracker: What was promised to and by each partner: deliverable, owner, deadline, status and proof link.$q$,
   'Commitments to and from partners are not recorded in one place.', 'A Deliverables section on every partnership: direction (to / from partner), deliverable, owner, deadline, status, proof link.',
   'Late deliverables are visible early; sponsors get a record.', 'medium', 'P1 Critical', 'implement_now', 'Built on the partnership record, same permissions.', 'Partnerships → partner → Deliverables'),
  ('bus-02', 'TSK-0261', 'HQ-RPT-2026-005 § 6, § 9', 'submitted',
   $q$Follow Up column is empty, so no date tells the PIC when to act. · Reminder when a partner stays at Contacted for more than 7 days without response.$q$,
   'Follow-ups depend on memory.', 'When a partner moves to Approached or Follow-up without a date, the follow-up date is set 7 days out; a due follow-up appears in the PIC''s Needs attention list.',
   'No partner is forgotten.', 'low', 'P1 Critical', 'implement_now', 'A follow-up date still in the future is kept.', 'Partnerships, Notifications'),
  ('bus-03', 'TSK-0261', 'HQ-RPT-2026-005 § 9', 'submitted',
   $q$Escalation to the business manager if the PIC does not respond to a reminder.$q$,
   'Stalled partners go unnoticed.', 'Follow-ups more than 3 days late show in the Business manager''s Needs attention list.',
   'Stalls surface.', 'low', 'P2 High', 'implement_now', 'Escalation threshold: 3 days after the follow-up date.', 'Notifications'),
  ('bus-04', 'TSK-0261', 'HQ-RPT-2026-005 § 9', 'submitted',
   $q$Deliverables list generated automatically when a partner is confirmed.$q$,
   'Manual setup of deliverables.', 'Generate from a per-category template once templates exist.',
   'Saves setup time.', 'medium', 'P3 Normal', 'later', 'Needs agreed deliverable templates per partner category first (bus-07).', 'Partnerships'),
  ('bus-05', 'TSK-0261', 'HQ-RPT-2026-005 § 8, § 10', 'submitted',
   $q$Media Partner Requests: Growth requests for distribution: content link, platform, date, partner, PIC and confirmation status.$q$,
   'Growth cannot see media-partner confirmation.', 'Partner distributions already record the asks to media partners and KOLs with status and proof.',
   'No status questions in chat.', 'low', 'P2 High', 'already_exists', 'Use Partnerships → distributions on the content item.', 'Content → Distribution'),
  ('bus-06', 'TSK-0261', 'HQ-RPT-2026-005 § 6', 'submitted',
   $q$Stage names are not visible as a defined flow, so progress after Identified cannot be monitored.$q$,
   'Stages were not a defined flow.', 'The partnership lifecycle (research → … → active) with gates shipped in #89.',
   'Progress is monitorable.', 'low', 'P2 High', 'already_exists', 'Released 29 Nov 2026 (#89), after the report draft was started.', 'Partnerships'),
  ('bus-07', 'TSK-0261', 'HQ-RPT-2026-005 § 13', 'submitted',
   $q$Set up a legal framework for partnerships. Create MoU / partnership agreement templates for each category (academic, media, corporate or sponsor), reviewed by legal or leadership before use.$q$,
   'No reviewed agreement per category.', 'Founders approve one MoU/PKS template per category after legal review; signing tracking already exists.',
   'Commitments are protected.', 'high', 'P2 High', 'needs_clarification', 'Reserved founder/legal decision. Recommendation: start with the academic and media templates (most active pipelines).', 'Documents → Templates (formal)'),
  ('bus-08', 'TSK-0261', 'HQ-RPT-2026-005 § 8', 'submitted',
   $q$Templates and SOP library: Proposal slides, MoU per category, Sales MoM, email and chat templates, Partner Relationship Management document.$q$,
   'Templates are scattered.', 'Proposal templates and decks per partner type (DOC-0117…0138) and meeting minutes exist; MoU per category is bus-07.',
   'One library.', 'low', 'P3 Normal', 'already_exists', 'Email/chat templates and the relationship document can be added as templates by Business.', 'Documents → Templates'),
  ('bus-09', 'TSK-0261', 'HQ-RPT-2026-005 § 8', 'submitted',
   $q$Project partner view: Every partner linked to a project with its stage and deliverables.$q$,
   'Projects cannot see their partners.', 'Show linked partnerships and their deliverables on the project page.',
   'Project teams see partner status.', 'low', 'P3 Normal', 'later', 'Partnerships already link to a project; the project page section is next.', 'Projects → project'),
  ('bus-10', 'TSK-0261', 'HQ-RPT-2026-005 § 8', 'submitted',
   $q$Partner performance dashboard: Conversion, response time, deliverables on time and applicants per partner.$q$,
   'No partner performance view.', 'Build after deliverables and follow-ups have a month of data.',
   'Data before dashboards.', 'medium', 'P4 Low', 'later', 'Marked "nice to have" in the report.', 'Partnerships'),
  -- Marketing · Acha · TSK-0257 · HQ-RPT-2026-006
  ('mkt-01', 'TSK-0257', 'HQ-RPT-2026-006 § 6', 'submitted',
   $q$Unclear what goes in Company OS and what stays in chat$q$,
   'Same as gro-01.', 'The Company OS or chat rule.', 'Nothing lost in chat.', 'low', 'P1 Critical', 'implement_now', 'Shared with gro-01.', 'Help Center'),
  ('mkt-02', 'TSK-0257', 'HQ-RPT-2026-006 § 9', 'submitted',
   $q$A draft is submitted for review · Notify the reviewer and set a review due date · Review deadline reminders$q$,
   'Copy stayed in review while publish dates passed.', 'The 48-hour review window and reminder (gro-02); content reviews already notify the reviewer.',
   'Fewer items stuck in review.', 'low', 'P1 Critical', 'implement_now', 'Shared with gro-02.', 'Assignments → Reviews'),
  ('mkt-03', 'TSK-0257', 'HQ-RPT-2026-006 § 6, § 13', 'submitted',
   $q$One content record with brief, status, feedback and final file · Use one content record from brief to results, shared by Marketing and Growth.$q$,
   'Content lived in several trackers.', 'The content flow (#86/#87) keeps one record from brief to published, with versions, review rounds and final files.',
   'One source of truth.', 'low', 'P2 High', 'already_exists', null, 'Content'),
  ('mkt-04', 'TSK-0257', 'HQ-RPT-2026-006 § 6, § 13', 'submitted',
   $q$A script approval step for Reels · Approve scripts before video editing and limit revisions to two rounds.$q$,
   'Editing started before the script was agreed.', 'Brief review already gates production (brief_review → brief_approved before Creative starts) and the revision limit defaults to 2 rounds.',
   'Less rework.', 'low', 'P2 High', 'already_exists', 'Put the Reels script in the brief; the brief approval is the script approval.', 'Content → brief review'),
  ('mkt-05', 'TSK-0257', 'HQ-RPT-2026-006 § 9', 'submitted',
   $q$A piece is approved · Mark it ready and notify Growth with the file link$q$,
   'Hand-over chasing.', 'Final approval already marks the item Ready to publish and notifies the Growth owner.',
   'No chasing.', 'low', 'P3 Normal', 'already_exists', null, 'Content'),
  ('mkt-06', 'TSK-0257', 'HQ-RPT-2026-006 § 9', 'submitted',
   $q$7 days after publishing · Remind Growth to enter results$q$,
   'Same as gro-03.', 'Day-7 results reminder.', 'Weekly review has data.', 'low', 'P2 High', 'implement_now', 'Shared with gro-03.', 'Notifications'),
  ('mkt-07', 'TSK-0257', 'HQ-RPT-2026-006 § 8', 'submitted',
   $q$Brand and Claim Library: Voice, key messages, approved claims, templates$q$,
   'Claims are checked case by case.', 'A library page built from DOC-0086 and the fact-check tables.',
   'Fewer wrong claims.', 'medium', 'P3 Normal', 'later', 'Marked "should" in the report; after the 4-week baseline.', 'Handbook'),
  ('mkt-08', 'TSK-0257', 'HQ-RPT-2026-006 § 13', 'submitted',
   $q$Decisions needed: who approves routine content versus public statements; the boundary between Marketing and Growth; approval of a team of 2 Content Creators and 1 Content Writer.$q$,
   'Approval rights and team size are founder decisions.', 'Routine content: Marketing manager approves; public statements, new product claims and spending: founder. Team size: founder decision.',
   'Faster routine approvals.', 'low', 'P1 Critical', 'needs_clarification', 'Approval split is applied in the OS rule as a default; team size is a reserved founder decision.', 'Help Center'),
  -- People · Yasmine · TSK-0260 · HQ-RPT-2026-004 (draft, not submitted)
  ('ppl-01', 'TSK-0260', 'HQ-RPT-2026-004 § 2 (draft)', 'draft',
   $q$CTA given by meeting and also by whatsapp -> log them in OS Company -> started locked in doing the task -> asking for approval through whatsapp -> finalize through meeting$q$,
   'Approval happens in chat and meetings, outside the record.', 'Submit work on the task so the reviewer approves it in the OS (the rule in gro-01).',
   'Approvals are kept.', 'low', 'P2 High', 'implement_now', 'From an unsubmitted draft; the report itself is still outstanding.', 'Task → Submit work')
) as v(k, task, ref, src, orig, problem, solution, benefit, cx, pr, dec, note, loc)
join public.os_tasks t on t.id = v.task
on conflict (item_key) do nothing;

-- ── 2. Partner deliverables ────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.os_partnership_deliverables (
  id               bigint generated always as identity primary key,
  partnership_id   text not null references public.os_partnerships (id) on delete cascade,
  direction        text not null check (direction in ('to_partner', 'from_partner')),
  deliverable      text not null check (length(trim(deliverable)) between 1 and 500),
  owner_person_id  text references public.os_people (id) on delete set null,
  due_date         date,
  status           text not null default 'planned' check (status in ('planned', 'in_progress', 'delivered', 'late', 'cancelled')),
  proof_link       text check (proof_link is null or proof_link ~ '^https://'),
  note             text check (note is null or length(note) <= 2000),
  delivered_on     date,
  created_by       text default public.os_current_person(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (status <> 'delivered' or proof_link is not null)
);
create index if not exists os_partnership_deliverables_idx on public.os_partnership_deliverables (partnership_id);
create index if not exists os_partnership_deliverables_due_idx on public.os_partnership_deliverables (due_date) where status in ('planned', 'in_progress');

alter table public.os_partnership_deliverables enable row level security;
revoke all on public.os_partnership_deliverables from anon, authenticated;
grant select, delete on public.os_partnership_deliverables to authenticated;
grant insert (partnership_id, direction, deliverable, owner_person_id, due_date, status, proof_link, note),
      update (direction, deliverable, owner_person_id, due_date, status, proof_link, note) on public.os_partnership_deliverables to authenticated;
grant all on public.os_partnership_deliverables to service_role;
drop policy if exists os_partnership_deliverables_read on public.os_partnership_deliverables;
create policy os_partnership_deliverables_read on public.os_partnership_deliverables for select to authenticated
  using (public.os_partnership_can_view(partnership_id));
drop policy if exists os_partnership_deliverables_write on public.os_partnership_deliverables;
create policy os_partnership_deliverables_write on public.os_partnership_deliverables for all to authenticated
  using (public.os_partnership_can_edit(partnership_id)) with check (public.os_partnership_can_edit(partnership_id));

create or replace function public.os_partnership_deliverables_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'delivered' and (tg_op = 'INSERT' or old.status <> 'delivered') then
    new.delivered_on := coalesce(new.delivered_on, (now() at time zone 'Asia/Jakarta')::date);
  elsif new.status <> 'delivered' then new.delivered_on := null;
  end if;
  if tg_op = 'UPDATE' then new.partnership_id := old.partnership_id; end if;
  return new;
end $$;
revoke all on function public.os_partnership_deliverables_touch() from public, anon, authenticated;
drop trigger if exists os_partnership_deliverables_touch on public.os_partnership_deliverables;
create trigger os_partnership_deliverables_touch before insert or update on public.os_partnership_deliverables
  for each row execute function public.os_partnership_deliverables_touch();

-- ── 3. Follow-up date 7 days after the partner is approached ───────────────────────────────────────────────────────

create or replace function public.os_partnerships_follow_up_default() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if new.lifecycle_stage in ('approached', 'follow_up')
     and (tg_op = 'INSERT' or new.lifecycle_stage is distinct from old.lifecycle_stage)
     and (new.follow_up_date is null or new.follow_up_date < today) then
    new.follow_up_date := today + 7;
  end if;
  return new;
end $$;
revoke all on function public.os_partnerships_follow_up_default() from public, anon, authenticated;
drop trigger if exists os_partnerships_d_follow_up on public.os_partnerships;
create trigger os_partnerships_d_follow_up before insert or update on public.os_partnerships
  for each row execute function public.os_partnerships_follow_up_default();
