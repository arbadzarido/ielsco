-- SMART tasks for the HQ portfolio, December 2026 – August 2027 (founder brief, 29 Nov 2026). Idempotent by
-- assignment_key ('prj-2026-12:<project>:<n>'); an existing key is never inserted again or changed.
-- GIF Summer 2027 (PRJ-0033) already has 121 tasks across gates G0–G5, so none are added there.
-- Sources: Master Timeline items (TL-), the project dashboards' "To be confirmed" lists and docs/IELSCOURSE-*.
-- Where a date depends on a founder decision, the task says so instead of inventing one.

do $$
declare r record; tid text; pid text;
begin
  if not exists (select 1 from public.os_people where id in ('PPL-0001', 'PPL-0002')) then return; end if;
  for r in select * from (values
    -- key, portfolio, owner, reviewer, division, title, priority, due, description, definition of done, proof note, types, drive link
    ('prj-2026-12:circle:1', 'circle', 'PPL-0007', 'PPL-0002', 'DIV-02', 'Run the Oct–Dec cohort Graduation Day and send e-certificates', 'P1 Critical', '2026-12-12'::date,
     'Grand Finale of the IELS Circle Oct–Dec 2026 cohort on 12 Dec 2026: recap of the 8 weeks, community celebration, e-certificates. Operations runs the session; People handles member communication; Creative supplies the certificate design.',
     'Session held on 12 Dec; attendance recorded; e-certificates sent to every eligible member by 15 Dec; certificate folder and attendance register linked.',
     'Attendance register (Sheet) and the Drive folder with the issued certificates.', array['gsheet', 'gdrive', 'link', 'pdf'], true),
    ('prj-2026-12:circle:2', 'circle', 'PPL-0006', 'PPL-0001', 'DIV-05', 'Propose the next IELS Circle cohort (dates, format, size, registration)', 'P1 Critical', '2026-12-18',
     'Write a one-page proposal for the founders: cohort dates (Jan–Mar 2027 or later), weekly themes, size, host roster, registration form and how members of the current cohort continue. Dates are a founder decision: the proposal offers options, it does not set them.',
     'Proposal shared with options and a recommendation; founders decide; the decision recorded in HQ → Decisions.',
     'The proposal document link.', array['gdoc', 'pdf', 'link'], false),
    ('prj-2026-12:circle:3', 'circle', 'PPL-0007', 'PPL-0002', 'DIV-02', 'Publish the Circle session calendar for January–March 2027 with a host per session', 'P2 High', '2026-12-23',
     'Every Wednesday 19:00 WIB and Saturday 13:00 WIB session from 6 Jan to 31 Mar 2027 with topic, host or moderator and backup host. Exam periods and Ramadan (about 8 Feb – 9 Mar) taken into account.',
     'All sessions listed with a named host; calendar shared with the hosts; gaps flagged.', 'The calendar (Sheet or Company OS calendar link).', array['gsheet', 'link', 'gdrive'], false),
    ('prj-2026-12:circle:4', 'circle', 'PPL-0006', 'PPL-0002', 'DIV-05', 'Set up the Circle story intake and consent form (TL-063)', 'P2 High', '2027-01-22',
     'Form for members to share their story, with written consent for publication and a withdrawal route. Feeds the monthly story cycle from February.',
     'Form live; consent wording reviewed by a founder; responses land in a Restricted sheet; one test entry made and removed.', 'Form link and the response sheet link.', array['link', 'gsheet', 'gdoc'], false),
    ('prj-2026-12:circle:5', 'circle', 'PPL-0006', 'PPL-0002', 'DIV-05', 'Design the Circle member onboarding and activation flow (TL-064)', 'P2 High', '2027-02-05',
     'From sign-up to the first two sessions attended: welcome message, channels to join, first-session reminder, follow-up for members who do not attend. Growth supplies the distribution steps.',
     'Flow documented step by step with owner per step; templates written; used for the first new members.', 'The flow document and message templates.', array['gdoc', 'gsheet', 'link', 'pdf'], false),
    ('prj-2026-12:circle:6', 'circle', 'PPL-0004', 'PPL-0002', 'DIV-06', 'Plan the campus and country expansion pilot (TL-068)', 'P3 Normal', '2027-02-19',
     'Shortlist campuses and communities for the 22 Feb – 16 Apr 2027 pilot, in Partnerships (Community / Academic categories), with the contact route and what each partner would do.',
     'At least the shortlisted partners recorded in Partnerships with category, PIC and follow-up date; pilot plan shared.', 'Plan document plus a link to the filtered Partnerships list.', array['gdoc', 'gsheet', 'link'], false),
    ('prj-2026-12:circle:7', 'circle', 'PPL-0007', 'PPL-0002', 'DIV-02', 'Schedule the GIF applicant education sessions in Circle (TL-070)', 'P3 Normal', '2027-04-23',
     'Sessions between 26 Apr and 21 May 2027 for GIF applicants: dates, hosts, topics (essay, pitch deck, video), registration. Uses the GIF programme facts only.',
     'Session dates and hosts published to applicants; attendance tracked per session.', 'Schedule and announcement link.', array['gsheet', 'gdoc', 'link'], false),

    ('prj-2026-12:elco:1', 'elco', 'PPL-0003', 'PPL-0001', 'DIV-03', 'Propose Elco AI 2027 targets (sign-ups, active users, paying users, MRR)', 'P1 Critical', '2026-12-14',
     'From the founder-reported Nov 2026 baseline (200 pilot users, 50 paying), propose monthly targets for Dec 2026 – Aug 2027 with the assumptions. Targets are set only when a founder approves them.',
     'Proposal with baseline, assumptions and monthly targets; founder decision recorded; approved targets entered in KPIs.', 'The proposal (Sheet or Doc).', array['gsheet', 'gdoc', 'link'], true),
    ('prj-2026-12:elco:2', 'elco', 'PPL-0003', 'PPL-0001', 'DIV-03', 'Shortlist and contact the first KOL and UGC creators for Elco AI', 'P2 High', '2026-12-18',
     'Research creators in the Company OS creator tracker (Growth workspace) for Elco AI: niche, platform, followers, fit. Contact the shortlisted ones with approved wording. Fees and terms are escalated to the founders.',
     'Creators recorded in the tracker with status, PIC and next follow-up; outreach sent to the shortlist; replies logged.', 'Link to the creator tracker view and one outreach message.', array['link', 'gdoc', 'gsheet'], false),
    ('prj-2026-12:elco:3', 'elco', 'PPL-0008', 'PPL-0001', 'DIV-10', 'Plan the January 2027 Elco AI content calendar by pillar', 'P2 High', '2026-12-21',
     'Use the four Elco pillars (product explainers, practice through games, practical English, product updates): one brief per piece to Creative and the dates in the distribution calendar.',
     'January items in the content calendar linked to briefs; Growth has confirmed the distribution plan.', 'Calendar view link.', array['link', 'gsheet'], false),
    ('prj-2026-12:elco:4', 'elco', 'PPL-0005', 'PPL-0001', 'DIV-04', 'Build the Elco AI visual kit for social and app-store assets', 'P2 High', '2027-01-08',
     'Reusable templates for Elco posts, reels covers and app-store screenshots, with the Elco mascot and colours as they are (no new identity), and export settings.',
     'Templates in the Brand Assets folder; one example of each format; export and naming rules written down.', 'Drive folder link and at least one exported example.', array['gdrive', 'image', 'pdf', 'link'], true),
    ('prj-2026-12:elco:5', 'elco', 'PPL-0001', 'PPL-0002', null, 'Define the aggregate Elco metrics feed for the Company OS dashboard', 'P2 High', '2026-12-21',
     'Elco users, subscriptions and usage are in Elco''s own database. Specify a signed, counts-only daily feed (sign-ups, active, paying, by source) for the Elco dashboard. No personal data.',
     'Specification agreed; endpoint built and live; the Elco dashboard shows the daily counts.', 'Specification link and the dashboard link once live.', array['gdoc', 'link'], false),
    ('prj-2026-12:elco:6', 'elco', 'PPL-0001', 'PPL-0002', null, 'Define the Elco GIF-preparation pathway (TL-074)', 'P2 High', '2027-02-26',
     'What an opted-in GIF applicant gets in Elco (practice plan, speaking prompts for the video, writing support for the essay), how they opt in, and what is measured. Owner until the Learning work has a division: Arba.',
     'Pathway documented and approved by both founders; ready to switch on for opted-in applicants on 26 Apr 2027.', 'The pathway document.', array['gdoc', 'pdf', 'link'], false),
    ('prj-2026-12:elco:7', 'elco', 'PPL-0007', 'PPL-0002', 'DIV-02', 'Design the consent and referral handoff between GIF and Elco (TL-075)', 'P3 Normal', '2027-02-26',
     'How an applicant consents to share their GIF status with Elco, what is passed (no more than needed) and how they withdraw.',
     'Flow and consent wording documented; checked against the GIF privacy notice; approved by a founder.', 'The flow document.', array['gdoc', 'pdf', 'link'], false),

    ('prj-2026-12:course:1', 'course', 'PPL-0007', 'PPL-0001', 'DIV-02', 'Prepare the decision on tutor rates and Collective session length', 'P1 Critical', '2026-12-11',
     'Using docs/IELSCOURSE-UNIT-ECONOMICS.md (One loses money above about Rp70,000 per session), set out options for the Collective and Studio tutor rate, the One mentor rate and the Collective session length, with the margin of each.',
     'Options and recommendation shared; founders decide; decision recorded.', 'Decision memo link.', array['gdoc', 'gsheet', 'link'], false),
    ('prj-2026-12:course:2', 'course', 'PPL-0006', 'PPL-0002', 'DIV-05', 'Confirm and onboard the first IELS Course tutors', 'P1 Critical', '2026-12-18',
     'Tutors for the first Collective and Studio cohorts: agreement in place, schedule availability, onboarding to the classroom tools. Depends on the rate decision.',
     'Each tutor confirmed in writing and listed in the tutor registry; onboarding checklist complete.', 'Tutor list (Sheet) and onboarding checklist.', array['gsheet', 'gdoc', 'link'], false),
    ('prj-2026-12:course:3', 'course', 'PPL-0007', 'PPL-0001', 'DIV-02', 'Create the first Collective and Studio cohorts with real schedules', 'P1 Critical', '2026-12-21',
     'In the course admin: product, tutor, capacity (20 Collective, 5 Studio), recurring schedule, start date, meeting link. Waitlisted students offered a place. No cohort without a confirmed tutor.',
     'At least one Collective and one Studio cohort open with a real schedule; waitlist offered.', 'Screenshot or link of the open cohorts.', array['image', 'link', 'pdf'], false),
    ('prj-2026-12:course:4', 'course', 'PPL-0001', 'PPL-0002', null, 'Verify the first real IELS Course payment and receipt', 'P2 High', '2026-12-23',
     'One founder-approved real payment through Midtrans after a cohort exists: webhook received, membership activated, receipt sent. No change to payment settings.',
     'Payment verified end to end; any issue logged as a task.', 'Short note with the order ID (no card or personal data).', array['text', 'link'], false),
    ('prj-2026-12:course:5', 'course', 'PPL-0008', 'PPL-0001', 'DIV-10', 'Brief the IELS Course January campaign (only once a cohort exists)', 'P2 High', '2027-01-04',
     'Content brief to Creative for the January enrolment campaign: Collective, Studio and One, real prices and real schedules only.',
     'Brief sent in Company OS; calendar items linked; nothing published before a cohort is open.', 'Link to the content request.', array['link'], false),
    ('prj-2026-12:course:6', 'course', 'PPL-0003', 'PPL-0001', 'DIV-03', 'Start the weekly IELS Course lead-to-enrolment report (KPI-0033)', 'P3 Normal', '2027-01-08',
     'Weekly: leads by source, waitlist, paid orders and active members per product, from the course dashboard. First report covers the first week after cohorts open.',
     'First weekly report shared; the format reused every week.', 'Report link.', array['gsheet', 'gdoc', 'link'], false),
    ('prj-2026-12:course:7', 'course', 'PPL-0004', 'PPL-0002', 'DIV-06', 'Shortlist school and academic partners for IELS Course', 'P3 Normal', '2027-01-15',
     'Schools, campuses and organisations that could refer students or buy group classes, in Partnerships (Academic / Corporate categories) with project IELS Course.',
     'Shortlist recorded in Partnerships with PIC and follow-up dates; first outreach drafted for approval.', 'Link to the filtered Partnerships list and the outreach draft.', array['link', 'gdoc'], false)
  ) v(akey, pkey, owner, reviewer, division, title, prio, due, descr, dod, proof, types, drivelink)
  loop
    if exists (select 1 from public.os_tasks where assignment_key = r.akey) then continue; end if;
    select id into pid from public.os_projects where portfolio_key = r.pkey;
    if pid is null or not exists (select 1 from public.os_people where id = r.owner) then continue; end if;
    tid := public.os_next_id('TSK');
    insert into public.os_tasks (id, project_id, company_code, division_id, title, description, definition_of_done, owner_person_id, reviewer_person_id,
                                 status, priority, due_date, sensitivity, kind, assignment_key, submission_required, submission_types, drive_link_required,
                                 review_required, submission_note, auto_start_on)
    values (tid, pid, (select company_code from public.os_projects where id = pid), r.division, r.title, r.descr, r.dod, r.owner, r.reviewer,
            'Ready', r.prio, r.due, 'Internal', 'task', r.akey, true, r.types, r.drivelink, true, r.proof, array['document']);
    insert into public.os_task_assignees (task_id, person_id) values (tid, r.owner) on conflict do nothing;
  end loop;
end $$;
