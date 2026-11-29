-- Company OS: register the Drive master templates in the guided picker, and three fixes found in the production
-- acceptance test of 29 Nov 2026.
--
--   1. Template catalog: 33 masters live in 02.1 Master Templates but only one template was registered, so the guided
--      picker had almost nothing to offer. Each master is registered once (skipped if its Drive file is already in the
--      catalog), with scope, purposes, title examples, sensitivity and who may generate it. Legal masters are founders
--      only and generate internal drafts (draft_pending_legal), exactly as before. Masters are only copied, never edited.
--   2. Content: the reviewer of a content item can now be changed only by the Marketing Manager or a founder (it was
--      writable by anyone who could edit the item).
--   3. Streams: a new record with no stream gets one from its company, or GIF when it belongs to a GIF project.
-- Additive and idempotent.

-- ── 1. Template catalog ───────────────────────────────────────────────────────────────────────────────────────────
do $$
declare r record; tid text;
begin
  for r in select * from (values
    -- file id, name, category, doc_type, companies, scope, purposes, divisions, sensitivity, eligibility, legal, use_when, examples
    ('11rcTdbYQxV0msllRbYTehM3osNxdqicvDjKEvfbIDow', 'Formal Letter (Elco AI)', 'Letters', 'LET', '{ELC}', 'formal', '{letter}', null, 'Internal', 'staff', 'not_required', 'Official letters from PT Elco. The number comes from Legal when the letter is approved.', '{"Official Letter — <Subject> — <Recipient>"}'),
    ('1kg3EXm-h0k5jAM5ET-6yYF3SP1ee0bWJ9LU9vkZChU8', 'Formal Letter (IELSco)', 'Letters', 'LET', '{IEL}', 'formal', '{letter}', null, 'Internal', 'staff', 'not_required', 'Official letters from PT English Space. The number comes from Legal when the letter is approved.', '{"Official Letter — <Subject> — <Recipient>"}'),
    ('1ftt7fPJZ7exnhI38S4RxWHqt0Zlrm0GYdkRE8wKQw1g', 'General Document (Elco AI)', 'General', 'REF', '{ELC}', 'general', '{reference}', null, 'Internal', 'staff', 'not_required', 'Any Elco document that has no specific template.', '{"<Topic> — <Project> — <Date>"}'),
    ('15kl1sM00a0uIP2yS8WG3CfqiW9sBRx5Bv4tvdf5nuaI', 'General Document (HQ)', 'General', 'REF', '{HQ}', 'general', '{reference}', null, 'Internal', 'staff', 'not_required', 'Any HQ document that has no specific template.', '{"<Topic> — <Project> — <Date>"}'),
    ('12n9l4gJ5sMnHHhGO0TLNGQqpZwGryyTJtLqcXled604', 'General Document (IELSco)', 'General', 'REF', '{IEL}', 'general', '{reference}', null, 'Internal', 'staff', 'not_required', 'Any IELSco document that has no specific template.', '{"<Topic> — <Project> — <Date>"}'),
    ('1ldomWIa8EfnqryhXrqcOYDhUQ8qs49ThukBPmeBSedk', 'Invoice (Elco AI)', 'Finance', 'FIN', '{ELC}', 'formal', '{finance}', null, 'Confidential', 'staff', 'not_required', 'Billing a customer or partner of PT Elco.', '{"Invoice — <Customer> — <Month YYYY>"}'),
    ('1uBmGr5-m9WQoACa8hMU1unyAlAf_-4FyUkBYH-V2IUs', 'Invoice (IELSco)', 'Finance', 'FIN', '{IEL}', 'formal', '{finance}', null, 'Confidential', 'staff', 'not_required', 'Billing a customer or partner of PT English Space.', '{"Invoice — <Customer> — <Month YYYY>"}'),
    ('1JH2kkp0M4oaKQK2gwdcBKVUVc0tbxvyXOWVTpjxPf78', 'Quotation (Elco AI)', 'Finance', 'FIN', '{ELC}', 'formal', '{finance,proposal}', null, 'Confidential', 'staff', 'not_required', 'A price offer before an invoice.', '{"Quotation — <Customer> — <Project>"}'),
    ('14I6xWzjSfm_0SwPsBDIOQMqS4FWXuv9G0oom-u8H-zw', 'Quotation (IELSco)', 'Finance', 'FIN', '{IEL}', 'formal', '{finance,proposal}', null, 'Confidential', 'staff', 'not_required', 'A price offer before an invoice.', '{"Quotation — <Customer> — <Project>"}'),
    ('1JuB3uC3X4WqHicAje8l_1cbg_5YZaHw2UECDRV_1KlE', 'Receipt (Elco AI)', 'Finance', 'FIN', '{ELC}', 'formal', '{finance}', null, 'Confidential', 'staff', 'not_required', 'Confirming a payment received by PT Elco.', '{"Receipt — <Customer> — <Date>"}'),
    ('1TdFk_19NP7dmTn-xNOS0o8-zG6R8CZEUwTQWwBCrZhY', 'Receipt (IELSco)', 'Finance', 'FIN', '{IEL}', 'formal', '{finance}', null, 'Confidential', 'staff', 'not_required', 'Confirming a payment received by PT English Space.', '{"Receipt — <Customer> — <Date>"}'),
    ('1JQIf4y1CRIDbUsdHiPNVyKiBh4XHG8GsBvo0W2LwldY', 'MoU (Elco AI) — draft, professional review required', 'Legal', 'CTR', '{ELC}', 'formal', '{agreement}', null, 'Confidential', 'founders', 'draft_pending_legal', 'Internal MoU drafts only. Business drafts the MoU record from the partnership; numbering and signing are in Legal.', '{"MoU — <Organisation> × Elco AI — <Project>"}'),
    ('10wELvjlJBX-wTXQXeGKIKvQFRa94xSorY6KujDubTlw', 'MoU (IELSco) — draft, professional review required', 'Legal', 'CTR', '{IEL}', 'formal', '{agreement}', null, 'Confidential', 'founders', 'draft_pending_legal', 'Internal MoU drafts only. Business drafts the MoU record from the partnership; numbering and signing are in Legal.', '{"MoU — <Organisation> × IELSco — <Project>"}'),
    ('10TU99lU20RDFMmKoKQiIoNepnQdEnSMsMKnQsDtoTkY', 'Partnership Proposal (Elco AI)', 'Partnerships', 'PRP', '{ELC}', 'division', '{proposal}', '{DIV-06}', 'Internal', 'staff', 'not_required', 'A written proposal to a partner. For slides, copy a deck from the partnership record.', '{"Partnership Proposal — <Organisation> — <Project>"}'),
    ('1YvFjUZmamFpATmQv3S0ed7GsHO5BRKsJWfgkYI0HA-A', 'Partnership Proposal (IELSco)', 'Partnerships', 'PRP', '{IEL}', 'division', '{proposal}', '{DIV-06}', 'Internal', 'staff', 'not_required', 'A written proposal to a partner. For slides, copy a deck from the partnership record.', '{"Partnership Proposal — <Organisation> — <Project>"}'),
    ('1rdK3yipS4e-HfucFyE9UHP0U02yvIL-7l9zFmwQ-Swk', 'Attendance Register', 'Operations', 'REF', '{HQ}', 'general', '{report,meeting}', null, 'Internal', 'staff', 'not_required', 'Attendance for a session, event or meeting.', '{"Attendance — <Event> — <YYYY-MM-DD>"}'),
    ('1udnZ9QWRP-3ROINAwsAYiNHBXt3723Fk4Ywkvf4_y0c', 'Content Brief: Carousel & Video', 'Marketing', 'REF', '{HQ}', 'division', '{reference,plan}', '{DIV-10}', 'Internal', 'staff', 'not_required', 'Prefer Content → New content brief: it creates this brief with review, versions and the Creative hand-off.', '{"<Brand>-MKT — <MKT-ID>: <Title> (Brief v1.0)"}'),
    ('13hwAP4DwXGYbJEPn4pr9IK1D-gfUQpZdotWoAnM6HtI', 'Division Weekly Status Report', 'Reports', 'RPT', '{HQ}', 'division', '{report}', null, 'Internal', 'staff', 'not_required', 'Each division''s weekly status.', '{"Weekly Status — <Division> — <YYYY-MM-DD>"}'),
    ('1brCoZs0SkpqIq-8OXwCBa8zECergKfxAwvp3H-JCW5Q', 'Event Pack', 'Events', 'PLN', '{HQ}', 'general', '{plan}', null, 'Internal', 'staff', 'not_required', 'Planning an event: run-sheet, roles, logistics.', '{"Event Pack — <Event> — <Date>"}'),
    ('1ADnXsLfTg_RAv8fOiviW1pj4jgImipDDa06Z5YFEDjY', 'Expense Claim', 'Finance', 'FIN', '{HQ}', 'general', '{finance}', null, 'Confidential', 'staff', 'not_required', 'Claiming back money you spent for the company.', '{"Expense Claim — <Name> — <Month YYYY>"}'),
    ('19FiSVKYayGJ-LargqLDAbS_RWBuXVzbfwVJ9HA5uA-M', 'Payment Request', 'Finance', 'FIN', '{HQ}', 'general', '{finance}', null, 'Confidential', 'staff', 'not_required', 'Asking Finance to pay a supplier or person.', '{"Payment Request — <Payee> — <Purpose>"}'),
    ('1bvfojqpWQkxsNc3uvU-rIyGSRJffDKKB9ME276UqY04', 'Purchase Request', 'Finance', 'FIN', '{HQ}', 'general', '{finance}', null, 'Internal', 'staff', 'not_required', 'Asking to buy something before it is bought.', '{"Purchase Request — <Item> — <Project>"}'),
    ('1G9wPhEYOtNJdjiv1etimMznCWfY8azT5SPiNpH50z5I', 'Division Workflow & Company OS Improvement Report', 'Reports', 'RPT', '{HQ}', 'division', '{report}', null, 'Internal', 'staff', 'not_required', 'The managers'' workflow and Company OS improvement report.', '{"Division Workflow Report — <Division> — <Month YYYY>"}'),
    ('1-NIFwEYs_xFm4oKOVXs0Utfy-I3GBpmktUnv8XCZpSQ', 'Meeting Minutes', 'Meetings', 'MIN', '{HQ}', 'general', '{meeting}', null, 'Internal', 'staff', 'not_required', 'Minutes of any meeting, with decisions and actions.', '{"Minutes — <Meeting> — <YYYY-MM-DD>"}'),
    ('1Fz4aMAcbNwTJf4VIiZebsjdIHP-GS4PYCXOcxidjWp4', 'Monthly Management Review', 'Reports', 'RPT', '{HQ}', 'general', '{report,meeting}', null, 'Internal', 'staff', 'not_required', 'The monthly review of results, KPIs and decisions.', '{"Monthly Management Review — <Month YYYY>"}'),
    ('1hdASCN-IaOEWx06CXr6kEcwGjJT0INnjKxsWpdJhhyw', 'Weekly Operating Review', 'Reports', 'RPT', '{HQ}', 'general', '{report,meeting}', null, 'Internal', 'staff', 'not_required', 'The weekly operating review across divisions.', '{"Weekly Operating Review — <YYYY-MM-DD>"}'),
    ('1RXgBNnwaww8BR3z-hLj_sfDGFDEaqyQFSCouPgfBUJY', 'Onboarding and Offboarding Checklist', 'People', 'SOP', '{HQ}', 'division', '{process}', '{DIV-05}', 'Confidential', 'staff', 'not_required', 'When someone joins or leaves the team.', '{"Onboarding — <Name> — <Role>"}'),
    ('1RrhGVfSBiyHFYVT4CXzcwJG_qLMqgH9rN6F09O7-zwU', 'Operational Report', 'Reports', 'RPT', '{HQ}', 'general', '{report}', null, 'Internal', 'staff', 'not_required', 'Reporting on a programme, event or operation after it ran.', '{"Operational Report — <Project> — <Month YYYY>"}'),
    ('1btqZNP5clxGnW9UAPI_LejqPMDaNoFMhA0dc0G7DQqs', 'Project Brief', 'Projects', 'PLN', '{HQ}', 'general', '{plan,proposal}', null, 'Internal', 'staff', 'not_required', 'Starting a project: goal, scope, owner, timeline.', '{"Project Brief — <Project> — <Quarter YYYY>"}'),
    ('1c7kEVKVDKk-_7IjLYgkGFt2AZY_uNeEkFOjJ5cuXMuk', 'SOP Template', 'Processes', 'SOP', '{HQ}', 'general', '{process}', null, 'Internal', 'staff', 'not_required', 'Writing down how a recurring task is done.', '{"SOP — <Process> (v1.0)"}'),
    ('1fe07Vhbpy1T51c3udnnSkD42xw45NPIWJJFsTTQx8gA', 'Division Manager Appointment Agreement — draft, legal review required', 'Legal', 'CTR', '{HQ}', 'formal', '{agreement}', '{DIV-05}', 'Confidential', 'founders', 'draft_pending_legal', 'Founders only. Internal drafts until the master is legally approved.', '{"Manager Appointment — <Name> — <Division>"}'),
    ('1ObU1UzvPQM_cEVooYYphKeQBpaj6fF_hAC28CKYMKv8', 'Manager Agreement Division Schedules — draft, legal review required', 'Legal', 'CTR', '{HQ}', 'formal', '{agreement}', '{DIV-05}', 'Confidential', 'founders', 'draft_pending_legal', 'Founders only. Internal drafts until the master is legally approved.', '{"Manager Agreement Schedule — <Division>"}'),
    ('1Qkw5mmRlCOA-jpA6d-lOFQ3E9vjLuueAZ69NieGVAQk', 'Interim (Acting) Division Assignment Memorandum — draft, legal review required', 'Legal', 'CTR', '{HQ}', 'formal', '{agreement}', '{DIV-05}', 'Confidential', 'founders', 'draft_pending_legal', 'Founders only. Internal drafts until the master is legally approved.', '{"Acting Assignment — <Name> — <Division>"}')
  ) as t(fid, name, category, doc_type, companies, scope, purposes, divisions, sensitivity, eligibility, legal, use_when, examples) loop
    if exists (select 1 from public.os_doc_templates where drive_template_file_id = r.fid) then continue; end if;
    tid := 'drive-' || regexp_replace(lower(left(r.fid, 10)), '[^a-z0-9]', 'x', 'g');
    insert into public.os_doc_templates (id, name, description, use_when, category, doc_type, sensitivity, company_codes, division_ids, kind, drive_template_file_id,
      eligibility, access_mode, approval_required, legal_status, active, scope, purposes, title_examples)
    values (tid, r.name, '', r.use_when, r.category, r.doc_type, r.sensitivity, r.companies::text[], r.divisions::text[], 'drive_copy', r.fid,
      r.eligibility, 'standard', false, r.legal, true, r.scope, r.purposes::text[], r.examples::text[])
    on conflict (id) do nothing;
  end loop;
end $$;

-- ── 2. Content reviewer ───────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_campaign_items_reviewer_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reviewer_person_id is distinct from old.reviewer_person_id and old.workflow_stage is not null
     and coalesce(current_setting('os.content_flow', true), '') <> '1' and not public.os_content_is_mkt_manager() then
    raise exception 'Only the Marketing Manager or a founder can change the reviewer' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.os_campaign_items_reviewer_guard() from public, anon, authenticated;
drop trigger if exists os_campaign_items_e_reviewer on public.os_campaign_items;
create trigger os_campaign_items_e_reviewer before update on public.os_campaign_items for each row execute function public.os_campaign_items_reviewer_guard();

-- ── 3. Streams for new records ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_streams_before_write() returns trigger
language plpgsql set search_path = '' as $$
declare j jsonb; comp text; proj text;
begin
  new.streams := public.os_streams_normalize(new.streams);
  if tg_op = 'INSERT' and cardinality(new.streams) = 0 then
    j := to_jsonb(new);
    comp := j ->> 'company_code';
    proj := coalesce(j ->> 'related_project_id', j ->> 'project_id', case when j ->> 'related_type' = 'project' then j ->> 'related_id' end,
                     case when tg_table_name = 'os_projects' then j ->> 'id' end);
    if tg_table_name = 'os_projects' and coalesce(j ->> 'name', '') ~* '(\mGIF\M|global impact fellowship)' then new.streams := '{GIF}';
    elsif proj is not null and tg_table_name <> 'os_projects' and public.os_is_gif_project(proj) then new.streams := '{GIF}';
    elsif comp in ('HQ', 'IEL', 'ELC') then new.streams := array[comp];
    end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['os_projects', 'os_tasks', 'os_partnerships', 'os_campaign_items', 'os_documents', 'os_agreements', 'os_letters'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_a0_streams', t);
    execute format('create trigger %I before insert or update of streams on public.%I for each row execute function public.os_streams_before_write()', t || '_a0_streams', t);
  end loop;
end $$;
-- Records created since the streams release without one.
update public.os_partnerships x set streams = case when public.os_is_gif_project(x.related_project_id) then '{GIF}'::text[] else array[x.company_code] end
 where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
do $$
begin
  alter table public.os_campaign_items disable trigger user;
  update public.os_campaign_items x set streams = case when public.os_is_gif_project(x.related_project_id) then '{GIF}'::text[] else array[x.company_code] end
   where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
  alter table public.os_campaign_items enable trigger user;
end $$;
update public.os_agreements x set streams = array[x.company_code] where x.streams = '{}' and x.company_code in ('HQ', 'IEL', 'ELC');
