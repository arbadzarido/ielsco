-- Company OS: content results after publication (gro-03 / mkt-06 in the manager feedback matrix).
-- Seven days after a post goes live, the person who published it (or Growth) records what it achieved. Results are a
-- separate table so the content workflow's guarded columns stay untouched. Anyone who can see the content item can read
-- its results; staff who can see it can record one. Idempotent.

create table if not exists public.os_content_results (
  id             bigint generated always as identity primary key,
  item_id        text not null references public.os_campaign_items (id) on delete cascade,
  measured_on    date not null default (now() at time zone 'Asia/Jakarta')::date,
  reach          int check (reach is null or reach between 0 and 100000000),
  engagements    int check (engagements is null or engagements between 0 and 100000000),
  clicks         int check (clicks is null or clicks between 0 and 100000000),
  leads          int check (leads is null or leads between 0 and 1000000),
  insights_link  text check (insights_link is null or (insights_link ~ '^https://' and length(insights_link) <= 1000)),
  note           text check (note is null or length(note) <= 2000),
  recorded_by    text default public.os_current_person(),
  created_at     timestamptz not null default now()
);
create index if not exists os_content_results_item_idx on public.os_content_results (item_id);

alter table public.os_content_results enable row level security;
revoke all on public.os_content_results from anon, authenticated;
grant select on public.os_content_results to authenticated;
grant insert (item_id, measured_on, reach, engagements, clicks, leads, insights_link, note) on public.os_content_results to authenticated;
grant all on public.os_content_results to service_role;

-- The subquery runs with the caller's RLS on os_campaign_items: you see results only for items you can see.
drop policy if exists os_content_results_read on public.os_content_results;
create policy os_content_results_read on public.os_content_results for select to authenticated
  using (exists (select 1 from public.os_campaign_items c where c.id = item_id));
drop policy if exists os_content_results_insert on public.os_content_results;
create policy os_content_results_insert on public.os_content_results for insert to authenticated
  with check (public.os_is_staff() and recorded_by = public.os_current_person() and exists (select 1 from public.os_campaign_items c where c.id = item_id));

-- The "Implement now" items this release delivers are marked done, only while still open or in progress (a founder's later edit wins).
update public.os_improvement_items
   set status = 'done', implemented_ref = 'Company OS work model release (Dec 2026)'
 where item_key in ('ops-01', 'ops-03', 'ops-09', 'gro-01', 'gro-02', 'gro-03', 'gro-06', 'gro-08', 'bus-01', 'bus-02', 'bus-03', 'mkt-01', 'mkt-02', 'mkt-06', 'ppl-01')
   and status in ('open', 'in_progress');
