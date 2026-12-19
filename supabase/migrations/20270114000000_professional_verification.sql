-- International jobs: verification tiers (Phase 4, Company OS PRJ-0042).
--   confirmed       IELSco confirmed this intake's terms (salary, contract, costs) in writing with the partner. Needs verified_on.
--   partner_listed  Supplied by an active authorised recruitment partner; terms are subject to the partner's confirmation.
--   unverified      Not checked yet. Cannot be published.
-- Existing listings come from the partner brief (PT Ficotama Bina Trampil), so they start as partner_listed: nothing is
-- claimed as confirmed until staff record it. Additive; no rows are removed or unpublished.
alter table public.professional_opportunities
  add column if not exists verification text not null default 'unverified',
  add column if not exists verified_on date;
update public.professional_opportunities set verification = 'partner_listed'
  where verification = 'unverified' and publication = 'published';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'professional_opportunities_verification') then
    alter table public.professional_opportunities add constraint professional_opportunities_verification
      check (verification in ('confirmed', 'partner_listed', 'unverified'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'professional_opportunities_confirmed_date') then
    alter table public.professional_opportunities add constraint professional_opportunities_confirmed_date
      check (verification <> 'confirmed' or verified_on is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'professional_opportunities_publish_verified') then
    alter table public.professional_opportunities add constraint professional_opportunities_publish_verified
      check (publication <> 'published' or verification <> 'unverified');
  end if;
end $$;
