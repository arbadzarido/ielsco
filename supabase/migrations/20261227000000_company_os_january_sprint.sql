-- January 2027 Revenue Sprint assignments (Founder Direction, 16 Dec 2026 – 31 Jan 2027). One assignment per active
-- division manager, with proof of work and department-lead review, the same mechanism as the 7 Dec division assignments.
-- Idempotent by assignment_key (jan-sprint-2027:<CODE>): an existing key is never inserted again or changed.
-- People (production, 12 Dec 2026): PPL-0001 Arba, PPL-0002 Farrel, PPL-0003 Didi (GRO), PPL-0004 Shafira (PAR/Business),
-- PPL-0005 Mojo (CRE), PPL-0006 Yasmine (PPL), PPL-0007 Ren (OPS), PPL-0008 Acha (MKT). A missing owner is skipped.
-- Projects: GIF PRJ-0033, Elco PRJ-0037 (null when an assignment spans both).

do $$
declare r record; tid text;
begin
  if not exists (select 1 from public.os_people where id in ('PPL-0001', 'PPL-0002')) then return; end if;
  for r in select * from (values
    ('jan-sprint-2027:OPS', 'PPL-0007', 'PPL-0002', 'DIV-02', 'operations', 'PRJ-0033',
     'January Sprint: GIF funnel reporting, info sessions and vendor quotes',
     $t$Objective: make GIF sales measurable and the programme deliverable at the price we sell it (Founder Direction, January 2027 Revenue Sprint).
1. GIF funnel report every Mon/Wed/Fri from 16 Dec: drafts, submitted, deposits paid, deposits verified, seats left, cash received (from the GIF admin), entered in the sprint dashboard.
2. Info-session run sheet + registration form by 20 Dec; sessions Sat 10 Jan and Sat 24 Jan 2027, 19:00 WIB.
3. Vendor quote list by 10 Jan: accommodation per city, coach Singapore → Malaysia, flight Malaysia → Bangkok, venues; at least 2 quotes per line (input to the GIF cost budget with Farrel, due 31 Jan).
4. Run the Weekly Operating Review every Friday: numbers, blockers, next 3 actions per division.
KPIs: funnel report on time; 2 info sessions held; ≥ 2 quotes per major cost line by 10 Jan.$t$,
     array['gsheet','gdoc','gdrive','link','pdf']),
    ('jan-sprint-2027:PAR', 'PPL-0004', 'PPL-0002', 'DIV-06', 'operations', null,
     'January Sprint: institutional pipeline to meetings, proposals and the first pilot',
     $t$Objective: turn the researched institutions into meetings, proposals and the first agreements (GIF and Elco AI).
1. By 18 Dec: load the W1 + W2 organisations from the sprint pipeline into Company OS Partnerships (one record each).
2. From 16 Dec: send the founder-approved personalised emails (W1: UGM OIA, UI, IPB, Untirta, Polinema, ITS GLC); one follow-up at D+7, then stop.
3. By 31 Jan: 6 meetings held (4 GIF, 2 Elco), 3 proposals sent (at least 1 sponsor), 1 Elco campus pilot agreed in writing at the founder-approved price.
4. A same-day recap after every meeting, in the partner record.
Never promise prices, sponsorship, hosting or programme inclusions that are not confirmed.
KPIs: meetings held; proposals sent; pilots agreed; response rate per segment.$t$,
     array['gsheet','gdoc','link','pdf']),
    ('jan-sprint-2027:PPL', 'PPL-0006', 'PPL-0002', 'DIV-05', 'operations', null,
     'January Sprint: community referrals, applicant follow-up and consented stories',
     $t$Objective: turn our own community (GIF 2026 delegates, IELSco members) into referrals and buyers; nobody waits for an answer.
1. By 18 Dec: launch the "Bawa Timmu" referral programme with the 12 GIF 2026 delegates (messages ready; reward as the founder decides). Log every referral.
2. By 16 Dec, after approval: post the Elco TOEFL ITP announcement in IELSco member channels.
3. By 24 Jan: 2 online sessions with student organisations (AIESEC / FPCI chapters / English clubs); registrations captured with consent.
4. Daily: answer GIF and Elco questions within 24 hours from the FAQ documents; follow up GIF applicants without a deposit on day 2 and day 5 (only where they agreed to be contacted).
5. By 31 Dec: 3 consented GIF 2026 delegate stories (Media Consent signed).
KPIs: referral-sourced applications; consented stories; response time.$t$,
     array['gsheet','gdoc','link','pdf']),
    ('jan-sprint-2027:GRO', 'PPL-0003', 'PPL-0001', 'DIV-03', 'growth', null,
     'January Sprint: campaign distribution and the Elco creator channel',
     $t$Objective: distribute the sprint campaigns where buyers are, and open the creator channel for Elco AI.
1. By 16 Dec: profile fixes live (TikTok @elco_ai link, @elco.ai, @gif.ielsco, @iels.co Linktree) using the approved texts.
2. From 16 Dec: distribute 3 Elco + 3 GIF approved posts a week (collabs with @iels.co where possible), tracked to link clicks.
3. By 20 Dec: submit GIF to 5 opportunity media (IkutLomba.id, Indonesia Mengglobal, Youth Opportunities, Opportunity Desk, indbeasiswa).
4. By 10 Jan: verify the 6 shortlisted TOEFL creators; 3 creator partnerships agreed on the founder-approved terms with tracked links.
5. Every Friday: a distribution report with clicks to elcoai.com/toefl-itp and gif.ielsco.com, and attributed passes or deposits.
KPIs: link clicks; creator-attributed passes; posts on schedule.$t$,
     array['gsheet','gdoc','link','pdf','image']),
    ('jan-sprint-2027:MKT', 'PPL-0008', 'PPL-0001', 'DIV-10', 'growth', null,
     'January Sprint: one conversion campaign per business, planned in Company OS',
     $t$Objective: one conversion-focused campaign each for GIF ("Kompetisi, bukan trip") and Elco AI ("Skor kurang untuk sidang?").
1. By 18 Dec: both campaign plans in the OS content calendar, 16 Dec – 31 Jan.
2. By 18 Dec: 6 content briefs to Creative through the OS brief workflow (GIF-CR-1..3, ELC-CR-1..3).
3. Every Friday: a performance report with conversion metrics (deposits, passes, clicks), not reach alone, and one change for next week.
4. By 10 Jan: update the FAQ answers with the real objections heard by People and Business.
KPIs: briefs on time; every post has one CTA; week-on-week clicks to the landing pages.$t$,
     array['gsheet','gdoc','link','pdf']),
    ('jan-sprint-2027:CRE', 'PPL-0005', 'PPL-0001', 'DIV-04', 'growth', null,
     'January Sprint: priority creatives and sales materials',
     $t$Objective: the visual assets sales needs.
1. By 21 Dec: 6 priority creatives from Marketing's briefs (3 GIF, 3 Elco), approved, with final files in Drive.
2. By 10 Jan: the GIF institutional presentation (10 slides; outline ready) and a one-page PDF each for GIF and Elco, in the locked IELSco header/footer system.
3. By 24 Jan: the info-session slide template.
No university logos and no unconfirmed GIF inclusions on any asset.
KPIs: on-time delivery; revision rounds ≤ 2.$t$,
     array['gdrive','link','image','pdf','file'])
  ) v(akey, owner, reviewer, division, dept, project, title, descr, types)
  loop
    if exists (select 1 from public.os_tasks where assignment_key = r.akey) then continue; end if;
    if not exists (select 1 from public.os_people where id = r.owner) then continue; end if;
    tid := public.os_next_id('TSK');
    insert into public.os_tasks (id, company_code, division_id, department, project_id, title, description, definition_of_done, owner_person_id, reviewer_person_id,
                                 status, priority, due_date, sensitivity, kind, assignment_key, template_key, submission_required, submission_types,
                                 submission_min_files, drive_link_required, evidence_required, review_required, auto_start_on, submission_note)
    values (tid, 'HQ', r.division, r.dept,
      case when exists (select 1 from public.os_projects where id = r.project) then r.project else null end,
      r.title, r.descr,
      'Every numbered deliverable is done by its date, with its evidence linked; numbers are reported from the source systems (GIF admin, Elco admin, Company OS), not estimated; submitted in Company OS by 31 Jan 2027 23:59 WIB and approved by the department lead.',
      r.owner, r.reviewer, 'Ready', 'P1 Critical', '2027-01-31'::date, 'Internal', 'assignment', r.akey, null, true, r.types,
      0, false, true, true, array['document'],
      'Links to the tracker, report or files for each deliverable (Sheet, Doc, Drive folder or PDF), plus the numbers achieved against the KPIs.');
    insert into public.os_task_assignees (task_id, person_id) values (tid, r.owner) on conflict do nothing;
  end loop;
end $$;
