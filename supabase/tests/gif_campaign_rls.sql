-- Delegate campaign, reimbursements and Company OS monitoring. Runs inside a rolled-back transaction (scripts/gif/rls-test.cjs).
create temp table c_ctx (k text primary key, v text) on commit drop; grant all on c_ctx to authenticated, anon;
insert into c_ctx select 'philip', json_build_object('sub', user_id, 'email', email, 'role', 'authenticated')::text from public.gif_delegates where full_name = 'Philip Immanuel';
insert into c_ctx select 'denver', json_build_object('sub', user_id, 'email', email, 'role', 'authenticated')::text from public.gif_delegates where full_name = 'Denver Wijaya';
insert into c_ctx select 'admin', json_build_object('sub', id, 'email', email, 'role', 'authenticated', 'aal', 'aal1')::text from auth.users where email = 'arbadzarido03@gmail.com';
insert into c_ctx select 'cash_philip', r.id::text from public.gif_reimbursements r join public.gif_delegates d on d.id = r.delegate_id where d.full_name = 'Philip Immanuel' and r.kind = 'cash';
create or replace function pg_temp.cok(c boolean, l text) returns void language plpgsql as $$ begin if coalesce(c, false) then raise notice 'PASS  %', l; else raise exception 'FAIL  %', l; end if; end $$;
create or replace function pg_temp.cerr(q text, l text) returns void language plpgsql as $$ begin begin execute q; exception when others then raise notice 'PASS  % (denied: %)', l, left(sqlerrm, 80); return; end; raise exception 'FAIL  % was allowed', l; end $$;
grant execute on function pg_temp.cok(boolean, text), pg_temp.cerr(text, text) to authenticated, anon;
select pg_temp.cok((select count(*) = 24 and sum(amount) = 600 and count(distinct delegate_id) = 12 from public.gif_reimbursements), '12 delegates × SGD 50 = SGD 600');
select pg_temp.cok((select bool_and(s = 50) from (select sum(amount) s from public.gif_reimbursements group by delegate_id) x), 'Each delegate: SGD 20 cash + SGD 30 credit');
select pg_temp.cok((select count(*) = 4 and min(opens_at) = '2027-01-09 00:00+07' and max(due_at) = '2027-02-05 23:59+07' from public.gif_assignments where slug like 'reels-%'), 'Reels run 9 Jan – 5 Feb');
select pg_temp.cok(not exists (select 1 from public.gif_assignments where is_active and due_at is null), 'Every active task has a deadline');
-- delegate
select set_config('request.jwt.claims', (select v from c_ctx where k = 'philip'), true); set local role authenticated;
select pg_temp.cok((select count(*) from public.gif_campaigns) = 1, 'Delegate sees the campaign');
select pg_temp.cok((select count(*) = 2 and sum(amount) = 50 from (select amount from public.gif_reimbursements) x), 'Delegate sees only their own SGD 50');
select pg_temp.cerr('select note from public.gif_reimbursements', 'Delegate cannot read staff notes');
select pg_temp.cerr($q$update public.gif_reimbursements set amount = 500$q$, 'Delegate cannot change amounts');
select pg_temp.cerr($q$select public.gif_admin_set_reimbursement((select v::uuid from c_ctx where k='cash_philip'), true, null, null)$q$, 'Delegate cannot mark a payment sent');
select pg_temp.cerr($q$select public.gif_confirm_reimbursement((select v::uuid from c_ctx where k='cash_philip'))$q$, 'Cannot confirm a payment that was not sent');
select pg_temp.cerr('select public.gif_monitor_snapshot()', 'Delegate cannot open the monitoring view');
select pg_temp.cerr($q$insert into public.gif_submissions (assignment_id, delegate_id) select id, public.gif_my_delegate_id() from public.gif_assignments where slug = 'reels-1' and opens_at > now()$q$ || case when now() < '2027-01-09 00:00+07' then '' else ' returning 1/0' end, 'Reels 1 cannot start before launch day');
reset role;
-- admin marks paid, delegate confirms
select set_config('request.jwt.claims', (select v from c_ctx where k = 'admin'), true); set local role authenticated;
select pg_temp.cerr($q$select public.gif_admin_set_reimbursement((select v::uuid from c_ctx where k='cash_philip'), true, current_date + 5, null)$q$, 'Payment date cannot be in the future');
select public.gif_admin_set_reimbursement((select v::uuid from c_ctx where k='cash_philip'), true, null, 'test');
select pg_temp.cok((public.gif_monitor_snapshot() -> 'roster') is not null, 'Arba can open the monitoring view');
select pg_temp.cok(jsonb_array_length(public.gif_monitor_snapshot() -> 'reimbursements') = 24, 'Arba sees the reimbursements');
reset role;
select set_config('request.jwt.claims', (select v from c_ctx where k = 'denver'), true); set local role authenticated;
select pg_temp.cerr($q$select public.gif_confirm_reimbursement((select v::uuid from c_ctx where k='cash_philip'))$q$, 'Cannot confirm someone else''s payment'); reset role;
select set_config('request.jwt.claims', (select v from c_ctx where k = 'philip'), true); set local role authenticated;
select public.gif_confirm_reimbursement((select v::uuid from c_ctx where k='cash_philip'));
select pg_temp.cok((select confirmed_at is not null from public.gif_reimbursements where kind = 'cash'), 'Delegate confirms receipt'); reset role;
select set_config('request.jwt.claims', (select v from c_ctx where k = 'admin'), true); set local role authenticated;
select pg_temp.cok(not exists (select 1 from jsonb_array_elements(j -> 'submissions') s, jsonb_array_elements(j -> 'assignments') a where a ->> 'id' = s ->> 'assignment_id' and a ->> 'slug' not like 'reels-%' and s -> 'responses' <> '{}'::jsonb) and position('@' in (j -> 'roster')::text) = 0, 'Monitoring view: no letters, feedback, reflections or emails') from (select public.gif_monitor_snapshot() j) q; reset role;
-- Company OS roles (Growth, Operations, other managers) need a live OS session; they are tested on the local stand-in.
