-- =====================================================================================================================
-- GIF Summer 2027 delegate campaign: one coordinated schedule, Company OS monitoring, SGD 50 reimbursement records
-- ---------------------------------------------------------------------------------------------------------------------
-- * gif_campaigns: brief, rules and milestones delegates see on their dashboard.
-- * Schedule: the four Reels move from December 2026 (nobody had submitted) to 9 January – 5 February 2027, so all 12
--   delegates start on the official launch day and finish before Ramadan (about 8 February). Every task gets a date.
-- * gif_reimbursements: SGD 50 owed to each GIF 2026 delegate = SGD 20 cash from the Founder's personal funds + SGD 30
--   credit towards the GIF Summer 2027 Mentoring Program. Records only: nothing here moves money.
-- * gif_can_monitor() / gif_monitor_snapshot(): founders and the Growth and Operations managers follow progress in
--   Company OS. The snapshot leaves out letters, reflections, feedback answers, screenshots, message texts, message
--   senders, emails and biodata. Assessing stays with gif_admins.
-- Additive. Rollback: supabase/manual/ROLLBACK-20270125-gif-delegate-campaign.sql
-- =====================================================================================================================

-- 1. Campaign -----------------------------------------------------------------------------------------------------------
create table if not exists public.gif_campaigns (
  key         text primary key check (key ~ '^[a-z0-9-]{3,60}$'),
  edition     text not null default 'GIF 2026',
  title       text not null,
  summary     text,
  launch_on   date not null,
  ends_on     date not null check (ends_on >= launch_on),
  milestones  jsonb not null default '[]'::jsonb check (jsonb_typeof(milestones) = 'array'),
  rules       jsonb not null default '{}'::jsonb check (jsonb_typeof(rules) = 'object'),
  is_active   boolean not null default true,
  updated_at  timestamptz not null default now()
);
alter table public.gif_campaigns enable row level security;
revoke all on public.gif_campaigns from anon, authenticated;
grant select on public.gif_campaigns to authenticated;
grant update (title, summary, launch_on, ends_on, milestones, rules, is_active) on public.gif_campaigns to authenticated;
drop policy if exists "gif campaigns: delegates and admins read" on public.gif_campaigns;
create policy "gif campaigns: delegates and admins read" on public.gif_campaigns for select to authenticated
  using (public.gif_is_admin() or (is_active and public.gif_my_delegate_id() is not null));
drop policy if exists "gif campaigns: admins update" on public.gif_campaigns;
create policy "gif campaigns: admins update" on public.gif_campaigns for update to authenticated
  using (public.gif_is_admin()) with check (public.gif_is_admin());

insert into public.gif_campaigns (key, title, summary, launch_on, ends_on, milestones, rules) values (
  'gif-summer-2027-delegates',
  'GIF Summer 2027 delegate campaign',
  'All 12 GIF 2026 delegates start together on 9 January. Four Reels, one a week, so other students hear about GIF from someone who was there.',
  '2027-01-09', '2027-02-12',
  $j$[
   {"from":"2026-12-24","to":"2027-01-08","title":"Get ready","detail":"Link Elco AI, complete your Elco-Pass and make your profile public."},
   {"from":"2027-01-04","to":"2027-01-08","title":"Kickoff week","detail":"Didi, our Growth Manager, walks everyone through the plan."},
   {"from":"2027-01-09","to":"2027-01-09","title":"Launch day","detail":"Everyone starts. Reels 1 opens."},
   {"from":"2027-02-06","to":"2027-02-12","title":"Catch-up week","detail":"Finish anything late and send in revisions."},
   {"from":"2027-02-13","to":"2027-02-19","title":"Final reviews","detail":"Arba reviews what is left and confirms your verified progress."}
  ]$j$::jsonb,
  $j${
   "link":"https://gif.ielsco.com",
   "do":["Keep the Reels public and at 30–60 seconds","Tag @iels.co, @gif.ielsco and @elco.ai","Say you are a GIF 2026 delegate","Send people to gif.ielsco.com for details","Ask before you film someone, and get a parent's OK if they are under 18"],
   "dont":["Don't promise a free place, a prize or \"your money back\"","Don't name universities or cities for 2027. Say Singapore, Malaysia and Thailand","Don't quote prices. They can change, so link to the website"],
   "facts":["GIF Summer 2027 runs 27 July – 1 August 2027: 6 days, 5 nights","Singapore, Malaysia and Thailand","Open to high school and university students across Southeast Asia"]
  }$j$::jsonb)
on conflict (key) do nothing;

-- 2. Schedule (WIB). Late work is still accepted; the date shows who needs help. --------------------------------------------
alter table public.gif_eligibility_requirements add column if not exists due_at timestamptz;
grant update (due_at) on public.gif_eligibility_requirements to authenticated;

update public.gif_assignments a set title = v.title, window_label = v.win, opens_at = v.opens::timestamptz, due_at = v.due::timestamptz,
       purpose = v.purpose, instructions = v.instr, updated_at = now()
  from (values
   ('reels-1', 'Reels 1: What GIF was really like', '9–15 January 2027', '2027-01-09 00:00+07', '2027-01-15 23:59+07',
    'Show people what GIF feels like, from someone who was there.',
    E'Tell one true story from GIF 2026.\n\nIdeas: the moment you almost gave up on a stranger interview, your first hour in Singapore, or what surprised you about your team.\n\nOpen with the moment, not with an introduction. Use your own clips from November.'),
   ('reels-2', 'Reels 2: What I made in four days', '16–22 January 2027', '2027-01-16 00:00+07', '2027-01-22 23:59+07',
    'Show that GIF gives you work you can put in a portfolio.',
    E'Show something you made: your problem statement, your prototype, your pitch, or your team''s idea.\n\nSay what you could not do before GIF and what you can do now. One skill is enough.'),
   ('reels-3', 'Reels 3: The friend I made from another country', '23–29 January 2027', '2027-01-23 00:00+07', '2027-01-29 23:59+07',
    'Show that GIF brings students from different countries together.',
    E'Make this one about a person. Compare how you study, what you eat, or a word you taught each other.\n\nFilm it together on a call, or use your November clips. Ask them first.'),
   ('reels-4', 'Reels 4: Who should join GIF Summer 2027', '30 January – 5 February 2027', '2027-01-30 00:00+07', '2027-02-05 23:59+07',
    'Invite the next group of students.',
    E'Talk to one kind of student: someone who is shy in English, someone who has never been abroad, or someone with an idea and no team.\n\nTell them why GIF fits them, then send them to gif.ielsco.com. Don''t promise a free place or a prize.')
  ) v(slug, title, win, opens, due, purpose, instr)
 where a.edition = 'GIF 2026' and a.slug = v.slug;

update public.gif_assignments a set
       submission_format = 'Link to your public Instagram Reels, 30–60 seconds. You can also upload the video file (MP4 or MOV, max 50 MB).',
       deliverables = array['One public Instagram Reels, 30–60 seconds', 'Tag @iels.co, @gif.ielsco and @elco.ai', 'Your caption'],
       fields = (select jsonb_agg(case when f ->> 'key' = 'brief_confirmed'
                   then jsonb_set(f, '{label}', '"This Reels is public and tags @iels.co, @gif.ielsco and @elco.ai."') else f end) from jsonb_array_elements(a.fields) f)
 where a.edition = 'GIF 2026' and a.slug in ('reels-1', 'reels-2', 'reels-3', 'reels-4');

update public.gif_assignments set due_at = '2027-01-17 23:59+07', window_label = 'By 17 January 2027'
 where edition = 'GIF 2026' and slug in ('story-activation', 'fellowship-feedback', 'letters-to-the-future');
update public.gif_assignments set due_at = '2027-01-24 23:59+07'
 where edition = 'GIF 2026' and track = 'programme';

update public.gif_eligibility_requirements r set window_label = a.window_label, title = case when r.key like 'reels\_%' then a.title else r.title end,
       description = case when r.key like 'reels\_%' then a.purpose else r.description end
  from public.gif_assignments a where a.id = r.assignment_id and a.track = 'eligibility';
update public.gif_eligibility_requirements set due_at = '2027-01-08 23:59+07', window_label = 'By 8 January 2027' where edition = 'GIF 2026' and key in ('elco_ai', 'elco_pass', 'public_profile');
update public.gif_eligibility_requirements set due_at = '2027-01-17 23:59+07', window_label = 'By 17 January 2027' where edition = 'GIF 2026' and key = 'messages';

-- 3. Reimbursements ----------------------------------------------------------------------------------------------------------
create table if not exists public.gif_reimbursements (
  id           uuid primary key default gen_random_uuid(),
  delegate_id  uuid not null references public.gif_delegates(id) on delete restrict,
  kind         text not null check (kind in ('cash', 'mentoring_credit')),
  currency     text not null default 'SGD' check (currency = 'SGD'),
  amount       numeric(8,2) not null check (amount > 0),
  funded_by    text not null,
  status       text not null default 'pending' check (status in ('pending', 'settled')),   -- settled = paid / credit applied
  settled_on   date,
  note         text check (note is null or length(note) <= 500),                             -- staff note, never bank details
  confirmed_at timestamptz,                                                                   -- delegate confirmed the cash arrived
  updated_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (delegate_id, kind),
  check ((status = 'settled') = (settled_on is not null)),
  check (confirmed_at is null or (kind = 'cash' and status = 'settled'))
);
alter table public.gif_reimbursements enable row level security;
revoke all on public.gif_reimbursements from anon, authenticated;
grant select (id, delegate_id, kind, currency, amount, status, settled_on, confirmed_at) on public.gif_reimbursements to authenticated;
drop policy if exists "gif reimbursements: own or admin" on public.gif_reimbursements;
create policy "gif reimbursements: own or admin" on public.gif_reimbursements for select to authenticated
  using (public.gif_is_admin() or delegate_id = public.gif_my_delegate_id());

insert into public.gif_reimbursements (delegate_id, kind, amount, funded_by)
select m.delegate_id, v.kind, v.amount, v.funded_by
  from public.gif_team_members m
  cross join (values ('cash', 20, 'Arba, personal funds on behalf of IELSco'), ('mentoring_credit', 30, 'IELSco, credit towards the GIF Summer 2027 Mentoring Program')) v(kind, amount, funded_by)
on conflict (delegate_id, kind) do nothing;

create or replace function public.gif_admin_set_reimbursement(p_id uuid, p_settled boolean, p_on date, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r record;
begin
  if not public.gif_is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into r from public.gif_reimbursements where id = p_id for update;
  if not found then raise exception 'Record not found.'; end if;
  if p_settled and p_on is not null and p_on > (now() at time zone 'Asia/Jakarta')::date then raise exception 'The date can''t be in the future.' using errcode = '22023'; end if;
  if not p_settled and r.confirmed_at is not null then raise exception 'The delegate already confirmed this payment.' using errcode = '22023'; end if;
  update public.gif_reimbursements set status = case when p_settled then 'settled' else 'pending' end,
         settled_on = case when p_settled then coalesce(p_on, (now() at time zone 'Asia/Jakarta')::date) end,
         note = nullif(btrim(coalesce(p_note, '')), ''), updated_by = (select auth.uid()), updated_at = now() where id = p_id;
  if p_settled and r.status <> 'settled' then
    insert into public.gif_notifications (delegate_id, kind, message) values (r.delegate_id, 'reimbursement',
      case when r.kind = 'cash' then format('Arba marked your SGD %s reimbursement as sent. Please confirm when it arrives.', r.amount::int)
           else format('Your SGD %s credit has been applied to the GIF Summer 2027 Mentoring Program.', r.amount::int) end);
  end if;
end $$;

create or replace function public.gif_confirm_reimbursement(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.gif_reimbursements set confirmed_at = now(), updated_at = now()
   where id = p_id and kind = 'cash' and status = 'settled' and confirmed_at is null and delegate_id = public.gif_my_delegate_id();
  if not found then raise exception 'There is no payment to confirm.' using errcode = '42501'; end if;
end $$;

-- 4. Company OS monitoring ---------------------------------------------------------------------------------------------------
create or replace function public.gif_can_monitor() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.gif_is_admin() then return true; end if;
  if to_regclass('public.os_people') is null then return false; end if;
  return public.os_is_founder() or exists (select 1 from public.os_people p where p.id = public.os_current_person() and p.status = 'active' and p.org_role = 'manager')
     and (public.os_manages_division('DIV-02') or public.os_manages_division('DIV-03'));   -- Operations, Growth
end $$;

create or replace function public.gif_monitor_snapshot() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.gif_can_monitor() then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'campaign', (select to_jsonb(c) from public.gif_campaigns c where c.is_active order by c.launch_on desc limit 1),
    'roster', (select coalesce(jsonb_agg(jsonb_build_object('delegate_id', d.id, 'participant_id', d.participant_id, 'full_name', d.full_name,
                 'linked', d.user_id is not null, 'team_id', t.id, 'team_number', t.team_number, 'team_name', t.name) order by t.team_number, d.full_name), '[]')
                 from public.gif_delegates d join public.gif_team_members m on m.delegate_id = d.id join public.gif_teams t on t.id = m.team_id where d.access_granted),
    'assignments', (select coalesce(jsonb_agg(to_jsonb(a) - 'updated_by' order by a.track, a.sort_order), '[]') from public.gif_assignments a where a.is_active),
    -- answers only for the Reels (already public posts); everything else shows status and dates
    'submissions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'assignment_id', s.assignment_id, 'delegate_id', s.delegate_id, 'team_id', s.team_id,
                 'status', s.status, 'version', s.version, 'submitted_at', s.submitted_at, 'first_submitted_at', s.first_submitted_at, 'updated_at', s.updated_at, 'created_at', s.created_at,
                 'submitted_by_delegate_id', s.submitted_by_delegate_id,
                 'responses', case when a.slug like 'reels-%' and s.status <> 'in_progress' then jsonb_build_object('reels_url', s.responses -> 'reels_url', 'caption', s.responses -> 'caption') else '{}'::jsonb end)), '[]')
                 from public.gif_submissions s join public.gif_assignments a on a.id = s.assignment_id),
    'assessments', (select coalesce(jsonb_agg(jsonb_build_object('submission_id', x.submission_id, 'status', x.status, 'created_at', x.created_at,
                 'feedback', case when a.slug like 'reels-%' then x.feedback end, 'revision_instructions', case when a.slug like 'reels-%' then x.revision_instructions end) order by x.created_at desc), '[]')
                 from public.gif_assessments x join public.gif_submissions s on s.id = x.submission_id join public.gif_assignments a on a.id = s.assignment_id),
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.sort_order), '[]') from public.gif_eligibility_categories c),
    'requirements', (select coalesce(jsonb_agg(to_jsonb(r) order by r.sort_order), '[]') from public.gif_eligibility_requirements r where r.is_active),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(v) - 'feedback' order by v.created_at desc), '[]') from public.gif_eligibility_reviews v),
    'requests', (select coalesce(jsonb_agg(to_jsonb(q) - 'note' - 'url' - 'created_by' order by q.created_at desc), '[]') from public.gif_verification_requests q),
    'signals', (select coalesce(jsonb_agg(to_jsonb(g) - 'profile_url' - 'elco_last_active'), '[]') from public.gif_signals_for(array(select m.delegate_id from public.gif_team_members m)) g),
    'reimbursements', (select coalesce(jsonb_agg(to_jsonb(b) - 'updated_by' - 'note'), '[]') from public.gif_reimbursements b)
  );
end $$;

revoke all on function public.gif_admin_set_reimbursement(uuid, boolean, date, text), public.gif_confirm_reimbursement(uuid), public.gif_can_monitor(), public.gif_monitor_snapshot() from public, anon;
grant execute on function public.gif_admin_set_reimbursement(uuid, boolean, date, text), public.gif_confirm_reimbursement(uuid), public.gif_can_monitor(), public.gif_monitor_snapshot() to authenticated;
