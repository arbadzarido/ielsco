-- os_current_person() sits under nearly every row-level check, and one task row's check
-- calls it twenty or more times. Each call re-reads the person, their Google identity and
-- their auth session, so for anyone who is not a founder a list of ~500 tasks ran past
-- the statement timeout and every task page showed "Something went wrong".
-- Remember the answer for the rest of the statement. The cache key is the request's JWT
-- claims plus the statement's start time, so a new request, a new statement or a
-- different token always runs the full check again.
create or replace function public.os_current_person()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key text := md5(coalesce(current_setting('request.jwt.claims', true), '') || '|' || statement_timestamp()::text);
  v_person text;
begin
  if current_setting('os.current_person_key', true) = v_key then
    return nullif(current_setting('os.current_person_val', true), '');
  end if;

  select p.id into v_person from public.os_people p
  where p.user_id = (select auth.uid())
    and p.status in ('onboarding', 'active')
    and p.google_account is not null
    and p.google_account = public.os_google_email(p.user_id)
    and exists (select 1 from public.os_person_companies c where c.person_id = p.id)
    and public.os_session_ok(p.sessions_revoked_at);

  perform set_config('os.current_person_val', coalesce(v_person, ''), true);
  perform set_config('os.current_person_key', v_key, true);
  return v_person;
end
$$;
