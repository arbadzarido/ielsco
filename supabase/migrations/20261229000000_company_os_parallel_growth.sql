-- Parallel Growth & Revenue Execution (Founder Direction, 13 Dec 2026 → 31 Jan 2027): the four workstreams, their
-- baselines and owners, the institutions contacted on 13 Dec, and next actions on the GIF partner records, so the work
-- lives in Company OS rather than in local files.
-- Idempotent: workstream tasks are keyed by assignment_key 'jan-sprint-2027:WS-<A..D>'; partnership rows are inserted only
-- when no row with the same organisation exists; GIF partner records are only filled where a field is empty; the
-- announcement is inserted once by title. Nothing existing is deleted or overwritten.
-- Baselines are aggregate counts read from production on 13 Dec 2026 (no personal data is stored here).
-- People: PPL-0001 Arba, PPL-0002 Farrel, PPL-0003 Didi (GRO), PPL-0004 Shafira (PAR), PPL-0006 Yasmine (PPL),
-- PPL-0007 Ren (OPS), PPL-0008 Acha (MKT). Projects: GIF PRJ-0033, Elco PRJ-0037.
do $$
declare r record; tid text; oid text;
begin
  if not exists (select 1 from public.os_people where id in ('PPL-0001', 'PPL-0002')) then return; end if;

  -- 1. Four workstreams (one record each; existing division assignments TSK-0295..0300 stay as they are)
  for r in select * from (values
    ('jan-sprint-2027:WS-A', 'PPL-0006', 'PPL-0001', 'DIV-05', 'operations', 'PRJ-0033',
     'Workstream A · GIF Participant Sales → deposits collected',
     $t$Main KPI: verified GIF deposits (cash collected). Owner: Yasmine (applicant follow-up, referrals). Supporting: Ren (funnel report, info sessions), Acha (campaign), Arba (institutional emails).
BASELINE 13 Dec (GIF admin, production): 3 deposits paid and verified (USD 436, all on 23 Nov, before the sprint) → 3 confirmed Self-Funded participants; Super Early Bird 17 of 20 places left. Open pipeline: 12 Self-Funded applications in draft + 1 awaiting payment (13 account holders), 1 Fully Funded draft, 4 failed + 2 expired IDR deposit attempts. Sprint cash so far: 0.
TARGET by 31 Jan: +8 verified deposits. Weekly: W1 14–20 Dec 1 · W2 21–27 Dec 1 · W3 28 Dec–3 Jan 1 · W4 4–10 Jan 1 · W5 11–17 Jan 2 (after the 10 Jan info session) · W6 18–24 Jan 1 · W7 25–31 Jan 1.
CHANNELS IN PRIORITY ORDER: (1) the 13 unfinished applications: personal follow-up about their own application (service message; the platform already sends deposit reminders), ask what is blocking, offer the installment plan (deposit from IDR 2.5M). (2) Referrals from the 3 confirmed participants and GIF 2026 delegates. (3) Institutions emailed 13 Dec: UGM OIA, UI IO (listing / info session), BINUS School, HighScope, Mentari, SIS Palembang (school groups; under-18 policy live). Follow-up 20 Dec, stop 27 Dec. (4) Info sessions 10 + 24 Jan. (5) GIF Winter 2026 applicants in the NUS lead sheet (165 registrants), only after the founder confirms this use is within the sheet's stated purpose.
RULES: no discounts (GIF cost budget not ready, A-10); only published inclusions; minors only under the live policy.
NEXT ACTIONS: Yasmine: contact the 13 unfinished applicants by 17 Dec and log outcomes here. Arba: answer institution replies within 24 h. Ren: Mon/Wed/Fri funnel numbers.$t$),
    ('jan-sprint-2027:WS-B', 'PPL-0004', 'PPL-0001', 'DIV-06', 'operations', 'PRJ-0033',
     'Workstream B · GIF Partner Recruitment → partners confirmed in writing',
     $t$Main KPI: partners formally confirmed in writing (evidence stage 5). Owner: Shafira. Letters to universities are signed by Arba (GIF-DEC-018). Supporting: Ren (vendor quotes), Farrel (approval).
BASELINE 13 Dec: 0 confirmed; 16 GIF partner records in Partnerships, all at Research. Contacts known: Universiti Malaya international@um.edu.my, UTM international@utm.my, Chulalongkorn int.off@chula.ac.th, PPI Thailand (secretary address on file); NUS: office route only.
WHAT GIF NEEDS (from the GIF programme workspace, not new requirements):
• ESSENTIAL: one hosted campus session per country through the international/outreach office (NUS; Chulalongkorn; Malaysia after GIF-DEC-002 decides UM Kuala Lumpur or UTM); a local coordinator/DMC quote per country and a Singapore→Malaysia coach (GIF-RES-022/005, quotes only, no booking); embassy emergency contact sheet (no request).
• DESIRABLE: PPI Singapura / Malaysia / Thailand for participant assistance and orientation; host-university student clubs for cultural activities and event support; sponsors and grants (GIF-T-097, optional revenue, only written commitments count); mentors (GIF-DEC-021, open).
• OPTIONAL: regional youth networks (AIESEC or similar).
• Participant-acquisition partners (universities, schools, student organisations, opportunity media) are tracked here too but count toward Workstream A.
TARGET by 31 Jan: letters sent to NUS + Chulalongkorn (+ Malaysia once decided) in the first week of January; 4 partner meetings; 1 PPI agreeing in principle; ≥ 2 quotes per country for local coordination and the coach; 1 sponsor proposal sent. Written host confirmations are expected after January; nothing is announced before written evidence.
DECISIONS NEEDED: GIF-DEC-018 (approve option A: a modest one-ask letter per university, signed by Arba) and GIF-DEC-002 (Malaysian city), both due 18 Dec.
NEXT ACTIONS: Shafira: find the NUS official route and PPI Singapura/Malaysia contacts through official channels by 20 Dec; draft the university letter for Arba by 23 Dec; keep every record's next action and follow-up date current.$t$),
    ('jan-sprint-2027:WS-C', 'PPL-0003', 'PPL-0001', 'DIV-03', 'growth', null,
     'Workstream C · IELSco & Elco B2C User Growth → activated users',
     $t$Main KPI: activated users (Elco: placement done or first lesson/game in the period; IELSco: onboarding completed). Revenue is reported in Workstream D, not here. Owner: Didi. Supporting: Acha (campaigns), Mojo (creatives), Yasmine (community).
BASELINE 13 Dec (production, aggregate): ELCO 86 accounts; 45 new in 30 days; 63 completed onboarding; 38 completed placement; 58 active in 30 days, 13 in 7 days; 5 exam profiles (TOEFL 3, IELTS 1, TOEIC 1); 8 linked to IELSco; 2 opted in to notifications. IELSCO 565 auth accounts (622 user rows); 226 new in 30 days; 253 signed in within 30 days; 171 completed the member profile, 45 flagged onboarded; no marketing-consent field exists.
DATA RULES: (1) Service messages about a user's own account (unfinished onboarding, abandoned checkout, unfinished application) are allowed with an opt-out line. (2) Promotional offers by email only to users with a marketing basis: today only 2 Elco users. (3) The NUS lead sheet (12,898 contactable rows) is limited by its own rule to the GIF/NUS information session: do not use it for Elco/IELSco promotion; the 7,017 rows from the third-party "Magna" files have no known consent and must not be emailed.
PLAN: Phase 1 (from 16 Dec): in-product activation, which needs no email consent: Elco onboarding → placement → first lesson nudges; an Elco TOEFL ITP card inside the IELSco dashboard; a "finish placement" email to the 25 Elco accounts that have not placed (service). Phase 2 (after founder decision A-14): add a marketing-consent checkbox at sign-up and in settings on both products; one consent-request email to existing users; promotions go only to those who say yes. Phase 3: offers per segment, tested on 50 users before wider sends; measure delivered, bounces, clicks, activation, paid, unsubscribes.
TARGET by 31 Jan: Elco 30-day active 58 → 150; placements 38 → 100; IELSco→Elco links 8 → 40.
NEXT ACTIONS: Didi: by 20 Dec, list the in-app activation changes with Product; Acha: consent copy for A-14 by 20 Dec.$t$),
    ('jan-sprint-2027:WS-D', 'PPL-0001', 'PPL-0002', 'DIV-06', 'operations', 'PRJ-0037',
     'Workstream D · Elco AI Direct Sales → paying customers and cash',
     $t$Main KPI: paying customers and cash collected (production Midtrans). Owner: Arba (institutional emails, pilot terms). Supporting: Shafira (campus pilots in Partnerships), Didi (creators), Acha (TOEFL campaign).
BASELINE 13 Dec: 0 paid production orders, Rp0 collected; production checkout attempts: 2 learning-plan pending, 1 Starter pending, 1 Pro expired, 1 Starter and 1 top-up cancelled (abandoned-checkout follow-up is a service message). Campus pilots emailed 13 Dec: Untirta (TOEFL Camp), ITS (Self Access Room); follow-up 20 Dec. Pilot provisioning works: POST /admin/pilot-grants grants TOEFL/IELTS/TOEIC passes or Pro (live 13 Dec).
UNIT ECONOMICS (measured AI cost: USD 2.50 across 701 AI calls since launch; ≈ USD 0.04 per active user per month; fixed infrastructure not counted per user):
• TOEFL ITP pass Rp119,000: worst-case variable cost ≈ Rp16,500 (all 6 months of feedback used + ~Rp4,000 payment fee) → ≥ 86% contribution. Institutional pilot at Rp79,000 → ≈ 79%.
• Starter Rp69,000/month: worst case (every allowance used, incl. 30 Call minutes) ≈ Rp25,000 variable → 64%; expected ≈ Rp4,700 → 93%.
• Minimum rule: ≥ 30% contribution at worst-case usage, ≥ 60% at expected usage. Maximum sustainable first-month discount on Starter ≈ 45% (≥ Rp38,000); on the TOEFL pass the floor is far lower, so the limit is price positioning, not cost.
• Scenarios for a first-month Starter offer: Conservative −25% (Rp51,750; worst-case 51%); Base −40% (Rp41,400; worst-case 39%) RECOMMENDED; Aggressive Rp19,000 (worst-case loss unless Call minutes are capped at 10 in that month).
• Blocker: there is no promo-code system; any discount today means changing a public price. Needs founder decision A-15 (build capped, expiring intro codes, or no consumer discount in January).
TARGET by 31 Jan (existing sprint plan): 40 TOEFL passes + 15 subscription months + 10 Journeys + 1 paid campus pilot ≈ Rp9M cash. Free users never count here.
NEXT ACTIONS: Arba: reply to Untirta/ITS within 24 h, send the pilot proposal on a yes; Didi: creator deals on approved terms; Acha: TOEFL campaign to the landing page elcoai.com/toefl-itp.$t$)
  ) v(akey, owner, reviewer, division, dept, project, title, descr)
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
      'The main KPI is reported every Friday from the source system (GIF admin, Elco admin, Midtrans, Company OS) against the weekly target, with blockers and the next 3 actions; every lead or partner has a next action and date in Company OS.',
      r.owner, r.reviewer, 'In Progress', 'P1 Critical', '2027-01-31'::date, 'Internal', 'assignment', r.akey, null, false, array['link']::text[],
      0, false, false, false, '{}'::text[], 'Weekly KPI update and links to the records.');
    insert into public.os_task_assignees (task_id, person_id) values (tid, r.owner) on conflict do nothing;
  end loop;

  -- 2. Institutions contacted on 13 Dec 2026 (emails from arbadza@ielsco.com, signed Arba; follow-up 20 Dec, stop 27 Dec)
  for r in select * from (values
    ('Universitas Gadjah Mada: Office of International Affairs (student mobility)', 'academic', 'GIF', 'pc.mobility@ugm.ac.id', 'https://ugm.ac.id', 'Listing GIF Summer 2027 for UGM students or a January info session', 'Indonesia'),
    ('Universitas Indonesia: International Office', 'academic', 'GIF', 'io-ui@ui.ac.id', 'https://www.ui.ac.id', 'Listing GIF Summer 2027 for UI students or a January info session', 'Indonesia'),
    ('BINUS School Simprug', 'academic', 'GIF', 'admission@binus.edu', 'https://www.binus.edu/binus-international-school-simprug/', 'School group for GIF Summer 2027 (SDG Convention students); online info session for students and parents', 'Indonesia'),
    ('HighScope Indonesia', 'academic', 'GIF', 'info@highscope.or.id', 'https://highscope.or.id/en/contact', 'School group for GIF Summer 2027 (HSMUN students); online info session', 'Indonesia'),
    ('Mentari Intercultural School Jakarta (Junior & High School)', 'academic', 'GIF', 'jh.jakarta@mis.sch.id', 'https://www.mentarischool.com/contact', 'School group for GIF Summer 2027 (MISJMUN students); online info session', 'Indonesia'),
    ('SIS Palembang', 'academic', 'GIF', 'sispalembang@sisschools.org', 'https://sisschools.org/sis-palembang/', 'School group for GIF Summer 2027 (MUN delegation school); online info session', 'Indonesia'),
    ('Universitas Sultan Ageng Tirtayasa: Language Centre (TOEFL Camp)', 'academic', 'ELC', 'lcio@untirta.ac.id', 'https://untirta.ac.id', 'Elco TOEFL ITP pilot for TOEFL Camp participants (20–50 students, 8 weeks)', 'Indonesia'),
    ('Institut Teknologi Sepuluh Nopember: UPT Bahasa (Self Access Room)', 'academic', 'ELC', 'bahasa@its.ac.id', 'https://www.its.ac.id', 'Elco academic-English pilot for Self Access Room users (30 accounts)', 'Indonesia')
  ) v(org, cat, stream, email, web, concept, country)
  loop
    if exists (select 1 from public.os_partnerships where lower(organisation) = lower(r.org)) then continue; end if;
    insert into public.os_partnerships (company_code, division_id, opportunity_type, organisation, source, stage, evidence_status, owner_person_id,
                                        related_project_id, next_action, follow_up_date, notes, sensitivity, partner_category, streams, lifecycle_stage,
                                        country, website, contact_department, contact_email, contact_email_status, channel, collaboration_concept,
                                        rationale, we_offer, readiness, created_by)
    values (case when r.stream = 'ELC' then 'ELC' else 'IEL' end, 'DIV-06',
            case when r.stream = 'ELC' then 'Elco: campus pilot' else 'GIF 2027: participant distribution' end,
            r.org, 'January 2027 Revenue Sprint (W1, 13 Dec)', '2 Contacted', '2 Contacted',
            (select id from public.os_people where id = 'PPL-0004'),
            case when r.stream = 'ELC' then (select id from public.os_projects where id = 'PRJ-0037') else (select id from public.os_projects where id = 'PRJ-0033') end,
            'One follow-up on 20 Dec if no reply; stop on 27 Dec. On a reply: book the call within 24 h.', '2026-12-20',
            'Email sent 13 Dec 2026 from arbadza@ielsco.com, signed Arba (founder). Contact copied from the institution''s own website. No price, discount or commitment in the email.',
            'Confidential', r.cat, array[r.stream]::text[], 'qualification', r.country, r.web, null, r.email, 'published_official', 'email', r.concept,
            case when r.stream = 'ELC' then 'Runs TOEFL/academic-English preparation for students who need a score to graduate; a pilot gives Elco a first paying institution and usage evidence.'
                 else 'Reaches students who fit GIF (international, SDG or MUN activity); a listing, info session or school group brings qualified applicants.' end,
            case when r.stream = 'ELC' then 'Individual Elco accounts with the TOEFL ITP pass for a cohort, onboarding session, WhatsApp support and an aggregate usage summary; no score promise.'
                 else 'A free online info session for students (and parents for schools), one coordinator, group invoicing; no discount or seat guarantee.' end,
            '{"contact_verified": true, "message_approved": true, "deck_ready": false}'::jsonb,
            'Claude (for Arba)')
    returning id into oid;
    -- The email went out before a deck existed, so the record stays at Qualification (the readiness gate needs a deck);
    -- the contact itself is logged as an event. Move to Approached once the institutional deck (CRE, due 10 Jan) is attached.
    insert into public.os_partnership_events (partnership_id, kind, occurred_on, summary, next_step, actor_person_id)
    values (oid, 'contact', '2026-12-13', 'Email sent from arbadza@ielsco.com, signed Arba, to ' || r.email || ' (address from the institution''s own website): ' || r.concept || '. Message text approved by the founder (A-03 / schools, 13 Dec).',
            'Follow up on 20 Dec if no reply; stop on 27 Dec.', (select id from public.os_people where id = 'PPL-0001'));
  end loop;

  -- 3. GIF partner records: fill next action and follow-up only where empty (from the GIF programme workspace)
  update public.os_partnerships p set
    next_action = coalesce(nullif(p.next_action, ''), v.na),
    follow_up_date = coalesce(p.follow_up_date, v.fu::date),
    we_need = coalesce(p.we_need, v.need),
    updated_at = now()
  from (values
    ('National University of Singapore (international/outreach office)', 'Find the official outreach route (no public email); letter signed by Arba in the first week of January after GIF-DEC-018', '2026-12-20', 'One hosted campus session for GIF delegates in Singapore (ESSENTIAL)'),
    ('Universiti Malaya (international office)', 'Wait for GIF-DEC-002 (Malaysian city); then the one-ask letter', '2026-12-18', 'One hosted campus session in Malaysia if Kuala Lumpur is chosen (ESSENTIAL for the Malaysia leg)'),
    ('Universiti Teknologi Malaysia (KL or Johor Bahru campus)', 'Wait for GIF-DEC-002 (Malaysian city); then the one-ask letter', '2026-12-18', 'One hosted campus session in Malaysia if UTM is chosen (ESSENTIAL for the Malaysia leg)'),
    ('Chulalongkorn University (international affairs)', 'Letter signed by Arba in the first week of January after GIF-DEC-018 (int.off@chula.ac.th)', '2027-01-06', 'One hosted campus session in Bangkok (ESSENTIAL)'),
    ('Indonesian student association in Thailand (PPI Thailand)', 'Verify the official channel, then ask for an intro call about local buddies and orientation', '2026-12-23', 'Participant assistance and orientation in Bangkok (DESIRABLE)'),
    ('Indonesian student association in Singapore (PPI Singapura)', 'Find the current official contact', '2026-12-20', 'Participant assistance and orientation in Singapore (DESIRABLE)'),
    ('Indonesian student association in Malaysia (PPI Malaysia / campus branch)', 'Find the contact after GIF-DEC-002 decides the city', '2026-12-23', 'Participant assistance in Malaysia (DESIRABLE)'),
    ('Paid local coordinator or DMC, Singapore', 'Request 2 quotes (scope from GIF-RES-022), no booking', '2027-01-10', 'Local coordination and emergency support (ESSENTIAL; quote only)'),
    ('Paid local coordinator or DMC, Malaysia', 'Request 2 quotes after GIF-DEC-002, no booking', '2027-01-10', 'Local coordination (ESSENTIAL; quote only)'),
    ('Paid local coordinator or DMC, Thailand', 'Request 2 quotes, no booking', '2027-01-10', 'Local coordination and translation (ESSENTIAL; quote only)'),
    ('Cross-border coach operator (Singapore → Malaysia)', 'Request 2 quotes after GIF-DEC-002, no booking', '2027-01-10', 'Coach Singapore → Malaysia (ESSENTIAL; quote only)'),
    ('Indonesian embassies and consulates (SG, MY, TH) for emergencies', 'Build the emergency contact sheet from official sites; no request', '2027-01-15', 'Emergency contacts only (ESSENTIAL; no partnership request)')
  ) v(org, na, fu, need)
  where p.organisation = v.org and p.related_project_id = 'PRJ-0033';

  -- 4. Pinned announcement
  if not exists (select 1 from public.os_announcements where title = 'Four parallel workstreams to 31 Jan: who owns what') then
    insert into public.os_announcements (id, company_code, division_id, title, body, pinned, sensitivity, created_by)
    values (public.os_next_id('ANN'), 'HQ', null, 'Four parallel workstreams to 31 Jan: who owns what',
$b$The January sprint now runs as four parallel workstreams. Each has one record in Assignments (January Sprint view) with its baseline, weekly targets and next actions:
A · GIF Participant Sales: deposits collected. Owner Yasmine, with Ren, Acha and Arba.
B · GIF Partner Recruitment: partners confirmed in writing. Owner Shafira (letters signed by Arba).
C · IELSco & Elco B2C Growth: activated users. Owner Didi, with Acha, Mojo and Yasmine.
D · Elco AI Direct Sales: paying customers and cash. Owner Arba, with Shafira and Didi.
Your existing January assignment does not change; it now feeds one of these. Every lead and partner needs a next action and date in Company OS (Partnerships). Report the main KPI every Friday from the source system, not estimates.
Baseline 13 Dec: GIF 3 deposits (paid 23 Nov), 13 unfinished applications; Elco 0 paid orders, 58 users active in 30 days; 8 institutions emailed today (follow-up 20 Dec).
— Arba$b$, true, 'Internal', 'Claude (for Arba)');
  end if;
end $$;
