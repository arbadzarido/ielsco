-- Company OS monitoring view: payment records are returned only to GIF admins and founders, never to managers.
create or replace function public.gif_monitor_snapshot() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare money boolean := public.gif_is_admin();
begin
  if not public.gif_can_monitor() then raise exception 'not allowed' using errcode = '42501'; end if;
  if not money and to_regclass('public.os_people') is not null then money := public.os_is_founder(); end if;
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
    'signals', (select coalesce(jsonb_agg(to_jsonb(g) - 'profile_url' - 'elco_last_active'), '[]') from public.gif_signals_for(array(select m.delegate_id from public.gif_team_members m)) g)
    -- founders and GIF admins only; managers get no hint that these records exist
  ) || case when money then jsonb_build_object('reimbursements',
         (select coalesce(jsonb_agg(to_jsonb(b) - 'updated_by' - 'note'), '[]') from public.gif_reimbursements b)) else '{}'::jsonb end;
end $$;
