-- Marketing consent (founder decision A-14, 13 Dec 2026). Optional and off by default: only users who tick the box at
-- sign-up, or switch it on in Settings, receive news and offers by email. Service emails (account, payments, applications)
-- do not depend on it. The trigger stamps when and where consent was given or withdrawn, whatever path changed it.
-- Additive: new nullable/defaulted columns and one trigger; no existing row changes (everyone starts at "no").
-- Rollback: drop trigger users_marketing_consent on public.users; drop function public.users_marketing_consent();
--           alter table public.users drop column marketing_opt_in, drop column marketing_opt_in_at,
--             drop column marketing_opt_out_at, drop column marketing_consent_source;

alter table public.users add column if not exists marketing_opt_in boolean not null default false;
alter table public.users add column if not exists marketing_opt_in_at timestamptz;
alter table public.users add column if not exists marketing_opt_out_at timestamptz;
alter table public.users add column if not exists marketing_consent_source text;

do $$ begin
  alter table public.users add constraint users_marketing_consent_source_check
    check (marketing_consent_source is null or marketing_consent_source in ('signup', 'google_signup', 'settings', 'unsubscribe_link'));
exception when duplicate_object then null; end $$;

create or replace function public.users_marketing_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare meta text;
begin
  if tg_op = 'INSERT' then
    -- Email sign-up passes the unticked-by-default checkbox as user metadata.
    select u.raw_user_meta_data ->> 'marketing_opt_in' into meta from auth.users u where u.id = new.id;
    if meta = 'true' then
      new.marketing_opt_in := true;
      new.marketing_opt_in_at := now();
      new.marketing_opt_out_at := null;
      new.marketing_consent_source := 'signup';
    elsif not new.marketing_opt_in then
      new.marketing_opt_in_at := null;
      new.marketing_consent_source := null;
    else
      new.marketing_opt_in_at := coalesce(new.marketing_opt_in_at, now());
      new.marketing_consent_source := coalesce(new.marketing_consent_source, 'signup');
    end if;
    return new;
  end if;
  if new.marketing_opt_in is distinct from old.marketing_opt_in then
    if new.marketing_opt_in then
      new.marketing_opt_in_at := now();
      new.marketing_opt_out_at := null;
    else
      new.marketing_opt_out_at := now();
    end if;
    -- Keep the source the caller gave; default to Settings.
    if new.marketing_consent_source is not distinct from old.marketing_consent_source then
      new.marketing_consent_source := 'settings';
    end if;
  else
    -- Timestamps can't be edited without a real change.
    new.marketing_opt_in_at := old.marketing_opt_in_at;
    new.marketing_opt_out_at := old.marketing_opt_out_at;
    new.marketing_consent_source := old.marketing_consent_source;
  end if;
  return new;
end $$;

drop trigger if exists users_marketing_consent on public.users;
create trigger users_marketing_consent before insert or update on public.users
  for each row execute function public.users_marketing_consent();

comment on column public.users.marketing_opt_in is 'Agreed to receive news and offers by email (A-14). Off by default; service emails do not depend on it.';
