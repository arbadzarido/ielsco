# Company OS work model

How work, workload and reporting fit together in the Company OS (os.ielsco.com). Built in December 2026 from the
managers' "Division Workflow & Company OS Improvement Reports" (TSK-0256…0261). The goal: managers see their team's work
without chasing it, people report without retyping, and nobody is rewarded for inflating task counts.

## One hierarchy

```
Company objectives (os_objectives, division_id null)
  └ Division objectives (os_objectives, division_id set)
      └ Projects (os_projects) ─ workstreams (os_streams, os_programme_workstreams)
          └ Tasks (os_tasks, kind = task | assignment | report)
              └ Submissions and reviews (os_task_submissions)  →  Period reports (os_period_reports)
Recurring responsibilities (os_responsibilities) generate one recurring task per period.
```

Every new task records **purpose**, **expected outcome**, a **link** (objective, project, recurring responsibility,
parent task or request), an **owner** and a **deadline**. The form refuses to save until they are there (existing tasks
are not forced). Before saving, open tasks with a similar title are shown (`findDuplicates`, Jaccard ≥ 0.45); the person
ticks "This is different work" to continue.

## Category, priority and origin are separate

| Field | Values | Answers |
|---|---|---|
| `work_category` | recurring · project · strategic · urgent · development | What kind of work is it? |
| `priority` | P1 Critical · P2 High · P3 Normal · P4 Low (unchanged) | How soon? |
| `origin` | founder · manager · self · recurring · project · system | Where did it come from? |
| `effort` | XS · S · M · L · XL | How big? |

Origin is set by the database (`os_tasks_y_work_model` trigger): nobody can claim an origin they don't have. A task an
Associate creates for themself is a **proposal** (`proposal_state = proposed`) until the division manager approves or
declines it with a reason (`os_task_proposal_decide`). Proposals don't count in workload.

## Workload formula

```
points(task)   = category weight × effort size
weights        = recurring 1.0 · project 1.5 · strategic 2.0 · urgent 1.5 · development 0.75   (os_work_settings)
effort sizes   = XS 0.5 · S 1 · M 2 · L 3 · XL 5
planned        = Σ points of approved, non-cancelled tasks anchored in the month (deadline, else finish, else creation)
completed      = Σ points × outcome credit of finished tasks
outcome credit = 1 on time · 1 late with a recorded blocker · 0.85 late without one
XS cap         = completed XS points ≤ 20 % of the monthly target
target         = os_work_capacity.target_points for the person and month, else 24
band           = planned / target: < 60 % under · ≤ 85 % within · ≤ 100 % near · > 100 % over
```

Delivery % = completed ÷ planned points due so far. Quality % comes from reviewer ratings (`os_task_rate`, 1–5; never the
owner). Workload, delivery and performance are separate numbers, and no view ranks people against each other.

## Assignments & Reports hub (`/os/assignments`)

Tabs: **Overview · My Work · Assignments · Reports · Reviews**, one period selector (month / ISO week / day, previous /
next, month list, week chips, "this month" jump, current marker) and filters (division, status, person, search, whole
history). Everything is in the URL (`?tab&p&div&st&who&q&all`); old `?view=` links redirect to the matching tab and period.
On phones the tabs wrap and tables become cards: nothing scrolls sideways.

- **Overview**: status counts, the "Company OS or chat?" rule, Needs attention (overdue, reviews past 48 h, blocked,
  proposals), team workload for managers, and **Plan my division's work**.
- **My Work**: the period's tasks, overdue work from earlier, one-click Start, Propose a task.
- **Reports**: formal report tasks, my weekly/monthly report (auto-filled from recorded tasks; the person adds context and
  submits), team reports to acknowledge, link to the decision matrix.
- **Reviews**: submissions waiting for me with hours waited (red past 48 h), task proposals to approve or decline,
  approvals in the period.

### Planning suggestions

`planSuggestions()` proposes, for one division and period: a next step for each active objective without open work,
preparation for milestones due within 30 days, a next deliverable for active projects without open tasks, unblocking
blocked tasks, the period's task for each approved recurring responsibility, and re-planning overdue tasks. Nothing is
created automatically: the manager accepts or edits (opens the task form pre-filled), assigns, defers two weeks, or
rejects. Decisions are stored in `os_plan_decisions`.

## Reminders (Notifications → Needs attention)

Computed when the panel opens: reviews waiting more than 48 h on me; my partner follow-ups due; for the
Business manager, team follow-ups more than 3 days late; posts live 7+ days with no results recorded. Managers also get scheduled open-task reminders (see Monthly manager report below).

## Partnerships and content

- `os_partnership_deliverables`: what each side promised, owner, due date, status, proof link (required to mark delivered).
- Moving a partner to Approached or Follow-up without a future follow-up date sets one 7 days out.
- `os_content_results`: reach, engagements, clicks, leads, insights link and note, recorded on the content item about 7
  days after publication. Append-only.

## Feedback decision matrix (`/os/improvements`)

`os_improvement_items` holds every suggestion from the manager reports with the original words (immutable), the problem,
solution, benefit, complexity, priority and a decision (Implement now · Later · Already exists · Not recommended · Needs
clarification). Founders edit decisions and status; managers and authors read; others see nothing.

## Permissions

All checks are in the database (RLS, column grants, security-definer RPCs); the UI only hides what the database would
refuse. New tables revoke everything from `anon` and `authenticated` first and grant only the columns a role may write.

| Table / RPC | Read | Write |
|---|---|---|
| `os_improvement_items` | founders, authors, division managers | founders (original words never) |
| `os_work_settings` | staff | founders |
| `os_work_capacity` | self, manager, founders, People lead | founders, the person's manager |
| `os_responsibilities` | division | manager proposes/approves; `os_responsibility_generate` |
| `os_period_reports` | self, manager, founders, People lead | self writes and submits; manager comments and acknowledges |
| `os_plan_decisions` | division manager, founders | division manager, founders |
| `os_partnership_deliverables` | who can see the partnership | who can edit it |
| `os_content_results` | who can see the content item | staff who can see it, as themselves; no edits |
| `os_task_proposal_decide` | — | division manager / lead, founders |
| `os_task_rate` | — | reviewer, manager, founders; never the owner |

## Migrations

- `20270101000000_company_os_feedback_matrix.sql`: decision matrix (+ 38 rows), partner deliverables, follow-up default.
- `20270102000000_company_os_work_model.sql`: task work-model columns and trigger, proposals and ratings, settings,
  capacity, responsibilities, period reports, plan decisions, assignment board columns.
- `20270103000000_company_os_content_results.sql`: content results; marks the delivered matrix items done.

All are idempotent and tested twice in a row on PGlite (`tests/db/company-os-work-model.pglite.mjs`).

## Performance (`/os/performance`)

Three numbers, never merged: **workload** (points planned against capacity), **delivery** (share of what was due that got
done) and the **scorecard** (a judgement, decided by a person).

| Dimension | Associate | Manager | Drafted from |
|---|---|---|---|
| Delivery | 30 | 25 | due points finished (blockers credited); managers: half own, half team delivery |
| Quality | 20 | 15 | approvals (revisions that end in approval are not penalised), reviewer ratings |
| Impact | 20 | 20 | **manager judgement only**; without it the draft is partial and capped at 94 |
| Ownership | 15 | 15 | self-initiated work finished, blockers recorded, work started before the deadline |
| Collaboration | 10 | 20 | review decisions within 48 h, work finished for other divisions, delegation (managers) |
| Learning | 5 | 5 | development tasks finished |

Bands: < 50 Needs Attention · 50–69 Developing · 70–84 On Track · 85–94 Strong · 95–100 Excellent.

Every dimension shows its evidence and a confidence (high / medium / low); without evidence it shows "Insufficient
evidence" and no score. The SWOT and action plan (Keep doing · Improve · 2–4 goals · Support · review date at the end of
next month) are drafted from the same evidence.

Flow (`os_scorecards`, guard trigger `os_scorecards_guard`): the manager (a founder for managers and founders) saves a
draft and finalises it; the person is notified, adds a reflection, context or a challenge (the reviewer is notified) and
acknowledges. Finalised scorecards are locked; only a founder can reopen one. Read access: the person, their manager,
founders and the People lead.

**Reward readiness** (founders only, Performance → Reward readiness) is a simulation: at least 3 finalised months, average
≥ 70, last month ≥ 70, no open concern. It holds no amounts and no payout formula.

## Tours

The Associate tour (13 steps) and Manager tour (15) now explain Objective → Project → Task / Assignment / Report → Review
→ Performance and point at Assignments and My performance. Tours only point and explain: nothing clicked in a tour
changes real data. Progress is saved (`os_tour_progress`), steps for pages a person can't open are skipped, and both can
be restarted from the Help Center (articles "How work fits together" and "Take the guided tour again").

Performance migration: `20270104000000_company_os_scorecards.sql` (scorecards, guard and notification triggers, `scorecard` notification kind).

## Monthly manager report (`/os/performance?tab=managers`, founders only)

One record per manager per month in `os_manager_reports`, so every manager's performance is written down each month and
stays the same after tasks change. Compiled in the database by `os_manager_reports_compile(month)` from what is recorded in
the OS (Jakarta months and days):

| Figure | From |
|---|---|
| Done, done on time | own tasks finished in the month; no deadline counts as on time |
| Due this month, due and done | own approved, non-cancelled tasks with a deadline in the month |
| Open at month end, overdue, blocked, open without a deadline | own open tasks; overdue leaves out work waiting for review |
| Submitted, approved, sent back | own submissions in the month |
| Reviews decided | submissions they decided for others in the month |
| Documents, recruitment evaluations, login days | documents they own created in the month, evaluations they wrote, distinct days with a successful sign-in |
| Team done, team overdue | tasks of others in the divisions they manage |
| Scorecard | status and overall of their `os_scorecards` row for the month |

`open_tasks` keeps a snapshot of the tasks due by the end of the month that were still open (id, title, status, due,
blocker). Founders add a **rating** (1 Well below expectations … 5 Outstanding) and a written **assessment**; who wrote it
and when are set by the database. Compiling never touches the assessment. **Close month** freezes the figures; a founder
can reopen it. Copy table / CSV exports the month with the assessment.

When it is compiled: the nightly cron (`/api/cron/os-search`, 02:00 WIB) compiles the current month, and also the month
before on the 1st to 3rd so work closed on the last evening counts. Founders can recompile at any time.

Reminders (`os_manager_reminders_sweep`, same cron, in-app notifications, each sent once):
- every Monday, each manager with open work: how many tasks are overdue and how many are due within 7 days;
- in the last 3 days of the month: how many tasks due by the month's end are still open, before the report is compiled;
- from the 1st: founders hear that last month's report is compiled and waits for their assessment.

Permissions: read, rate, assess, close and compile are founders only (two-step verified). Managers see neither the report
nor the assessment; they keep their own scorecard. Work done on WhatsApp, in calls or in Drive without a record is not
counted, which is what the assessment is for. No money or ranking is stored.

Migration: `20270130000000_company_os_manager_monthly_reports.sql`. Tests: `tests/company-os-manager-reports.test.mjs`
and `tests/db/company-os-manager-reports.pg.mjs` (PostgreSQL 16 with stand-ins).
