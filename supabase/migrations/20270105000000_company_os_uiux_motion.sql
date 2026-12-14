-- UI/UX Experience Upgrade (motion system) for IELSco and Elco AI, 14 Dec 2026: the audit, the shared motion contract,
-- what was built, the checks run and what still needs the founder, so the record lives in Company OS rather than in
-- local files. The full write-up is docs/MOTION-SYSTEM.md in both repositories.
-- Idempotent: the assignment is keyed by assignment_key 'uiux-motion-2026:upgrade'; nothing existing is changed.
-- People: PPL-0001 Arba (owner), PPL-0002 Farrel (reviewer).
do $$
declare tid text;
begin
  if not exists (select 1 from public.os_people where id in ('PPL-0001', 'PPL-0002')) then return; end if;
  if exists (select 1 from public.os_tasks where assignment_key = 'uiux-motion-2026:upgrade') then return; end if;

  tid := public.os_next_id('TSK');
  insert into public.os_tasks (id, company_code, division_id, department, project_id, title, description, definition_of_done, owner_person_id, reviewer_person_id,
                               status, priority, due_date, sensitivity, kind, assignment_key, template_key, submission_required, submission_types,
                               submission_min_files, drive_link_required, evidence_required, review_required, auto_start_on, submission_note)
  values (tid, 'HQ', null, null, null,
    'UI/UX Experience Upgrade · shared motion system for IELSco and Elco AI',
    $t$Goal: make both products feel responsive and alive without new libraries or extra weight, while timed exams stay calm.
AUDIT (14 Dec): both products are white and editorial, with sound tokens but mismatched timing (100–700 ms, several easings).
Friction points found:
(1) Buttons give little or no feedback when pressed. IELSco buttons only changed colour, and one scaled on hover.
(2) Dashboard and OS pages appear with no entrance; numbers jump into place.
(3) Tab bars switch without an indicator moving between tabs.
(4) Progress bars animate width, which reflows the layout and stutters.
(5) Elco Coach chat always jumped to the bottom, even when the reader had scrolled up. Sending showed no state, and a failed send was easy to miss.
(6) Form errors were static, with no field-level invalid state.
(7) Quiz questions swapped without direction, and the finish had no moment.
PRIORITIES: press feedback → page/tab transitions → progress and loading → numbers → forms → chat → quizzes → empty states.
SHARED CONTRACT: interactions 160–220 ms, sections 300 ms, exits 160 ms (faster than entrances), ease-out entrances, a low-bounce spring, 40 ms stagger (capped at 8). prefers-reduced-motion is respected everywhere. Timed exams use "exam-calm": no motion except loading spinners.
COMPONENTS (same API in both apps): RollingNumber (no layout shift, server-safe), AnimatedProgress (transform-based), TabIndicator (sliding), CopyButton (Copied state), ActionButton/useActionStatus (loading → success/error), shake() on invalid input, press/lift/enter/swap/pop/celebrate classes, and useEnterOnChange for page entrances that keep state.
APPLIED:
• IELSco: buttons in the dashboard, OS and auth screens; dashboard and OS page entrances; Explore and Events tab indicators; OS stat tiles and the Elco progress card roll their numbers; field invalid state; the sign-in error shakes once; card lift; accordion entrance; empty states. The sidebar (Elco AppShell) is untouched.
• Elco: Learn and exam tab indicators; dashboard numbers and bars; quiz direction, progress and completion moment; Coach chat with smart follow, a "New reply" pill, a sending state and a shake on failure; roleplay follows only when at the bottom; copy-link state in Play; Call and VoiceCall status swaps; placement results. The placement test and TOEFL/IELTS/TOEIC timed sections are calm. Mascot (ElcoActor, poses, reactions, header badge) is unchanged.
CHECKS: Elco unit tests 53/53 pass; Elco production build passes. Elco local-stack e2e passed: learning 68/68, experience 31/31, modes 122/122. Playwright sweep of 7 routes at 1440/768/375/320 px: 0 console errors, no horizontal overflow. Chat follow, pill, reduced-motion and exam-calm were all checked. IELSco: tsc clean, eslint clean on changed files, 391 unit tests pass, production build passes; Company OS e2e 193/200 against a local Postgres (the 7 failures are routing/session checks this change does not touch). Screenshots are in the PRs.
STATUS: two PRs open: github.com/arbadzarido/ielsco/pull/113 and github.com/arbadzarido/elco/pull/46 (branch feat/motion-system). Not merged and not deployed: awaiting founder approval.
REMAINING: signed-in production check after deploy; a touch pass on a real phone; the same motion should be extended to the IELSco public marketing pages and to Elco Practice/Play game screens (they keep their own game motion for now).$t$,
    'Both PRs are reviewed and merged with founder approval, production is checked signed in on both products (press, tabs, numbers, chat, exam calm, reduced motion), and remaining issues are logged here.',
    'PPL-0001', 'PPL-0002', 'In Progress', 'P2 High', '2026-12-31'::date, 'Internal', 'assignment', 'uiux-motion-2026:upgrade', null, false, array['link']::text[],
    0, false, false, false, '{}'::text[], 'Links to the two PRs and the production check.');
  insert into public.os_task_assignees (task_id, person_id) values (tid, 'PPL-0001') on conflict do nothing;
end $$;
