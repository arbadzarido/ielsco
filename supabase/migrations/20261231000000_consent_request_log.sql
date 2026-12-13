-- One-time marketing-consent request (founder decision A-14, approved 13 Dec 2026). Each account gets the notice at most
-- once: the log row is written before the send, keyed by user. No retries, no reminders. Server (service role) only.
-- Rollback: drop function public.consent_request_candidates(int); drop function public.consent_request_stats(); drop table public.consent_request_log;

create table if not exists public.consent_request_log (
  user_id     uuid primary key references public.users (id) on delete cascade,
  campaign    text not null default 'a14-optin-2026-12',
  status      text not null check (status in ('sending', 'sent', 'failed')),
  provider_id text,
  sent_at     timestamptz not null default now(),
  sent_by     text
);
alter table public.consent_request_log enable row level security;
revoke all on public.consent_request_log from anon, authenticated;

-- Eligible: confirmed email, not opted in, never sent, not an obvious test address. Random order so a small test batch
-- is a fair sample. Returns only what the email needs.
create or replace function public.consent_request_candidates(n int) returns table (user_id uuid, email text, first_name text)
language sql stable security definer set search_path = '' as $$
  select u.id, au.email::text, nullif(split_part(trim(coalesce(u.full_name, '')), ' ', 1), '')
  from public.users u
  join auth.users au on au.id = u.id
  where au.email_confirmed_at is not null
    and au.email is not null
    and coalesce(u.marketing_opt_in, false) = false
    and not exists (select 1 from public.consent_request_log l where l.user_id = u.id)
    and au.email !~* '(\+test|@example\.|\.test$|@mailinator\.|@ielsco\.com$)'
  order by random()
  limit greatest(0, least(n, 50))
$$;

create or replace function public.consent_request_stats() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'eligible', (select count(*) from public.users u join auth.users au on au.id = u.id
                 where au.email_confirmed_at is not null and not coalesce(u.marketing_opt_in, false)
                   and not exists (select 1 from public.consent_request_log l where l.user_id = u.id)
                   and au.email !~* '(\+test|@example\.|\.test$|@mailinator\.|@ielsco\.com$)'),
    'sent', (select count(*) from public.consent_request_log where status = 'sent'),
    'failed', (select count(*) from public.consent_request_log where status in ('failed', 'sending')),
    'first_sent_at', (select min(sent_at) from public.consent_request_log where status = 'sent'),
    'opted_in_after_notice', (select count(*) from public.users u join public.consent_request_log l on l.user_id = u.id
                              where u.marketing_opt_in and u.marketing_opt_in_at >= l.sent_at),
    'opted_in_total', (select count(*) from public.users where marketing_opt_in)
  )
$$;

revoke all on function public.consent_request_candidates(int) from public, anon, authenticated;
revoke all on function public.consent_request_stats() from public, anon, authenticated;
grant execute on function public.consent_request_candidates(int) to service_role;
grant execute on function public.consent_request_stats() to service_role;
