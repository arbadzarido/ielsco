-- HQ assignments, founder brief of 29 Nov 2026. Idempotent by assignment_key: a key that exists is never inserted
-- again, and an existing row is never changed by this file.
--   mgr-report-2026-11:<CODE>   one Division Workflow & Company OS Improvement Report per Manager, due 30 Nov 2026
--   div-assignment-2026-12:<CODE> one SMART assignment per division, 30 Nov – 7 Dec 2026
-- Reviewers: the department lead (Operations: Farrel PPL-0002; Growth: Arba PPL-0001). Managers write their own
-- reports; nothing here writes report content for them.

do $$
declare r record; tid text;
begin
  if not exists (select 1 from public.os_people where id in ('PPL-0001', 'PPL-0002')) then return; end if;
  for r in select * from (values
    -- key, owner, reviewer, division, department, title, priority, due, types, min files, drive link, evidence, auto start, template, project
    ('mgr-report-2026-11:GRO', 'PPL-0003', 'PPL-0001', 'DIV-03', 'growth', 'Division Workflow & Company OS Improvement Report: Growth', 'P1 Critical', '2026-11-30'::date, array['gdoc','pdf','word','link'], 0, false, false, array['report_doc'], 'division-workflow-report', null::text),
    ('mgr-report-2026-11:MKT', 'PPL-0008', 'PPL-0001', 'DIV-10', 'growth', 'Division Workflow & Company OS Improvement Report: Marketing', 'P1 Critical', '2026-11-30', array['gdoc','pdf','word','link'], 0, false, false, array['report_doc'], 'division-workflow-report', null),
    ('mgr-report-2026-11:CRE', 'PPL-0005', 'PPL-0001', 'DIV-04', 'growth', 'Division Workflow & Company OS Improvement Report: Creative', 'P1 Critical', '2026-11-30', array['gdoc','pdf','word','link'], 0, false, false, array['report_doc'], 'division-workflow-report', null),
    ('mgr-report-2026-11:OPS', 'PPL-0007', 'PPL-0002', 'DIV-02', 'operations', 'Division Workflow & Company OS Improvement Report: Operations', 'P1 Critical', '2026-11-30', array['gdoc','pdf','word','link'], 0, false, false, array['report_doc'], 'division-workflow-report', null),
    ('mgr-report-2026-11:PPL', 'PPL-0006', 'PPL-0002', 'DIV-05', 'operations', 'Division Workflow & Company OS Improvement Report: People', 'P1 Critical', '2026-11-30', array['gdoc','pdf','word','link'], 0, false, false, array['report_doc'], 'division-workflow-report', null),
    ('mgr-report-2026-11:PAR', 'PPL-0004', 'PPL-0002', 'DIV-06', 'operations', 'Division Workflow & Company OS Improvement Report: Business', 'P1 Critical', '2026-11-30', array['gdoc','pdf','word','link'], 0, false, false, array['report_doc'], 'division-workflow-report', null),
    ('div-assignment-2026-12:GRO', 'PPL-0003', 'PPL-0001', 'DIV-03', 'growth', 'Build the December 2026 Content Distribution Calendar', 'P1 Critical', '2026-12-07', array['gsheet','gdrive','link','pdf'], 0, true, true, array['campaign_item','document'], null, null),
    ('div-assignment-2026-12:MKT', 'PPL-0008', 'PPL-0001', 'DIV-10', 'growth', 'Develop the Content Pillar and Content Planning Framework', 'P1 Critical', '2026-12-07', array['gdoc','gsheet','gdrive','link','pdf'], 0, true, true, array['content_request','content_pillar','document'], null, null),
    ('div-assignment-2026-12:CRE', 'PPL-0005', 'PPL-0001', 'DIV-04', 'growth', 'Build a Reusable Content Production System', 'P1 Critical', '2026-12-07', array['gdrive','link','image','pdf','file'], 1, true, true, array['request_upload','document'], null, null),
    ('div-assignment-2026-12:OPS', 'PPL-0007', 'PPL-0002', 'DIV-02', 'operations', 'Build the Project Execution and Operations Checklist Framework', 'P1 Critical', '2026-12-07', array['gsheet','gdoc','gdrive','link','pdf'], 0, true, true, array['checklist','document'], null, null),
    ('div-assignment-2026-12:PPL', 'PPL-0006', 'PPL-0002', 'DIV-05', 'operations', 'Build the Recruitment Screening and Team Onboarding Workflow', 'P1 Critical', '2026-12-07', array['gsheet','gdoc','gdrive','link','pdf'], 0, true, true, array['recruitment','document'], null, null),
    ('div-assignment-2026-12:PAR', 'PPL-0004', 'PPL-0002', 'DIV-06', 'operations', 'Build the Partnership Pipeline and Outreach Framework', 'P1 Critical', '2026-12-07', array['gsheet','gdoc','gdrive','link','pdf'], 0, true, true, array['partnership','document'], null, null)
  ) v(akey, owner, reviewer, division, dept, title, prio, due, types, minfiles, drivelink, evidence, autostart, tpl, project)
  loop
    if exists (select 1 from public.os_tasks where assignment_key = r.akey) then continue; end if;
    if not exists (select 1 from public.os_people where id = r.owner) then continue; end if;
    tid := public.os_next_id('TSK');
    insert into public.os_tasks (id, company_code, division_id, department, project_id, title, description, definition_of_done, owner_person_id, reviewer_person_id,
                                 status, priority, due_date, sensitivity, kind, assignment_key, template_key, submission_required, submission_types,
                                 submission_min_files, drive_link_required, evidence_required, review_required, auto_start_on, submission_note)
    values (tid, 'HQ', r.division, r.dept, r.project, r.title,
      case when r.akey like 'mgr-report%' then
'Company-wide assignment for every Manager (founder brief, 29 Nov 2026). Write your own analysis of your division''s real work. English, Indonesian or another language you are comfortable with is fine.

How to do it
1. On this task, choose "Create my report document". Company OS creates your own copy of the IELSco Division Workflow & Company OS Improvement Report in Google Drive and links it here (this also marks the assignment as started).
2. Fill all 13 sections. The template has instructions and short example answers; use your own judgement and evidence, not the examples.
3. Required analysis:
   A. Benchmark research: previous IELSco batches (especially Batch 1–3), IELSco archives, previous organisations or workplaces, other companies, communities, startups or programmes, and tools you have used. Study successful and unsuccessful workflows. For each benchmark: what the workflow was, what it aimed to achieve, what worked, what did not, why, and what IELSco can learn. Show broad research and real comparison, not one or two examples.
   B. IELSco best case and worst case: what worked, what did not, efficient workflows, unnecessary coordination, abandoned or underused processes, causes of delays, confusion, poor execution or low participation. Separate a workflow that was ineffective from one that was good but poorly implemented, and from one not used enough to judge. The previous batch was not fully active: look at older batches too.
   C. Company OS feedback: what works, what does not, what is missing, what is too complicated, what should be automated or redesigned, what your division needs. Explain the problem and the outcome you want, not only a feature list.
   D. Proposed future workflow: recommended workflow, workspace structure, tabs or sections, data fields, documents and SOPs, cross-division dependencies, automation, KPIs, what to implement first.
   E. One practical example or output that really works (for example a calendar, a brief, a template, a dashboard, a tracker, a pipeline). Link it in the report and in your submission.
4. Submit the document link here with "Submit work". Your department lead reviews it and approves it or asks for a revision.'
      when r.akey = 'div-assignment-2026-12:GRO' then
'Period: 30 Nov – 7 Dec 2026. Objective: one December 2026 distribution calendar that Marketing and Creative can work from.
Scope: IELS Circle, GIF, Elco AI and IELS Course content for December 2026 (all four projects; leave a project empty only with the reason).
Include for every item: publication date, platform, project, content category or pillar (from Marketing), format, responsible PIC, and distribution requirements: Media Partnership uploads, Instagram Stories, collaboration posts, KOL and UGC activities.
Plan the items in Company OS (Campaigns → content calendar) so they are linked to Marketing briefs and Creative requests; a Google Sheet view or export is fine as the shared working copy.'
      when r.akey = 'div-assignment-2026-12:MKT' then
'Period: 30 Nov – 7 Dec 2026. Objective: the content pillar and content planning framework every December brief follows.
Include: content categories, objective of each pillar, target audiences, relevant projects (IELS Circle, GIF, Elco AI, IELS Course), formats, suggested frequency, and how it maps to the Growth distribution calendar.
Include at least one complete content brief sent to Creative through Company OS (Marketing workspace → Send a content brief) as the worked example.'
      when r.akey = 'div-assignment-2026-12:CRE' then
'Period: 30 Nov – 7 Dec 2026. Objective: reusable foundations for recurring IELSco content, not a large number of assets.
Include: reusable design templates for the most frequent formats, basic visual consistency guidelines, file naming and export conventions (aligned with the content request ID), at least one finished example made with the templates, and the production and delivery workflow (request → production → revision → delivery → archive).
Submit the Drive folder link plus at least one exported example file.'
      when r.akey = 'div-assignment-2026-12:OPS' then
'Period: 30 Nov – 7 Dec 2026. Objective: one operations dashboard or checklist framework that can be adapted to IELS Circle, GIF, Elco AI and IELS Course.
Include: workstreams, milestones, operational requirements, PICs, deadlines, dependencies, risks and completion evidence. Use the existing project dashboards and the GIF register as the source; do not copy their tasks.
Show it applied to at least one real project.'
      when r.akey = 'div-assignment-2026-12:PPL' then
'Period: 30 Nov – 7 Dec 2026. Objective: the recruitment screening and team onboarding workflow for the 2027 cohort.
Include: screening criteria, recruitment stages (as in Company OS Recruitment), decision tracking, onboarding requirements, follow-up, and a practical tracker or worked example.
Use the existing Company OS Recruitment records (38 applications on 26 Nov); do not create a second list of candidates.'
      else
'Period: 30 Nov – 7 Dec 2026. Objective: a partnership tracker and outreach framework for the five categories: Media, Corporate, Academic, Community and Recruitment Partnership.
Include: organisation records, category, project relevance, outreach stages, PIC, follow-up dates, proposed collaboration, supporting documents, and one example outreach message or collaboration proposal.
Keep the records in Company OS Partnerships (one record per partner); a Sheet or Doc may hold the framework and the example.'
      end,
      case when r.akey like 'mgr-report%' then 'All 13 sections are filled in your own words with evidence; benchmarks cover several sources and both successes and failures; at least one practical example is linked; submitted in Company OS by 30 Nov 2026 23:59 WIB; approved by your department lead.'
           else 'The output is usable by the other divisions without explanation, covers the scope above, has named PICs and dates where it needs them, is submitted in Company OS with its Drive link and evidence by 7 Dec 2026 23:59 WIB, and is approved by the department lead.' end,
      r.owner, r.reviewer, 'Ready', r.prio, r.due, 'Internal',
      case when r.akey like 'mgr-report%' then 'report' else 'assignment' end, r.akey, r.tpl, true, r.types,
      r.minfiles, r.drivelink, r.evidence, true, r.autostart,
      case when r.akey like 'mgr-report%' then 'Your report document (Google Doc link, or PDF/Word upload). Add a link to your practical example.'
           else 'The Drive link of the output (Sheet, Doc or folder) and supporting evidence (example, screenshot or exported file).' end);
    insert into public.os_task_assignees (task_id, person_id) values (tid, r.owner) on conflict do nothing;
  end loop;
end $$;
