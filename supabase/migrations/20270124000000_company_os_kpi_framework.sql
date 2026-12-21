-- Company OS: three-level KPI framework (organisation, project, department) with period targets, role-based editing,
-- change history, snapshots, automatic IELSco values, and the weekly change update. Idempotent and additive: every
-- existing KPI (KPI-0001..0077), value, policy outcome for legacy KPIs and record is kept.
--
-- Who can do what (enforced here, not in the app):
--   Organisation and project KPIs : founders edit definitions, baselines and targets. Everyone who can see them views.
--   Department KPIs               : founders and the division's manager edit them. Other managers view only.
--   Legacy KPIs (tier is null)    : unchanged (os_is_manager_for, as before).
--   Actual values                 : founders, the KPI's update owner, and the manager of its responsible division.
--   Baseline or target changes    : need a written reason (os_kpi_update / os_kpi_set_target), kept in os_change_log.

-- ── 1. KPI columns ──────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.os_kpis add column if not exists kpi_key text;
alter table public.os_kpis add column if not exists tier text;
alter table public.os_kpis add column if not exists project_id text references public.os_projects (id) on delete set null;
alter table public.os_kpis add column if not exists responsible_division_id text references public.os_divisions (id) on delete set null;
alter table public.os_kpis add column if not exists update_owner_person_id text references public.os_people (id) on delete set null;
alter table public.os_kpis add column if not exists plan_year int;
alter table public.os_kpis add column if not exists kpi_group text;
alter table public.os_kpis add column if not exists measure text not null default 'level';
alter table public.os_kpis add column if not exists direction text not null default 'higher';
alter table public.os_kpis add column if not exists frequency text;
alter table public.os_kpis add column if not exists baseline_value numeric;
alter table public.os_kpis add column if not exists baseline_date date;
alter table public.os_kpis add column if not exists baseline_note text;
alter table public.os_kpis add column if not exists business_link text;
alter table public.os_kpis add column if not exists auto_source text;
alter table public.os_kpis add column if not exists archived boolean not null default false;
do $$ begin
  alter table public.os_kpis drop constraint if exists os_kpis_tier_check;
  alter table public.os_kpis add constraint os_kpis_tier_check check (tier is null or tier in ('organization', 'project', 'department'));
  alter table public.os_kpis drop constraint if exists os_kpis_measure_check;
  alter table public.os_kpis add constraint os_kpis_measure_check check (measure in ('level', 'flow', 'rate'));
  alter table public.os_kpis drop constraint if exists os_kpis_direction_check;
  alter table public.os_kpis add constraint os_kpis_direction_check check (direction in ('higher', 'lower'));
  alter table public.os_kpis drop constraint if exists os_kpis_tier_scope_check;
  alter table public.os_kpis add constraint os_kpis_tier_scope_check check (
    tier is null or tier = 'organization'
    or (tier = 'project' and project_id is not null)
    or (tier = 'department' and division_id is not null));
end $$;
-- os_kpis uses column-level grants: open the new columns the same way (RLS and the guard below still decide).
grant select (kpi_key, tier, project_id, responsible_division_id, update_owner_person_id, plan_year, kpi_group, measure, direction,
  frequency, baseline_value, baseline_date, baseline_note, business_link, auto_source, archived) on public.os_kpis to authenticated;
grant insert (kpi_key, tier, project_id, responsible_division_id, update_owner_person_id, plan_year, kpi_group, measure, direction,
  frequency, baseline_value, baseline_date, baseline_note, business_link) on public.os_kpis to authenticated;
grant update (name, definition, formula, unit, data_source, frequency, baseline_value, baseline_date, baseline_note, business_link,
  update_owner_person_id, responsible_division_id, direction, measure, archived) on public.os_kpis to authenticated;
create unique index if not exists os_kpis_kpi_key on public.os_kpis (kpi_key) where kpi_key is not null;
create index if not exists os_kpis_tier_idx on public.os_kpis (tier, project_id, division_id);

-- ── 2. Who may manage a KPI ─────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.os_kpi_can_manage(p_tier text, p_company text, p_division text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when public.os_current_person() is null then false
    when public.os_is_founder() then true
    when p_tier in ('organization', 'project') then false
    when p_tier = 'department' then p_division is not null and public.os_manages_division(p_division)
    else public.os_is_manager_for(p_company, p_division)
  end
$$;
revoke all on function public.os_kpi_can_manage(text, text, text) from public, anon;
grant execute on function public.os_kpi_can_manage(text, text, text) to authenticated;

create or replace function public.os_kpi_can_log(p_kpi text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select case
      when public.os_current_person() is null or not public.os_is_staff() then false
      when public.os_is_founder() then true
      when k.tier is null then public.os_is_manager_for(k.company_code, k.division_id) or k.owner_person_id = public.os_current_person()
                              or (k.division_id is not null and public.os_in_division(k.division_id))
      else k.update_owner_person_id = public.os_current_person()
           or public.os_manages_division(coalesce(k.responsible_division_id, k.division_id))
    end from public.os_kpis k where k.id = p_kpi), false)
$$;
revoke all on function public.os_kpi_can_log(text) from public, anon;
grant execute on function public.os_kpi_can_log(text) to authenticated;

drop policy if exists os_kpis_insert on public.os_kpis;
create policy os_kpis_insert on public.os_kpis for insert to authenticated
  with check (public.os_kpi_can_manage(tier, company_code, division_id) and public.os_can_create(company_code, division_id, sensitivity));
drop policy if exists os_kpis_update on public.os_kpis;
create policy os_kpis_update on public.os_kpis for update to authenticated
  using (public.os_kpi_can_manage(tier, company_code, division_id))
  with check (public.os_kpi_can_manage(tier, company_code, division_id));

drop policy if exists os_kpi_values_insert on public.os_kpi_values;
create policy os_kpi_values_insert on public.os_kpi_values for insert to authenticated with check (public.os_kpi_can_log(kpi_id));
drop policy if exists os_kpi_values_update on public.os_kpi_values;
create policy os_kpi_values_update on public.os_kpi_values for update to authenticated
  using (recorded_by = public.os_current_person() or public.os_kpi_can_log(kpi_id))
  with check (recorded_by = public.os_current_person() or public.os_kpi_can_log(kpi_id));

-- Values: who logged them is set by the server; the evidence note is kept.
alter table public.os_kpi_values add column if not exists note text;
grant select (note), insert (note), update (note) on public.os_kpi_values to authenticated;
create or replace function public.os_kpi_values_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id is null then new.id := public.os_next_id('LOG'); end if;
  if not public.os_caller_is_privileged() then
    new.recorded_by := public.os_current_person();
    new.recorded_at := now();
  end if;
  return new;
end $$;
drop trigger if exists os_kpi_values_stamp on public.os_kpi_values;
create trigger os_kpi_values_stamp before insert or update on public.os_kpi_values for each row execute function public.os_kpi_values_stamp();

-- Guard: a non-founder never moves a KPI between levels, divisions or projects, and a tiered KPI's baseline or target
-- changes only with a reason.
create or replace function public.os_kpis_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if public.os_caller_is_privileged() then return new; end if;
  if not public.os_is_founder() then
    if tg_op = 'INSERT' and new.tier in ('organization', 'project') then
      raise exception 'Only founders create organisation and project KPIs' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and (new.tier is distinct from old.tier or new.division_id is distinct from old.division_id
        or new.project_id is distinct from old.project_id or new.company_code is distinct from old.company_code
        or new.kpi_key is distinct from old.kpi_key or new.responsible_division_id is distinct from old.responsible_division_id
        or new.sensitivity is distinct from old.sensitivity) then
      raise exception 'Only founders move a KPI to another level, division or project' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.tier is not null
     and (new.baseline_value is distinct from old.baseline_value or new.baseline is distinct from old.baseline
          or new.target_value is distinct from old.target_value)
     and length(coalesce(current_setting('os.change_reason', true), '')) < 3 then
    raise exception 'Say why the baseline or target changes' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists os_kpis_guard on public.os_kpis;
create trigger os_kpis_guard before insert or update on public.os_kpis for each row execute function public.os_kpis_guard();

-- ── 3. Period targets (year, quarter, month) ────────────────────────────────────────────────────────────────────────
create table if not exists public.os_kpi_targets (
  id             bigint generated always as identity primary key,
  kpi_id         text not null references public.os_kpis (id) on delete cascade,
  period_type    text not null check (period_type in ('year', 'quarter', 'month')),
  period_label   text not null check (period_label ~ '^[0-9]{4}(-Q[1-4]|-[0-9]{2})?$'),
  period_start   date not null,
  period_end     date not null check (period_end >= period_start),
  target_value   numeric,
  forecast_value numeric,
  target_basis   text not null default 'Proposed' check (target_basis in ('Founder target', 'Approved', 'Proposed', 'Manager-set', 'Derived')),
  note           text check (note is null or length(note) <= 1000),
  set_by         text,
  set_at         timestamptz not null default now(),
  unique (kpi_id, period_label)
);
create index if not exists os_kpi_targets_period on public.os_kpi_targets (period_start, period_end);
alter table public.os_kpi_targets enable row level security;
revoke all on public.os_kpi_targets from anon, authenticated;
grant select on public.os_kpi_targets to authenticated;
grant all on public.os_kpi_targets to service_role;
drop policy if exists os_kpi_targets_read on public.os_kpi_targets;
create policy os_kpi_targets_read on public.os_kpi_targets for select to authenticated using (public.os_can_view_entity('kpi', kpi_id));

create or replace function public.os_kpi_targets_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.os_caller_is_privileged() then new.set_by := public.os_current_person(); new.set_at := now(); end if;
  return new;
end $$;
drop trigger if exists os_kpi_targets_stamp on public.os_kpi_targets;
create trigger os_kpi_targets_stamp before insert or update on public.os_kpi_targets for each row execute function public.os_kpi_targets_stamp();

-- Change history on targets and values (the generic trigger from 20270110000000).
do $$ begin
  drop trigger if exists os_track_changes on public.os_kpi_targets;
  create trigger os_track_changes after insert or update or delete on public.os_kpi_targets for each row execute function public.os_track_changes('id');
  drop trigger if exists os_track_changes on public.os_kpi_values;
  create trigger os_track_changes after insert or update or delete on public.os_kpi_values for each row execute function public.os_track_changes('id');
end $$;

-- Set one period's target (and optionally the forecast). The only write path for people; a reason is required.
create or replace function public.os_kpi_set_target(p_kpi text, p_period text, p_target numeric, p_forecast numeric default null,
                                                    p_reason text default null, p_basis text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare k public.os_kpis; ptype text; ps date; pe date; y int; tid bigint; basis text;
begin
  select * into k from public.os_kpis where id = p_kpi;
  if k.id is null then raise exception 'KPI not found' using errcode = 'P0002'; end if;
  if not public.os_kpi_can_manage(k.tier, k.company_code, k.division_id) then
    if k.tier in ('organization', 'project') then
      raise exception 'Only founders change organisation and project targets' using errcode = '42501';
    end if;
    raise exception 'Only the division''s manager or a founder changes this target' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why the target changes' using errcode = '22023'; end if;
  if p_period ~ '^[0-9]{4}$' then ptype := 'year'; y := p_period::int; ps := make_date(y, 1, 1); pe := make_date(y, 12, 31);
  elsif p_period ~ '^[0-9]{4}-Q[1-4]$' then ptype := 'quarter'; y := left(p_period, 4)::int;
    ps := make_date(y, (right(p_period, 1)::int - 1) * 3 + 1, 1); pe := (ps + interval '3 months' - interval '1 day')::date;
  elsif p_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then ptype := 'month'; ps := (p_period || '-01')::date; pe := (ps + interval '1 month' - interval '1 day')::date;
  else raise exception 'Period must look like 2027, 2027-Q1 or 2027-01' using errcode = '22023'; end if;
  basis := coalesce(nullif(p_basis, ''), case when public.os_is_founder() then 'Approved' else 'Manager-set' end);
  if not public.os_is_founder() and basis in ('Founder target', 'Approved') then basis := 'Manager-set'; end if;
  perform set_config('os.change_reason', left(trim(p_reason), 500), true);
  insert into public.os_kpi_targets (kpi_id, period_type, period_label, period_start, period_end, target_value, forecast_value, target_basis, note)
  values (k.id, ptype, p_period, ps, pe, p_target, p_forecast, basis, left(trim(p_reason), 1000))
  on conflict (kpi_id, period_label) do update
    set target_value = excluded.target_value,
        forecast_value = coalesce(excluded.forecast_value, public.os_kpi_targets.forecast_value),
        target_basis = excluded.target_basis, note = excluded.note
  returning id into tid;
  if ptype = 'year' then
    update public.os_kpis set target_value = p_target, target_status = case when basis in ('Approved', 'Founder target') then 'Approved' else 'Proposed — awaiting approval' end
    where id = k.id and target_value is distinct from p_target;
  end if;
  perform public.os_change_item_capture('kpi_target', 'kpi', k.id,
    'Target change: ' || k.name || ' (' || p_period || ')',
    'Target set to ' || coalesce(p_target::text, 'none') || '.', trim(p_reason), coalesce(k.responsible_division_id, k.division_id));
  return tid;
end $$;
revoke all on function public.os_kpi_set_target(text, text, numeric, numeric, text, text) from public, anon;
grant execute on function public.os_kpi_set_target(text, text, numeric, numeric, text, text) to authenticated;

-- Edit a KPI's definition fields with a reason. Only listed fields; RLS and the guard still apply (security invoker).
create or replace function public.os_kpi_update(p_kpi text, p_patch jsonb, p_reason text) returns void
language plpgsql security invoker set search_path = '' as $$
declare allowed text[] := array['name', 'definition', 'formula', 'unit', 'data_source', 'frequency', 'baseline', 'baseline_value', 'baseline_date',
  'baseline_note', 'notes', 'business_link', 'green_threshold', 'amber_threshold', 'red_threshold', 'action_when_missed', 'update_owner_person_id',
  'responsible_division_id', 'direction', 'measure', 'target_status', 'archived'];
  k text; sets text := ''; n int;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why you are changing this KPI' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not (k = any (allowed)) then raise exception 'The field % can''t be changed here', k using errcode = '22023'; end if;
    sets := sets || case when sets = '' then '' else ', ' end || format('%I = (jsonb_populate_record(null::public.os_kpis, $1)).%I', k, k);
  end loop;
  if sets = '' then return; end if;
  perform set_config('os.change_reason', left(trim(p_reason), 500), true);
  execute format('update public.os_kpis set %s where id = $2', sets) using p_patch, p_kpi;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'KPI not found, or you can''t edit it' using errcode = '42501'; end if;
end $$;
revoke all on function public.os_kpi_update(text, jsonb, text) from public, anon;
grant execute on function public.os_kpi_update(text, jsonb, text) to authenticated;

-- ── 4. Monthly snapshots ────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_kpi_snapshots (
  id            bigint generated always as identity primary key,
  kpi_id        text not null references public.os_kpis (id) on delete cascade,
  month         date not null check (extract(day from month) = 1),
  actual        numeric,
  target        numeric,
  forecast      numeric,
  progress_pct  numeric,
  status        text,
  taken_by      text,
  taken_at      timestamptz not null default now(),
  unique (kpi_id, month)
);
alter table public.os_kpi_snapshots enable row level security;
revoke all on public.os_kpi_snapshots from anon, authenticated;
grant select on public.os_kpi_snapshots to authenticated;
grant all on public.os_kpi_snapshots to service_role;
drop policy if exists os_kpi_snapshots_read on public.os_kpi_snapshots;
create policy os_kpi_snapshots_read on public.os_kpi_snapshots for select to authenticated using (public.os_can_view_entity('kpi', kpi_id));

-- Freeze one month for every tiered KPI: the actual (latest value in the month for levels and rates, the month's sum for
-- flows), the month's target (or the quarter's, or the year's), progress and status. Re-running replaces that month.
create or replace function public.os_kpi_take_snapshot(p_month date) returns int
language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', p_month)::date; me date := (date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date; n int;
begin
  if not (public.os_caller_is_privileged() or public.os_is_founder()) then raise exception 'Founders only' using errcode = '42501'; end if;
  with base as (
    select k.id, k.measure, k.direction,
      case when k.measure = 'flow' then (select sum(v.value) from public.os_kpi_values v where v.kpi_id = k.id and v.period_end between m and me)
           else (select v.value from public.os_kpi_values v where v.kpi_id = k.id and v.period_end <= me order by v.period_end desc, v.recorded_at desc limit 1) end actual,
      coalesce((select t.target_value from public.os_kpi_targets t where t.kpi_id = k.id and t.period_type = 'month' and t.period_start = m),
               case when k.measure <> 'flow' then (select t.target_value from public.os_kpi_targets t where t.kpi_id = k.id and t.period_type = 'quarter' and me between t.period_start and t.period_end) end,
               case when k.measure <> 'flow' then (select t.target_value from public.os_kpi_targets t where t.kpi_id = k.id and t.period_type = 'year' and me between t.period_start and t.period_end) end) target,
      (select t.forecast_value from public.os_kpi_targets t where t.kpi_id = k.id and t.period_type = 'month' and t.period_start = m) forecast
    from public.os_kpis k where k.tier is not null and not k.archived
  ), scored as (
    select *, case when actual is null or target is null or target = 0 then null
                   when direction = 'lower' then round(100 * target / nullif(actual, 0), 1)
                   else round(100 * actual / target, 1) end pct from base
  )
  insert into public.os_kpi_snapshots (kpi_id, month, actual, target, forecast, progress_pct, status, taken_by)
  select id, m, actual, target, forecast, pct,
         case when actual is null then 'No data' when target is null then 'No target' when pct >= 90 then 'On track' when pct >= 70 then 'At risk' else 'Off track' end,
         public.os_current_person()
  from scored
  on conflict (kpi_id, month) do update set actual = excluded.actual, target = excluded.target, forecast = excluded.forecast,
    progress_pct = excluded.progress_pct, status = excluded.status, taken_by = excluded.taken_by, taken_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.os_kpi_take_snapshot(date) from public, anon;
grant execute on function public.os_kpi_take_snapshot(date) to authenticated;

-- ── 5. Automatic values for IELSco-side KPIs (counts only, from production tables) ────────────────────────────────
-- auto_source keys: iel_registered_users, iel_new_users, iel_signins_30d, iel_marketing_optins, gif_applications_submitted,
-- gif_paid_delegates, os_overdue_tasks, os_ontime_completion_30d. Elco lives in its own database: entered by hand.
create or replace function public.os_kpi_autofill(p_period_end date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare d date := coalesce(p_period_end, (now() at time zone 'Asia/Jakarta')::date); k record; val numeric; n int := 0; lbl text;
        excl text := '(@ielsco\.com|@elcoai\.com|test|example\.|\+)';
begin
  if not (public.os_caller_is_privileged() or public.os_is_founder()) then raise exception 'Founders only' using errcode = '42501'; end if;
  for k in select id, auto_source, measure from public.os_kpis where auto_source is not null and not archived loop
    val := null;
    begin
      case k.auto_source
        when 'iel_registered_users' then
          select count(*) into val from auth.users u where u.created_at < d + 1 and coalesce(u.email, '') !~* excl;
        when 'iel_new_users' then
          select count(*) into val from auth.users u where u.created_at >= date_trunc('month', d) and u.created_at < d + 1 and coalesce(u.email, '') !~* excl;
        when 'iel_signins_30d' then
          select count(*) into val from auth.users u where u.last_sign_in_at >= d + 1 - interval '30 days' and u.last_sign_in_at < d + 1 and coalesce(u.email, '') !~* excl;
        when 'iel_marketing_optins' then
          execute 'select count(*) from public.users where marketing_consent is true' into val;
        when 'gif_applications_submitted' then
          execute $q$select count(*) from gif.applications where cohort_id = 'summer-2027' and status not in ('draft', 'withdrawn')$q$ into val;
        when 'gif_paid_delegates' then
          execute $q$select count(*) from gif.applications where cohort_id = 'summer-2027' and status = 'confirmed_participant'$q$ into val;
        when 'os_overdue_tasks' then
          select count(*) into val from public.os_tasks t where t.status not in ('Done', 'Cancelled') and t.due_date < d;
        when 'os_ontime_completion_30d' then
          select round(100.0 * count(*) filter (where t.completed_at::date <= t.due_date) / nullif(count(*), 0), 1) into val
          from public.os_tasks t where t.status = 'Done' and t.due_date is not null and t.completed_at >= d - 30 and t.completed_at < d + 1;
        else val := null;
      end case;
    exception when others then val := null;           -- a missing table or column never blocks the other KPIs
    end;
    if val is null then continue; end if;
    lbl := case when k.measure = 'flow' then to_char(d, 'YYYY-MM') else to_char(d, 'YYYY-MM-DD') end;
    insert into public.os_kpi_values (id, kpi_id, period_label, period_end, value, value_basis)
    values (public.os_next_id('LOG'), k.id, lbl, d, val, 'Automatic count from production (os_kpi_autofill)')
    on conflict (kpi_id, period_label) do update set value = excluded.value, period_end = excluded.period_end, value_basis = excluded.value_basis;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.os_kpi_autofill(date) from public, anon;
grant execute on function public.os_kpi_autofill(date) to authenticated;

-- ── 6. Scoreboard: one row per tiered KPI with the numbers the dashboard needs (security invoker: RLS applies) ──────
create or replace view public.os_kpi_scoreboard with (security_invoker = true) as
with today as (select (now() at time zone 'Asia/Jakarta')::date d)
select k.id, k.kpi_key, k.tier, k.company_code, k.project_id, k.division_id, k.responsible_division_id, k.update_owner_person_id,
       k.name, k.kpi_group, k.unit, k.measure, k.direction, k.frequency, k.data_source, k.sensitivity, k.baseline, k.baseline_value,
       k.baseline_date, k.target_status, k.plan_year, k.auto_source,
       (select v.value from public.os_kpi_values v where v.kpi_id = k.id order by v.period_end desc, v.recorded_at desc limit 1) latest_value,
       (select v.period_end from public.os_kpi_values v where v.kpi_id = k.id order by v.period_end desc, v.recorded_at desc limit 1) latest_period_end,
       (select sum(v.value) from public.os_kpi_values v, today where v.kpi_id = k.id and v.period_end between date_trunc('year', today.d)::date and today.d) ytd_value,
       (select sum(v.value) from public.os_kpi_values v, today where v.kpi_id = k.id and v.period_end between date_trunc('quarter', today.d)::date and today.d) qtd_value,
       (select t.target_value from public.os_kpi_targets t, today where t.kpi_id = k.id and t.period_type = 'year' and today.d between t.period_start and t.period_end) year_target,
       (select t.forecast_value from public.os_kpi_targets t, today where t.kpi_id = k.id and t.period_type = 'year' and today.d between t.period_start and t.period_end) year_forecast,
       (select t.target_value from public.os_kpi_targets t, today where t.kpi_id = k.id and t.period_type = 'quarter' and today.d between t.period_start and t.period_end) quarter_target,
       (select t.target_value from public.os_kpi_targets t, today where t.kpi_id = k.id and t.period_type = 'month' and today.d between t.period_start and t.period_end) month_target,
       (select count(*) from public.os_kpi_targets t where t.kpi_id = k.id) target_count
from public.os_kpis k
where k.tier is not null and not k.archived;
grant select on public.os_kpi_scoreboard to authenticated;

-- ── 7. Weekly change update ─────────────────────────────────────────────────────────────────────────────────────────
-- One record per change that people need to know about. Drafts are collected all week (some automatically: KPI target
-- changes, new decisions); a founder reviews and publishes the week once. Publishing posts one announcement and sends
-- each affected person one notification for the week, never one per change.
create table if not exists public.os_change_items (
  id               text primary key check (id ~ '^CHG-[0-9]{4,}$'),
  week_of          date not null check (extract(isodow from week_of) = 1),
  kind             text not null check (kind in ('decision', 'strategy', 'project', 'assignment', 'priority', 'kpi_target', 'timeline', 'responsibility', 'operations')),
  title            text not null check (length(trim(title)) between 3 and 200),
  what_changed     text not null check (length(what_changed) <= 3000),
  why              text check (why is null or length(why) <= 2000),
  who_affected     text check (who_affected is null or length(who_affected) <= 500),
  divisions        text[] not null default '{}',
  audience         text not null default 'managers' check (audience in ('managers', 'everyone')),
  action_required  text check (action_required is null or length(action_required) <= 2000),
  effective_on     date,
  links            jsonb not null default '[]'::jsonb,
  related_type     text,
  related_id       text,
  status           text not null default 'draft' check (status in ('draft', 'published', 'withdrawn')),
  source           text not null default 'manual' check (source in ('manual', 'auto')),
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  published_at     timestamptz,
  published_by     text
);
create index if not exists os_change_items_week on public.os_change_items (week_of desc, status);
create unique index if not exists os_change_items_auto on public.os_change_items (week_of, related_type, related_id, kind) where source = 'auto' and status = 'draft';
alter table public.os_change_items enable row level security;
revoke all on public.os_change_items from anon, authenticated;
grant select, insert, update on public.os_change_items to authenticated;
grant all on public.os_change_items to service_role;
drop policy if exists os_change_items_read on public.os_change_items;
create policy os_change_items_read on public.os_change_items for select to authenticated using (
  public.os_is_founder()
  or (status = 'published' and public.os_is_staff() and (audience = 'everyone' or public.os_is_leadership()))
  or (public.os_is_org_manager() and created_by = public.os_current_person()));
drop policy if exists os_change_items_insert on public.os_change_items;
create policy os_change_items_insert on public.os_change_items for insert to authenticated with check (
  status = 'draft' and (public.os_is_founder() or public.os_is_org_manager()));
drop policy if exists os_change_items_update on public.os_change_items;
create policy os_change_items_update on public.os_change_items for update to authenticated
  using (public.os_is_founder() or (status = 'draft' and created_by = public.os_current_person()))
  with check (public.os_is_founder() or (status = 'draft' and created_by = public.os_current_person()));

create or replace function public.os_change_items_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if new.id is null then new.id := public.os_next_id('CHG'); end if;
    if not public.os_caller_is_privileged() then new.created_by := public.os_current_person(); end if;
  end if;
  if not public.os_caller_is_privileged() and not public.os_is_founder() then
    if new.status <> 'draft' then raise exception 'Only founders publish the weekly update' using errcode = '42501'; end if;
  end if;
  return new;
end $$;
drop trigger if exists os_change_items_stamp on public.os_change_items;
create trigger os_change_items_stamp before insert or update on public.os_change_items for each row execute function public.os_change_items_stamp();
do $$ begin
  drop trigger if exists os_track_changes on public.os_change_items;
  create trigger os_track_changes after insert or update or delete on public.os_change_items for each row execute function public.os_track_changes('id');
end $$;

-- The Monday of the week a date falls in (Jakarta time).
create or replace function public.os_week_of(p_at timestamptz default now()) returns date
language sql stable set search_path = '' as $$
  select (date_trunc('week', (p_at at time zone 'Asia/Jakarta')))::date
$$;
grant execute on function public.os_week_of(timestamptz) to authenticated;

-- Auto-capture a draft for this week (deduplicated per record and kind). Never publishes, never notifies.
create or replace function public.os_change_item_capture(p_kind text, p_type text, p_id text, p_title text, p_what text, p_why text, p_division text)
returns void language plpgsql security definer set search_path = '' as $$
declare w date := public.os_week_of();
begin
  update public.os_change_items set title = left(p_title, 200), what_changed = left(p_what, 3000), why = left(p_why, 2000), updated_at = now()
  where week_of = w and related_type = p_type and related_id = p_id and kind = p_kind and source = 'auto' and status = 'draft';
  if found then return; end if;
  insert into public.os_change_items (id, week_of, kind, title, what_changed, why, divisions, audience, related_type, related_id, status, source, created_by)
  values (public.os_next_id('CHG'), w, p_kind, left(p_title, 200), left(p_what, 3000), left(p_why, 2000),
          case when p_division is null then '{}'::text[] else array[p_division] end, 'managers', p_type, p_id, 'draft', 'auto', public.os_current_person());
end $$;
revoke all on function public.os_change_item_capture(text, text, text, text, text, text, text) from public, anon, authenticated;

-- New decisions become drafts for the week's update.
create or replace function public.os_decisions_capture() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sensitivity = 'Internal' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    perform public.os_change_item_capture('decision', 'decision', new.id, left('Decision ' || new.id || ' (' || new.status || '): ' || new.decision, 200),
      left(new.decision, 3000), new.rationale, new.division_id);
  end if;
  return new;
end $$;
drop trigger if exists os_decisions_capture on public.os_decisions;
create trigger os_decisions_capture after insert or update on public.os_decisions for each row execute function public.os_decisions_capture();

-- Notification kind and entity type for the weekly update.
do $$ begin
  alter table public.os_notifications drop constraint if exists os_notifications_kind_check;
  alter table public.os_notifications add constraint os_notifications_kind_check check (kind = any (array['access_decided', 'access_requested',
    'candidate_assigned', 'candidate_new', 'comment_reply', 'event_cancelled', 'event_invited', 'event_rescheduled', 'finance_update',
    'interview_availability', 'interview_published', 'legal_reminder', 'legal_update', 'meeting_update', 'mention', 'request_approval',
    'request_new', 'request_update', 'review_decided', 'review_overdue', 'review_requested', 'scorecard', 'submission_new',
    'submission_reviewed', 'task_assigned', 'task_due_changed', 'tracked', 'weekly_update']));
  alter table public.os_notifications drop constraint if exists os_notifications_entity_type_check;
  alter table public.os_notifications add constraint os_notifications_entity_type_check check (entity_type = any (array['event', 'task',
    'candidate', 'access_request', 'request', 'transaction', 'budget', 'letter', 'agreement', 'compliance', 'project', 'document',
    'partnership', 'decision', 'meeting', 'campaign', 'objective', 'kpi', 'product', 'timeline', 'campaign_plan', 'interview_slot',
    'recruitment', 'scorecard', 'update']));
end $$;

-- Publish a week: every draft of that week (or only the ids given) becomes published; one pinned announcement for the
-- week; one notification per person: managers of an affected division (all managers when no division is named), and
-- every staff member when an item is for everyone.
create or replace function public.os_weekly_update_publish(p_week date, p_ids text[] default null) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := public.os_current_person(); n int; v_body text; ann text; v_title text; r record; everyone boolean; divs text[];
begin
  if not public.os_is_founder() then raise exception 'Only founders publish the weekly update' using errcode = '42501'; end if;
  if extract(isodow from p_week) <> 1 then raise exception 'Give the Monday of the week' using errcode = '22023'; end if;
  update public.os_change_items set status = 'published', published_at = now(), published_by = me
  where week_of = p_week and status = 'draft' and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  if n = 0 then return 0; end if;
  select bool_or(audience = 'everyone'), array_agg(distinct d) filter (where d is not null)
    into everyone, divs from public.os_change_items left join lateral unnest(divisions) d on true
    where week_of = p_week and status = 'published';
  v_title := 'Weekly update · week of ' || to_char(p_week, 'DD Mon YYYY');
  select string_agg('• ' || i.title || coalesce(' — Action: ' || i.action_required, ''), E'\n' order by i.kind, i.id) into v_body
  from public.os_change_items i where i.week_of = p_week and i.status = 'published';
  v_body := left(v_body || E'\n\nRead what changed, why, who is affected and what to do: os.ielsco.com/os/updates?week=' || p_week, 10000);
  select a.id into ann from public.os_announcements a where a.title = v_title limit 1;
  if ann is null then
    insert into public.os_announcements (id, company_code, division_id, title, body, pinned, sensitivity, created_by, expires_at)
    values (public.os_next_id('ANN'), 'HQ', null, v_title, v_body, false, 'Internal', me, (p_week + 14)::timestamptz) returning id into ann;
  else
    update public.os_announcements set body = v_body, updated_at = now() where id = ann;
  end if;
  for r in
    select p.id from public.os_people p
    where p.status in ('active', 'onboarding') and p.org_role in ('founder', 'manager', 'member')
      and (coalesce(everyone, false)
           or (p.org_role in ('founder', 'manager') and (divs is null or exists (
                 select 1 from public.os_person_divisions pd where pd.person_id = p.id and pd.division_id = any (divs))
               or exists (select 1 from public.os_change_items i where i.week_of = p_week and i.status = 'published' and cardinality(i.divisions) = 0))))
  loop
    perform public.os_notify(r.id, 'weekly_update', 'update', p_week::text, v_title, 'What changed this week and what to do. Open the weekly update.',
                             'weekly:' || p_week || ':' || r.id);
  end loop;
  return n;
end $$;
revoke all on function public.os_weekly_update_publish(date, text[]) from public, anon;
grant execute on function public.os_weekly_update_publish(date, text[]) to authenticated;

-- ── 8. Member names: keep them tidy without damaging legitimate capitalisation ─────────────────────────────────────
-- Collapse repeated spaces always; title-case only a name typed entirely in upper or lower case. Mixed case (McDonald,
-- van der Berg, Fatimah HI) is kept exactly as written. Identifiers, emails and relationships are never touched.
create or replace function public.os_tidy_person_name(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p is null then null
    when btrim(regexp_replace(p, '\s+', ' ', 'g')) = upper(btrim(regexp_replace(p, '\s+', ' ', 'g')))
      or btrim(regexp_replace(p, '\s+', ' ', 'g')) = lower(btrim(regexp_replace(p, '\s+', ' ', 'g')))
      then initcap(lower(btrim(regexp_replace(p, '\s+', ' ', 'g'))))
    else btrim(regexp_replace(p, '\s+', ' ', 'g'))
  end
$$;
grant execute on function public.os_tidy_person_name(text) to authenticated;

create or replace function public.os_people_tidy_name() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.full_name := public.os_tidy_person_name(new.full_name);
  return new;
end $$;
drop trigger if exists os_people_tidy_name on public.os_people;
create trigger os_people_tidy_name before insert or update of full_name on public.os_people for each row execute function public.os_people_tidy_name();

-- ── 9. Step Up: Global Internship on the project dashboards (aggregate counts only, as for the other projects) ──────────
create or replace function public.os_portfolio_live_stats(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb := '{}'::jsonb; j jsonb; pid text;
begin
  if public.os_current_person() is null or not public.os_is_staff() then return null; end if;
  if p_key = 'gif' then
    select id into pid from public.os_projects where portfolio_key = 'gif';
    return coalesce(public.os_programme_live_stats(pid), jsonb_build_object('available', false));
  elsif p_key = 'circle' then
    if to_regclass('public.event_registrations') is not null then
      select coalesce(jsonb_object_agg(event_id, jsonb_build_object('registered', n, 'attended', a)), '{}'::jsonb) into j
      from (select event_id, count(*) n, count(*) filter (where attended) a from public.event_registrations where event_id like 'circle%' group by 1) x;
      out := out || jsonb_build_object('cohort_registrations', j);
    end if;
    if to_regclass('public.circle_session_checkins') is not null then
      select coalesce(jsonb_agg(jsonb_build_object('session', s, 'checkins', n) order by s desc), '[]'::jsonb) into j
      from (select session_start s, count(*) n from public.circle_session_checkins group by 1 order by 1 desc limit 12) x;
      out := out || jsonb_build_object('recent_sessions', j);
      select count(distinct user_id) into j from public.circle_session_checkins where session_start > now() - interval '30 days';
      out := out || jsonb_build_object('active_members_30d', j);
    end if;
    if to_regclass('public.circles') is not null and to_regclass('public.circle_members') is not null then
      select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'members', (select count(*) from public.circle_members m where m.circle_id = c.id)) order by c.sort), '[]'::jsonb)
        into j from public.circles c where c.status = 'active';
      out := out || jsonb_build_object('circles', j);
    end if;
  elsif p_key = 'course' then
    if to_regclass('public.course_memberships') is not null then
      select coalesce(jsonb_object_agg(product, n), '{}'::jsonb) into j
      from (select product, count(*) n from public.course_memberships where status = 'active' and period_end > now() group by 1) x;
      out := out || jsonb_build_object('active_memberships', j);
    end if;
    if to_regclass('public.course_cohorts') is not null then
      select coalesce(jsonb_agg(jsonb_build_object('product', product, 'name', name, 'status', status, 'capacity', capacity, 'starts_on', starts_on,
               'members', (select count(*) from public.course_memberships m where m.cohort_id = c.id and m.status = 'active' and m.period_end > now()))
               order by starts_on nulls last), '[]'::jsonb) into j from public.course_cohorts c where status <> 'closed';
      out := out || jsonb_build_object('cohorts', j);
    end if;
    if to_regclass('public.course_waitlist') is not null then
      select coalesce(jsonb_object_agg(product, n), '{}'::jsonb) into j
      from (select product, count(*) n from public.course_waitlist where status = 'waiting' group by 1) x;
      out := out || jsonb_build_object('waitlist', j);
    end if;
    if to_regclass('public.course_payment_orders') is not null then
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into j
      from (select status, count(*) n from public.course_payment_orders where environment = 'production' group by 1) x;
      out := out || jsonb_build_object('orders_by_status', j);
    end if;
    if to_regclass('public.tutoring_enrolments') is not null then
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into j
      from (select status, count(*) n from public.tutoring_enrolments group by 1) x;
      out := out || jsonb_build_object('one_enrolments', j);
    end if;
  elsif p_key = 'elco' then
    if to_regclass('public.elco_account_links') is not null then
      select count(*) into j from public.elco_account_links where revoked_at is null;
      out := out || jsonb_build_object('linked_accounts', j);
    end if;
    if to_regclass('public.elco_benefit_grants') is not null then
      select coalesce(jsonb_object_agg(tier, n), '{}'::jsonb) into j
      from (select tier, count(*) n from public.elco_benefit_grants where status = 'active' and (ends_at is null or ends_at > now()) group by 1) x;
      out := out || jsonb_build_object('active_benefits_by_tier', j);
    end if;
  elsif p_key = 'stepup' then
    if to_regclass('public.stepup_cohorts') is not null then
      select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'status', c.status, 'starts_on', c.starts_on, 'capacity', c.capacity,
               'registrations', (select count(*) from public.stepup_registrations r where r.cohort_id = c.id and r.status not in ('draft', 'withdrawn', 'cancelled')),
               'paid', (select count(*) from public.stepup_registrations r where r.cohort_id = c.id and r.status in ('paid', 'completed')))
               order by c.starts_on), '[]'::jsonb) into j from public.stepup_cohorts c where c.status <> 'cancelled';
      out := out || jsonb_build_object('cohorts', j);
    end if;
    if to_regclass('public.stepup_orders') is not null then
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into j
      from (select status, count(*) n from public.stepup_orders where environment = 'production' group by 1) x;
      out := out || jsonb_build_object('orders_by_status', j);
    end if;
  else
    return null;
  end if;
  return out || jsonb_build_object('available', true, 'as_of', now());
exception when others then
  return jsonb_build_object('available', false, 'error', sqlstate);
end $$;
revoke all on function public.os_portfolio_live_stats(text) from public, anon;
grant execute on function public.os_portfolio_live_stats(text) to authenticated;
