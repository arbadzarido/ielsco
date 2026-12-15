-- Company OS: financial planning on top of the Finance ledger (20261115000000).
--
-- The ledger stays the only record of money that moved. This adds the plan around it:
--   os_fin_plan_items     every recurring or one-off cost, obligation and financing line, with how sure we are of it
--   os_fin_compensation   proposed, agreed and actually paid pay (founders only), os_fin_comp_payments what was paid
--   os_fin_products       revenue lines: price, direct cost, fees, cash timing, what kind of project it is
--   os_fin_forecast       units per product, scenario and month
--   os_fin_assumptions    the numbers behind the three scenarios
--   os_fin_balances       dated cash balances per account
--   os_fin_investments    what a project or campaign costs, what it should return, and its strategic value
--
-- Rules that hold everywhere:
--   * Evidence is explicit: actual, committed, estimate, proposed or missing. A line without an amount is "missing" and
--     is counted as missing, never as zero or as a guess.
--   * Nothing here pays anyone, changes a subscription or a public price. A plan item can only raise an ordinary
--     expense request (TRX-), which then needs the usual approval, verification and payment steps, once per month.
--   * Pay and lines marked sensitive are visible to founders only. Finance sees pay as one monthly total per company.
--   * Every change is written to the audit log by os_audit_row.
--
-- This file holds structure and neutral defaults only. Company figures are entered in the app (or imported there by a
-- founder), because the repository is public.

-- ── Shared trigger: ids, who and when ──────────────────────────────────────────────────────────────────────────────
create or replace function public.os_fin_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if tg_nargs > 0 then new.id := public.os_next_id(tg_argv[0]); end if;
    new.created_by := coalesce(public.os_current_person(), new.created_by);
    new.created_at := now();
  else
    if tg_nargs > 0 then new.id := old.id; end if;
    new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  new.updated_by := coalesce(public.os_current_person(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.os_fin_stamp() from public, anon, authenticated;

-- ── Costs, obligations and financing ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_fin_plan_items (
  id               text primary key check (id ~ '^FPI-[0-9]{4,}$'),
  ref              text unique check (ref is null or ref ~ '^[a-z0-9_.-]{2,60}$'),
  company_code     text not null references public.os_companies (code),
  division_id      text references public.os_divisions (id),
  project_id       text references public.os_projects (id),
  section          text not null check (section in ('software', 'infrastructure', 'ai', 'marketing', 'programme', 'contractor', 'admin_legal', 'fees', 'tax', 'financing', 'other')),
  direction        text not null default 'out' check (direction in ('out', 'in')),
  name             text not null check (length(trim(name)) between 2 and 160),
  vendor           text check (vendor is null or length(vendor) <= 120),
  currency         text not null default 'IDR' check (currency in ('IDR', 'USD', 'SGD', 'MYR', 'THB')),
  amount           numeric(16, 2) check (amount is null or (amount >= 0 and amount <= 1000000000000)),
  cadence          text not null default 'monthly' check (cadence in ('once', 'monthly', 'quarterly', 'yearly')),
  start_on         date not null default date_trunc('month', (now() at time zone 'Asia/Jakarta'))::date,
  end_on           date,
  due_day          int check (due_day is null or due_day between 1 and 31),
  evidence         text not null default 'missing' check (evidence in ('actual', 'committed', 'estimate', 'proposed', 'missing')),
  basis            text check (basis is null or length(basis) <= 1000),
  essential        boolean not null default false,
  scenarios        text[] not null default '{conservative,base,growth}' check (scenarios <@ array['conservative', 'base', 'growth']),
  sensitive        boolean not null default false,
  owner_person_id  text references public.os_people (id),
  document_id      text references public.os_documents (id),
  category_code    text references public.os_fin_categories (code),
  status           text not null default 'active' check (status in ('active', 'paused', 'ended')),
  notes            text check (notes is null or length(notes) <= 2000),
  created_by       text references public.os_people (id),
  updated_by       text references public.os_people (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_on is null or end_on >= start_on),
  check ((amount is null) = (evidence = 'missing')),
  check (evidence <> 'actual' or basis is not null),
  check (direction = 'out' or section = 'financing')
);
create index if not exists os_fin_plan_items_company_idx on public.os_fin_plan_items (company_code, status, section);

-- An expense raised from a plan item: once per item and month, so the same bill can't be asked for twice.
alter table public.os_fin_transactions add column if not exists plan_item_id text references public.os_fin_plan_items (id);
alter table public.os_fin_transactions add column if not exists plan_month date check (plan_month is null or extract(day from plan_month) = 1);
create unique index if not exists os_fin_transactions_plan_once on public.os_fin_transactions (plan_item_id, plan_month)
  where plan_item_id is not null and status not in ('rejected', 'cancelled');
grant select (plan_item_id, plan_month) on public.os_fin_transactions to authenticated;

-- ── Compensation: founders only ────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_fin_compensation (
  id                 text primary key check (id ~ '^CMP-[0-9]{4,}$'),
  ref                text unique check (ref is null or ref ~ '^[a-z0-9_.-]{2,60}$'),
  company_code       text not null references public.os_companies (code),
  person_id          text references public.os_people (id),
  role_title         text not null check (length(trim(role_title)) between 2 and 120),
  kind               text not null check (kind in ('founder', 'manager', 'associate', 'employee', 'contractor')),
  proposed_monthly   bigint check (proposed_monthly is null or proposed_monthly between 0 and 10000000000),
  committed_monthly  bigint check (committed_monthly is null or committed_monthly between 0 and 10000000000),
  start_on           date not null,
  end_on             date,
  scenarios          text[] not null default '{conservative,base,growth}' check (scenarios <@ array['conservative', 'base', 'growth']),
  basis              text check (basis is null or length(basis) <= 1000),
  document_id        text references public.os_documents (id),
  status             text not null default 'active' check (status in ('active', 'paused', 'ended')),
  notes              text check (notes is null or length(notes) <= 2000),
  created_by         text references public.os_people (id),
  updated_by         text references public.os_people (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (end_on is null or end_on >= start_on)
);

-- Pay that really left the company. Recorded here and not in the ledger, so division leads never see pay.
create table if not exists public.os_fin_comp_payments (
  id          uuid primary key default gen_random_uuid(),
  comp_id     text not null references public.os_fin_compensation (id),
  month       date not null check (extract(day from month) = 1),
  amount      bigint not null check (amount > 0 and amount <= 10000000000),
  paid_on     date not null,
  reference   text check (reference is null or length(reference) <= 120),
  created_by  text references public.os_people (id),
  updated_by  text references public.os_people (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (comp_id, month)
);

-- ── Revenue lines ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.os_fin_products (
  id                 text primary key check (id ~ '^FPR-[0-9]{4,}$'),
  ref                text unique check (ref is null or ref ~ '^[a-z0-9_.-]{2,60}$'),
  company_code       text not null references public.os_companies (code),
  project_id         text references public.os_projects (id),
  line               text not null check (length(trim(line)) between 2 and 80),
  name               text not null check (length(trim(name)) between 2 and 160),
  class              text not null default 'revenue' check (class in ('revenue', 'acquisition', 'community', 'strategic')),
  revenue_model      text not null default 'one_time' check (revenue_model in ('one_time', 'subscription')),
  unit               text not null default 'sale' check (length(unit) between 1 and 40),
  price              bigint check (price is null or price between 0 and 1000000000000),
  price_status       text not null default 'live' check (price_status in ('live', 'proposed')),
  price_source       text check (price_source is null or length(price_source) <= 500),
  recommended_price  bigint check (recommended_price is null or recommended_price between 0 and 1000000000000),
  price_low          bigint check (price_low is null or price_low >= 0),
  price_high         bigint check (price_high is null or price_high >= 0),
  max_discount_pct   numeric(5, 2) check (max_discount_pct is null or max_discount_pct between 0 and 100),
  variable_cost      bigint check (variable_cost is null or variable_cost between 0 and 1000000000000),
  group_cost         bigint check (group_cost is null or group_cost between 0 and 1000000000000),
  group_size         int check (group_size is null or group_size between 1 and 100000),
  cost_evidence      text not null default 'missing' check (cost_evidence in ('actual', 'committed', 'estimate', 'proposed', 'missing')),
  cost_basis         text check (cost_basis is null or length(cost_basis) <= 1000),
  fee_pct            numeric(6, 3) not null default 0 check (fee_pct between 0 and 30),
  fee_flat           bigint not null default 0 check (fee_flat between 0 and 10000000),
  cac                bigint check (cac is null or cac between 0 and 1000000000),
  cac_basis          text check (cac_basis is null or length(cac_basis) <= 500),
  upfront_pct        numeric(5, 2) not null default 100 check (upfront_pct between 0 and 100),
  balance_by         date,
  recognise          text not null default 'sale' check (recognise in ('sale', 'spread', 'delivery')),
  spread_months      int check (spread_months is null or spread_months between 1 and 36),
  delivery_on        date,
  cost_on            date,
  opening_units      numeric(12, 2) not null default 0 check (opening_units >= 0),
  opening_collected  bigint not null default 0 check (opening_collected >= 0),
  capacity           int check (capacity is null or capacity > 0),
  channels           text check (channels is null or length(channels) <= 500),
  upsell             text check (upsell is null or length(upsell) <= 1000),
  notes              text check (notes is null or length(notes) <= 2000),
  owner_person_id    text references public.os_people (id),
  active             boolean not null default true,
  sort               int not null default 100,
  created_by         text references public.os_people (id),
  updated_by         text references public.os_people (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((variable_cost is null and group_cost is null) = (cost_evidence = 'missing')),
  check (group_cost is null or group_size is not null),
  check (recognise <> 'delivery' or delivery_on is not null),
  check (recognise <> 'spread' or spread_months is not null),
  check (upfront_pct = 100 or balance_by is not null)
);

create table if not exists public.os_fin_forecast (
  product_id  text not null references public.os_fin_products (id) on delete cascade,
  scenario    text not null check (scenario in ('conservative', 'base', 'growth')),
  month       date not null check (extract(day from month) = 1),
  units       numeric(12, 2) not null check (units between 0 and 1000000),
  created_by  text references public.os_people (id),
  updated_by  text references public.os_people (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  id          text generated always as (product_id || ':' || scenario) stored,
  primary key (product_id, scenario, month)
);

create table if not exists public.os_fin_assumptions (
  key           text primary key check (key ~ '^[a-z0-9_.]{2,60}$'),
  id            text generated always as (key) stored,
  label         text not null check (length(label) between 2 and 160),
  unit          text not null check (unit in ('idr', 'pct', 'number', 'date')),
  conservative  numeric(18, 4),
  base          numeric(18, 4),
  growth        numeric(18, 4),
  evidence      text not null default 'proposed' check (evidence in ('actual', 'committed', 'estimate', 'proposed', 'missing')),
  basis         text check (basis is null or length(basis) <= 1000),
  sort          int not null default 100,
  created_by    text references public.os_people (id),
  updated_by    text references public.os_people (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.os_fin_balances (
  id          uuid primary key default gen_random_uuid(),
  account_id  text not null references public.os_fin_accounts (id),
  as_of       date not null,
  balance     bigint not null check (balance between -1000000000000 and 1000000000000),
  source      text not null check (length(trim(source)) between 3 and 300),
  created_by  text references public.os_people (id),
  updated_by  text references public.os_people (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (account_id, as_of)
);

-- ── Cash records: money that already moved, with its evidence ──────────────────────────────────────────────────────
-- For history taken from bank statements and for lines a founder adds by hand. The TRX ledger stays the place for new
-- requests and approvals. Only state "business" counts in totals; "review" waits for a founder; "personal" and
-- "removed" never count and can be brought back. Personal spending is not imported at all.
create table if not exists public.os_fin_records (
  id               text primary key check (id ~ '^CSH-[0-9]{4,}$'),
  ref              text unique check (ref is null or ref ~ '^[a-z0-9_.-]{2,60}$'),
  txn_date         date not null,
  direction        text not null check (direction in ('in', 'out')),
  amount           bigint not null check (amount > 0 and amount <= 1000000000000),
  business_amount  bigint check (business_amount is null or (business_amount >= 0 and business_amount <= amount)),  -- null = all of it
  flow             text not null check (flow in ('income', 'expense', 'reimbursement', 'financing', 'owner_in', 'owner_out', 'transfer')),
  state            text not null default 'review' check (state in ('business', 'review', 'personal', 'removed')),
  likely           text check (likely is null or likely in ('business', 'personal')),
  company_code     text not null references public.os_companies (code),
  project_id       text references public.os_projects (id),
  category_code    text references public.os_fin_categories (code),
  tag              text check (tag is null or length(tag) <= 120),
  description      text not null check (length(trim(description)) between 2 and 400),
  reference        text check (reference is null or length(reference) <= 120),
  source           text not null check (length(trim(source)) between 3 and 200),
  note             text check (note is null or length(note) <= 1000),
  document_id      text references public.os_documents (id),
  sensitive        boolean not null default false,
  created_by       text references public.os_people (id),
  updated_by       text references public.os_people (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists os_fin_records_date_idx on public.os_fin_records (txn_date, state);

create table if not exists public.os_fin_investments (
  id                text primary key check (id ~ '^INV-[0-9]{4,}$'),
  ref               text unique check (ref is null or ref ~ '^[a-z0-9_.-]{2,60}$'),
  company_code      text not null references public.os_companies (code),
  project_id        text references public.os_projects (id),
  name              text not null check (length(trim(name)) between 3 and 160),
  kind              text not null check (kind in ('project', 'campaign', 'tool', 'hiring', 'other')),
  upfront_cost      bigint check (upfront_cost is null or upfront_cost >= 0),
  monthly_cost      bigint not null default 0 check (monthly_cost >= 0),
  months            int not null default 12 check (months between 1 and 60),
  unit              text not null default 'sale' check (length(unit) between 1 and 40),
  contribution      bigint,
  units_worst       numeric(12, 2) check (units_worst is null or units_worst >= 0),
  units_base        numeric(12, 2) check (units_base is null or units_base >= 0),
  units_best        numeric(12, 2) check (units_best is null or units_best >= 0),
  actual_cost       bigint check (actual_cost is null or actual_cost >= 0),
  actual_units      numeric(12, 2) check (actual_units is null or actual_units >= 0),
  measurable        boolean not null default true,
  strategic_value   text check (strategic_value is null or length(strategic_value) <= 2000),
  attribution       text check (attribution is null or length(attribution) <= 1000),
  evidence          text not null default 'proposed' check (evidence in ('actual', 'committed', 'estimate', 'proposed', 'missing')),
  basis             text check (basis is null or length(basis) <= 1000),
  status            text not null default 'proposed' check (status in ('proposed', 'approved', 'running', 'finished', 'stopped')),
  owner_person_id   text references public.os_people (id),
  created_by        text references public.os_people (id),
  updated_by        text references public.os_people (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ── Budgets: an owner, a forecast and changes after approval ───────────────────────────────────────────────────────
alter table public.os_fin_budgets add column if not exists owner_person_id text references public.os_people (id);
alter table public.os_fin_budgets add column if not exists forecast bigint check (forecast is null or forecast >= 0);
alter table public.os_fin_budgets add column if not exists replaces_id text references public.os_fin_budgets (id);
alter table public.os_fin_budgets add column if not exists document_id text references public.os_documents (id);

-- Owners read their own budget at every stage; a division lead also reads what is proposed for their division by them.
create or replace function public.os_fin_can_view_budget(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.os_fin_budgets b where b.id = p_id and public.os_is_staff()
    and (public.os_fin_view()
         or b.created_by = public.os_current_person()
         or (b.status in ('approved', 'closed') and public.os_in_company(b.company_code)
             and (b.owner_person_id = public.os_current_person()
                  or (b.division_id is not null and not public.os_division_restricted(b.division_id) and public.os_workspace_lead(b.division_id))))))
$$;

-- Who may propose: Finance for anything; a division lead for their own open division, in a company they work in.
drop function if exists public.os_fin_budget_save(text, text, text, text, text, text, date, date, bigint, text, text);
create or replace function public.os_fin_budget_save(p_id text, p_company text, p_division text, p_project text, p_category text, p_name text,
  p_start date, p_end date, p_amount bigint, p_notes text default null, p_request text default null, p_owner text default null,
  p_forecast bigint default null, p_replaces text default null, p_document text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me text := public.os_current_person(); b public.os_fin_budgets; r public.os_fin_budgets; new_id text; operate boolean := public.os_fin_operate();
  lead boolean := p_division is not null and public.os_is_staff() and not public.os_division_restricted(p_division)
                  and public.os_in_company(p_company) and public.os_workspace_lead(p_division);
begin
  if not (operate or lead) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'The amount must be more than zero' using errcode = '22023'; end if;
  if p_start is null or p_end is null or p_end < p_start then raise exception 'The period ends after it starts' using errcode = '22023'; end if;
  if p_project is not null and not exists (select 1 from public.os_projects x where x.id = p_project and x.company_code = p_company
       and (operate or public.os_can_view_project(x.id))) then
    raise exception 'That project isn''t in this company or you can''t see it' using errcode = '22023';
  end if;
  if p_request is not null and not public.os_can_view_request(p_request) then raise exception 'That request isn''t visible to you' using errcode = '22023'; end if;
  if p_document is not null and not public.os_can_view_document(p_document) then raise exception 'That document isn''t visible to you' using errcode = '22023'; end if;
  if p_replaces is not null then
    select * into r from public.os_fin_budgets where id = p_replaces;
    if r.id is null or r.status <> 'approved' or not public.os_fin_can_view_budget(r.id) then raise exception 'Only an approved budget can be changed' using errcode = 'P0002'; end if;
    if r.company_code <> p_company or r.division_id is distinct from p_division then raise exception 'A change keeps the budget''s company and division' using errcode = '22023'; end if;
    if exists (select 1 from public.os_fin_budgets x where x.replaces_id = p_replaces and x.status = 'proposed' and x.id is distinct from p_id) then
      raise exception 'A change to this budget is already waiting for approval' using errcode = 'P0002';
    end if;
  end if;
  if p_id is null then
    new_id := public.os_next_id('BUD');
    insert into public.os_fin_budgets (id, company_code, division_id, project_id, category_code, name, period_start, period_end, amount, notes, request_id, created_by,
      owner_person_id, forecast, replaces_id, document_id)
    values (new_id, p_company, p_division, p_project, p_category, trim(p_name), p_start, p_end, p_amount, p_notes, p_request, me,
      coalesce(p_owner, me), p_forecast, p_replaces, p_document);
    perform public.os_fl_log('budget', new_id, 'proposed', null, 'proposed', 'IDR ' || p_amount || case when p_replaces is null then '' else ', replaces ' || p_replaces end);
    perform public.os_fl_tell('fin_approvers', null, 'finance_update', 'budget', new_id, 'Budget to approve: ' || trim(p_name), 'IDR ' || p_amount || '.');
    return new_id;
  end if;
  select * into b from public.os_fin_budgets where id = p_id for update;
  if b.id is null or b.status <> 'proposed' then raise exception 'Only a proposed budget can be edited' using errcode = 'P0002'; end if;
  if not operate and b.created_by is distinct from me then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.os_fin_budgets set company_code = p_company, division_id = p_division, project_id = p_project, category_code = p_category, name = trim(p_name),
    period_start = p_start, period_end = p_end, amount = p_amount, notes = p_notes, request_id = p_request, owner_person_id = coalesce(p_owner, b.owner_person_id),
    forecast = p_forecast, replaces_id = p_replaces, document_id = p_document, updated_at = now() where id = p_id;
  perform public.os_fl_log('budget', p_id, 'updated', 'proposed', 'proposed', 'IDR ' || b.amount || ' -> IDR ' || p_amount);
  return p_id;
end $$;

-- The expected final cost of an approved budget: its owner or Finance keeps it current without a new approval.
create or replace function public.os_fin_budget_forecast(p_id text, p_forecast bigint, p_note text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b public.os_fin_budgets;
begin
  select * into b from public.os_fin_budgets where id = p_id for update;
  if b.id is null or not (public.os_fin_operate() or (public.os_is_staff() and public.os_fin_can_view_budget(b.id) and b.owner_person_id = public.os_current_person())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if b.status not in ('proposed', 'approved') then raise exception 'This budget is finished' using errcode = 'P0002'; end if;
  if p_forecast is not null and p_forecast < 0 then raise exception 'The forecast can''t be negative' using errcode = '22023'; end if;
  update public.os_fin_budgets set forecast = p_forecast, updated_at = now() where id = p_id;
  perform public.os_fl_log('budget', p_id, 'updated', b.status, b.status, 'Forecast IDR ' || coalesce(b.forecast::text, 'none') || ' -> IDR ' || coalesce(p_forecast::text, 'none')
    || case when coalesce(trim(p_note), '') = '' then '' else ': ' || trim(p_note) end);
  return b.status;
end $$;

-- When a change is approved, the budget it replaces closes in the same step.
create or replace function public.os_fin_budget_replaced() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and old.status = 'proposed' and new.replaces_id is not null then
    update public.os_fin_budgets set status = 'closed', updated_at = now() where id = new.replaces_id and status = 'approved';
    if not found then raise exception 'The budget this replaces is no longer approved' using errcode = 'P0002'; end if;
    perform public.os_fl_log('budget', new.replaces_id, 'close', 'approved', 'closed', 'Replaced by ' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists os_fin_budgets_replaced on public.os_fin_budgets;
create trigger os_fin_budgets_replaced after update of status on public.os_fin_budgets for each row execute function public.os_fin_budget_replaced();

-- ── Spending limit and duplicates ──────────────────────────────────────────────────────────────────────────────────
-- Approvals above the limit need a founder. No limit set = Finance approvers may approve any amount, as before.
create or replace function public.os_fin_limit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim numeric := (select base from public.os_fin_assumptions where key = 'governance.founder_approval_above');
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and lim is not null and new.amount > lim
     and public.os_current_person() is not null and not public.os_is_founder() then
    raise exception 'A founder approves amounts above IDR %', trim(to_char(lim, 'FM999G999G999G999')) using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists os_fin_transactions_limit on public.os_fin_transactions;
create trigger os_fin_transactions_limit before update of status on public.os_fin_transactions for each row execute function public.os_fin_limit_guard();
drop trigger if exists os_fin_budgets_limit on public.os_fin_budgets;
create trigger os_fin_budgets_limit before update of status on public.os_fin_budgets for each row execute function public.os_fin_limit_guard();

-- Open or settled lines that look like the one being entered: same company and amount, within 10 days, and the same
-- supplier or description. Only lines the caller may already see, so it reveals nothing.
create or replace function public.os_fin_possible_duplicates(p_company text, p_kind text, p_amount bigint, p_date date, p_description text, p_counterparty text default null)
returns table (id text, description text, counterparty text, amount bigint, txn_date date, status text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.description, t.counterparty, t.amount, t.txn_date, t.status from public.os_fin_transactions t
  where t.company_code = p_company and t.amount = p_amount and (t.kind = 'income') = (p_kind = 'income')
    and t.status not in ('rejected', 'cancelled') and t.txn_date between p_date - 10 and p_date + 10
    and (lower(trim(t.description)) = lower(trim(p_description))
         or (nullif(trim(coalesce(p_counterparty, '')), '') is not null and lower(trim(t.counterparty)) = lower(trim(p_counterparty))))
    and public.os_fin_can_view_transaction(t.id)
  order by t.txn_date desc limit 5
$$;

-- ── From plan to ledger ────────────────────────────────────────────────────────────────────────────────────────────
-- Raise the ordinary expense request for one month of a plan item. It is only an ask: approval and payment stay manual.
create or replace function public.os_fin_plan_request(p_item text, p_month date, p_amount bigint default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare i public.os_fin_plan_items; m date := date_trunc('month', p_month)::date; due date; amt bigint; fx numeric; trx text;
begin
  select * into i from public.os_fin_plan_items where id = p_item for update;
  if i.id is null or not public.os_fin_operate() or (i.sensitive and not public.os_is_founder()) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if i.sensitive then raise exception 'Record this one yourself: the ledger is visible to Finance and this line is not' using errcode = '22023'; end if;
  if i.status <> 'active' or i.direction <> 'out' then raise exception 'Only an active cost can be requested' using errcode = 'P0002'; end if;
  if m is null or m < date_trunc('month', i.start_on)::date or (i.end_on is not null and m > i.end_on) then raise exception 'That month is outside this line''s dates' using errcode = '22023'; end if;
  if exists (select 1 from public.os_fin_transactions t where t.plan_item_id = i.id and t.plan_month = m and t.status not in ('rejected', 'cancelled')) then
    raise exception 'This month is already in the ledger' using errcode = 'P0002';
  end if;
  if p_amount is not null then amt := p_amount;
  elsif i.amount is null then raise exception 'Give the amount from the invoice' using errcode = '22023';
  elsif i.currency = 'IDR' then amt := round(i.amount);
  elsif i.currency = 'USD' then
    select base into fx from public.os_fin_assumptions where key = 'model.usd_idr';
    if fx is null then raise exception 'Give the amount in rupiah' using errcode = '22023'; end if;
    amt := round(i.amount * fx);
  else raise exception 'Give the amount in rupiah' using errcode = '22023';
  end if;
  due := m + (least(coalesce(i.due_day, 1), extract(day from (m + interval '1 month' - interval '1 day'))::int) - 1);
  trx := public.os_fin_submit('expense', i.company_code, coalesce(i.division_id, public.os_division_by_code('FIN')), amt, due,
    i.name || ' · ' || to_char(m, 'FMMonth YYYY'), i.category_code, i.project_id, i.vendor, due);
  update public.os_fin_transactions set plan_item_id = i.id, plan_month = m where id = trx;
  return trx;
end $$;

-- ── Pay as a monthly total, for Finance people who are not founders ────────────────────────────────────────────────
create or replace function public.os_fin_comp_monthly(p_from date, p_to date)
returns table (month date, company_code text, scenario text, proposed bigint, committed bigint, paid bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.os_fin_view() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query
  with m as (select generate_series(date_trunc('month', p_from), least(date_trunc('month', p_to), date_trunc('month', p_from) + interval '35 months'), interval '1 month')::date d),
  s as (select unnest(array['conservative', 'base', 'growth']) k),
  c as (select * from public.os_fin_compensation x where x.status = 'active')
  select m.d, co.code, s.k,
    coalesce((select sum(greatest(coalesce(c.committed_monthly, 0), coalesce(c.proposed_monthly, 0))) from c where c.company_code = co.code and s.k = any (c.scenarios)
              and date_trunc('month', c.start_on) <= m.d and (c.end_on is null or c.end_on >= m.d)), 0)::bigint,
    coalesce((select sum(c.committed_monthly) from c where c.company_code = co.code and date_trunc('month', c.start_on) <= m.d and (c.end_on is null or c.end_on >= m.d)), 0)::bigint,
    coalesce((select sum(p.amount) from public.os_fin_comp_payments p join public.os_fin_compensation x on x.id = p.comp_id where x.company_code = co.code and p.month = m.d), 0)::bigint
  from m cross join s cross join public.os_companies co order by 1, 2, 3;
end $$;

-- ── Import: a founder loads a baseline once, then edits it like everything else ────────────────────────────────────
-- Rows are matched on "ref". An existing row is left alone unless p_overwrite is true, so importing twice is safe.
create or replace function public.os_fin_plan_import(p jsonb, p_overwrite boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare t text; tbl text; r jsonb; f jsonb; cols text; sets text; added int; changed int; skipped int; n int; key_col text; out jsonb := '{}'; pid text;
  allowed constant jsonb := '{"plan_items": "os_fin_plan_items", "compensation": "os_fin_compensation", "products": "os_fin_products", "investments": "os_fin_investments", "assumptions": "os_fin_assumptions", "records": "os_fin_records"}';
begin
  if not (public.os_is_staff() and public.os_is_founder()) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 1000000 then raise exception 'That isn''t a finance plan file' using errcode = '22023'; end if;
  foreach t in array array['assumptions', 'plan_items', 'compensation', 'products', 'investments', 'records'] loop
    tbl := allowed ->> t; key_col := case when t = 'assumptions' then 'key' else 'ref' end; added := 0; changed := 0; skipped := 0;
    for r in select * from jsonb_array_elements(coalesce(p -> t, '[]')) loop
      if coalesce(r ->> key_col, '') = '' then raise exception 'Every % row needs a %', t, key_col using errcode = '22023'; end if;
      begin
      f := r - 'forecast';
      select string_agg(quote_ident(a.attname), ', '), string_agg(format('%1$I = x.%1$I', a.attname), ', ') into cols, sets
      from pg_catalog.pg_attribute a where a.attrelid = ('public.' || tbl)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
        and f ? a.attname and a.attname not in ('id', 'created_by', 'updated_by', 'created_at', 'updated_at');
      execute format('select count(*) from public.%I where %I = $1', tbl, key_col) into n using r ->> key_col;
      if n = 0 then
        execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)', tbl, cols) using f;
        added := added + 1;
      elsif p_overwrite then
        execute format('update public.%1$I d set %2$s from jsonb_populate_record(null::public.%1$I, $1) x where d.%3$I = $2', tbl, sets, key_col) using f, r ->> key_col;
        changed := changed + 1;
      else skipped := skipped + 1;
      end if;
      if t = 'products' and r ? 'forecast' and (n = 0 or p_overwrite) then
        select id into pid from public.os_fin_products where ref = r ->> 'ref';
        insert into public.os_fin_forecast (product_id, scenario, month, units)
        select pid, s.key, m.key::date, m.value::numeric from jsonb_each(r -> 'forecast') s, jsonb_each_text(s.value) m
        on conflict (product_id, scenario, month) do update set units = excluded.units;
      end if;
      exception when integrity_constraint_violation or data_exception then  -- name the row: a file can hold hundreds
        raise exception 'Nothing was imported. Check % in %: a value isn''t allowed', r ->> key_col, replace(t, '_', ' ') using errcode = '22023', detail = sqlerrm;
      end;
    end loop;
    out := out || jsonb_build_object(t, jsonb_build_object('added', added, 'changed', changed, 'skipped', skipped));
  end loop;
  return out;
end $$;

-- ── Triggers, grants and row-level security ────────────────────────────────────────────────────────────────────────
do $$
declare t text; p text;
begin
  foreach t in array array['os_fin_plan_items', 'os_fin_compensation', 'os_fin_comp_payments', 'os_fin_products', 'os_fin_forecast', 'os_fin_assumptions',
    'os_fin_balances', 'os_fin_investments', 'os_fin_records'] loop
    p := case t when 'os_fin_plan_items' then '''FPI''' when 'os_fin_compensation' then '''CMP''' when 'os_fin_products' then '''FPR''' when 'os_fin_investments' then '''INV''' when 'os_fin_records' then '''CSH''' else '' end;
    execute format('drop trigger if exists %I on public.%I', t || '_stamp', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.os_fin_stamp(%s)', t || '_stamp', t, p);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.os_audit_row()', t || '_audit', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
  end loop;

  -- Pay: founders only, for everything.
  foreach t in array array['os_fin_compensation', 'os_fin_comp_payments'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.os_is_staff()) and (select public.os_is_founder()))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.os_is_staff()) and (select public.os_is_founder()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.os_is_staff()) and (select public.os_is_founder())) with check ((select public.os_is_staff()) and (select public.os_is_founder()))', t || '_update', t);
  end loop;

  -- Plan lines: Finance, and founders alone for the sensitive ones.
  create policy os_fin_plan_items_read on public.os_fin_plan_items for select to authenticated
    using ((select public.os_fin_view()) and (not sensitive or (select public.os_is_founder())));
  create policy os_fin_plan_items_insert on public.os_fin_plan_items for insert to authenticated
    with check ((select public.os_fin_operate()) and (not sensitive or (select public.os_is_founder())));
  create policy os_fin_plan_items_update on public.os_fin_plan_items for update to authenticated
    using ((select public.os_fin_operate()) and (not sensitive or (select public.os_is_founder())))
    with check ((select public.os_fin_operate()) and (not sensitive or (select public.os_is_founder())));

  foreach t in array array['os_fin_products', 'os_fin_forecast', 'os_fin_balances', 'os_fin_investments'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.os_fin_view()))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.os_fin_operate()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.os_fin_operate())) with check ((select public.os_fin_operate()))', t || '_update', t);
  end loop;

  -- Cash records: they come from a founder's own statement, so anything not yet confirmed as business is for founders.
  create policy os_fin_records_read on public.os_fin_records for select to authenticated
    using ((select public.os_fin_view()) and ((select public.os_is_founder()) or (state = 'business' and not sensitive)));
  create policy os_fin_records_insert on public.os_fin_records for insert to authenticated
    with check ((select public.os_fin_operate()) and ((select public.os_is_founder()) or (state = 'business' and not sensitive)));
  create policy os_fin_records_update on public.os_fin_records for update to authenticated
    using ((select public.os_is_staff()) and (select public.os_is_founder())) with check ((select public.os_is_staff()) and (select public.os_is_founder()));

  -- Assumptions: Finance edits the model; who must approve what (governance.*) is for founders.
  create policy os_fin_assumptions_read on public.os_fin_assumptions for select to authenticated using ((select public.os_fin_view()));
  create policy os_fin_assumptions_insert on public.os_fin_assumptions for insert to authenticated
    with check ((select public.os_fin_operate()) and (key not like 'governance.%' or (select public.os_is_founder())));
  create policy os_fin_assumptions_update on public.os_fin_assumptions for update to authenticated
    using ((select public.os_fin_operate()) and (key not like 'governance.%' or (select public.os_is_founder())))
    with check ((select public.os_fin_operate()) and (key not like 'governance.%' or (select public.os_is_founder())));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'os_fin_budget_save(text, text, text, text, text, text, date, date, bigint, text, text, text, bigint, text, text)',
    'os_fin_budget_forecast(text, bigint, text)', 'os_fin_possible_duplicates(text, text, bigint, date, text, text)',
    'os_fin_plan_request(text, date, bigint)', 'os_fin_comp_monthly(date, date)', 'os_fin_plan_import(jsonb, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  execute 'revoke all on function public.os_fin_limit_guard() from public, anon, authenticated';
  execute 'revoke all on function public.os_fin_budget_replaced() from public, anon, authenticated';
end $$;

-- ── Neutral defaults (no company figures) ──────────────────────────────────────────────────────────────────────────
insert into public.os_fin_categories (code, name, direction) values
  ('software', 'Software and subscriptions', 'expense'), ('infrastructure', 'Hosting, database and domains', 'expense'),
  ('ai_usage', 'AI usage', 'expense'), ('marketing', 'Marketing and content', 'expense'), ('programme_delivery', 'Programme and event delivery', 'expense'),
  ('travel', 'Business travel', 'expense'), ('tutors_contractors', 'Tutors and contractors', 'expense'), ('admin_legal', 'Admin, legal and registration', 'expense'),
  ('payment_fees', 'Payment and bank fees', 'expense'), ('tax', 'Tax', 'expense'), ('refunds', 'Refunds', 'expense'), ('loan_repayment', 'Loan repayment', 'expense'),
  ('gif_fees', 'GIF programme fees', 'income'), ('course_fees', 'IELScourse fees', 'income'), ('elco_sales', 'Elco AI sales', 'income'),
  ('sponsorship', 'Sponsorship and grants', 'income'), ('financing', 'Loans and investment', 'income')
on conflict (code) do nothing;

insert into public.os_fin_assumptions (key, label, unit, conservative, base, growth, evidence, basis, sort) values
  ('model.usd_idr', 'Rupiah per US dollar', 'idr', 18500, 18500, 18500, 'committed', 'The rate the GIF site charges international cards at.', 10),
  ('model.tax_pct', 'Final income tax on sales', 'pct', 0.5, 0.5, 0.5, 'proposed', 'PP 55/2022 rate for small companies. Eligibility is not confirmed by a tax adviser.', 20),
  ('model.contingency_pct', 'Contingency on operating costs', 'pct', 15, 10, 10, 'proposed', 'Planning reserve. Change it once actuals exist.', 30),
  ('model.churn_pct', 'Subscribers lost each month', 'pct', 50, 35, 25, 'proposed', 'No retention data yet. High on purpose: subscriptions end unless the customer pays again.', 40),
  ('model.reserve_months', 'Cash reserve to hold, in months of costs', 'number', 3, 3, 3, 'proposed', 'Common minimum for a small company.', 50),
  ('governance.founder_approval_above', 'A founder must approve anything above', 'idr', 0, 0, 0, 'proposed', 'Zero means a founder approves every expense and budget, which is how it works today.', 90)
on conflict (key) do nothing;

-- The two places company money sits. Founders type in the real balance; nothing here works it out.
insert into public.os_fin_accounts (id, company_code, name, kind, institution)
select public.os_next_id('FAC'), 'HQ', v.name, v.kind, v.inst from (values ('Midtrans balance', 'other', 'Midtrans'), ('PT bank account', 'bank', null)) v (name, kind, inst)
where not exists (select 1 from public.os_fin_accounts);
