// Three-level KPI framework and weekly change update (20270124000000) on PGlite, applying every Company OS,
// careers and recruitment migration in order. Not part of `npm test`. Copy next to a PGlite install and run:
//   node company-os-kpi-framework.pglite.mjs <repo>/supabase/migrations
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
const dir = process.argv[2];
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null, provider text not null, identity_data jsonb not null, created_at timestamptz default now());
  create table auth.sessions (id uuid primary key, user_id uuid not null, created_at timestamptz default now(), updated_at timestamptz default now(), refreshed_at timestamp);
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
  create function storage.foldername(t text) returns text[] language sql as $$ select string_to_array(t,'/') $$;
  alter table storage.objects enable row level security;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table public.users (id uuid primary key, avatar_url text, email text, full_name text, role text);  create function public.is_site_admin() returns boolean language sql stable as $$ select false $$;
  create table public.member_profiles (user_id uuid primary key, avatar_url text, bio text, linkedin_url text);`);
const quiet=true;
const files = readdirSync(dir).filter(f=>f.endsWith('.sql') && (f.includes('os') || f.includes('career') || f.includes('recruit')) && !f.includes('plan_seed') ).sort();
for (const f of files) { try { await db.exec(readFileSync(dir+'/'+f,'utf8')); } catch(e){ if(!/pg_trgm|member_stories|circles/.test(e.message)) console.log('ERR', f, e.message.slice(0,300)); } }

let pass=0, fail=0; const ok=(n)=>{pass++;console.log('PASS',n)}; const bad=(n,w)=>{fail++;console.log('FAIL',n,'->',w)};
const U={f:'00000000-0000-0000-0000-00000000000f',g:'00000000-0000-0000-0000-0000000000a1',c:'00000000-0000-0000-0000-0000000000a2',s:'00000000-0000-0000-0000-0000000000a3',a:'00000000-0000-0000-0000-0000000000b1'};
const SESS=Object.fromEntries(Object.values(U).map(id=>[id,id.replace(/^00000000/,'5e55a000')]));
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k,id])=>`('${id}','${k}@example.test')`).join(',')};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k,id])=>`('${id}','google','{"email":"${k}@example.test","email_verified":true}')`).join(',')};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map(id=>`('${SESS[id]}','${id}')`).join(',')};
 insert into auth.mfa_factors (user_id,status) values ('${U.f}','verified');
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('PPL-9001','${U.f}','Founder','founder','active','f@example.test'),
  ('PPL-9002','${U.g}','Growth Manager','manager','active','g@example.test'),
  ('PPL-9003','${U.c}','Creative Manager','manager','active','c@example.test'),
  ('PPL-9004','${U.s}','Growth Member','member','active','s@example.test'),
  ('PPL-9010','${U.a}','Apprentice','apprentice','active','a@example.test');
 insert into public.os_person_companies values ('PPL-9001','IEL'),('PPL-9002','IEL'),('PPL-9003','IEL'),('PPL-9004','IEL'),('PPL-9010','IEL');
 delete from public.os_person_divisions where person_id like 'PPL-90%';
 insert into public.os_person_divisions values ('PPL-9002','DIV-03',true),('PPL-9003','DIV-04',true),('PPL-9004','DIV-03',false);
 insert into public.os_apprenticeships (person_id,division_id,role_title,manager_person_id,status) values ('PPL-9010','DIV-03','Social Growth','PPL-9002','active');
 insert into public.os_projects (id,company_code,name,status,owner_person_id) values ('PRJ-9001','IEL','Test project','Active','PPL-9001');
 insert into public.os_kpis (id,company_code,division_id,name,tier,kpi_key,unit,measure,project_id) values
  ('KPI-9001','HQ',null,'Registered users','organization','org.users','users','level',null),
  ('KPI-9002','IEL',null,'Project revenue','project','prj.rev','IDR','flow','PRJ-9001'),
  ('KPI-9003','IEL','DIV-03','Growth leads','department','dep.gro.leads','leads','flow',null),
  ('KPI-9004','IEL','DIV-04','Creative on-time','department','dep.cre.ontime','%','rate',null),
  ('KPI-9005','IEL','DIV-03','Legacy KPI',null,null,'n','level',null);`);
const nowS=()=>Math.floor(Date.now()/1000);
async function q(uid,sql,p=[]){ await db.exec('begin'); try{ await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:uid,role:'authenticated',session_id:SESS[uid],aal:uid===U.f?'aal2':'aal1',amr:[{method:'oauth',timestamp:nowS()-60}]})]); await db.exec('set local role authenticated'); const r=await db.query(sql,p); await db.exec('commit'); return r.rows;}catch(e){await db.exec('rollback'); throw e;} }
const t=async(n,fn,want)=>{try{const g=JSON.stringify(await fn()); g===JSON.stringify(want)?ok(n):bad(n,g)}catch(e){bad(n,e.message)}};
const denied=async(n,fn,re=/./)=>{try{const r=await fn(); bad(n,'allowed: '+JSON.stringify(r))}catch(e){re.test(e.message)?ok(n):bad(n,e.message)}};
const rows=async(uid,sql)=>(await q(uid,sql));

// Targets
await t('founder sets an organisation target with a reason', async()=>(await q(U.f,"select public.os_kpi_set_target('KPI-9001','2027',50000,15000,'Founder directive 20 Dec','Founder target') is not null v"))[0].v, true);
await t('the year target is copied to the KPI', async()=>(await q(U.f,"select target_value::int v, target_status s from public.os_kpis where id='KPI-9001'"))[0], {v:50000,s:'Approved'});
await denied('a reason is required', ()=>q(U.f,"select public.os_kpi_set_target('KPI-9001','2027-Q2',35000,null,'',null)"), /why/);
await denied('a manager cannot change an organisation target', ()=>q(U.g,"select public.os_kpi_set_target('KPI-9001','2027-Q2',1,null,'try it',null)"), /founders/i);
await denied('a manager cannot change a project target', ()=>q(U.g,"select public.os_kpi_set_target('KPI-9002','2027',1,null,'try it',null)"), /founders/i);
await t('the Growth manager sets their own department target', async()=>(await q(U.g,"select public.os_kpi_set_target('KPI-9003','2027-01',40,null,'January ramp with apprentices','Founder target') is not null v"))[0].v, true);
await t('a manager cannot label their target as founder-approved', async()=>(await q(U.f,"select target_basis b, set_by p from public.os_kpi_targets where kpi_id='KPI-9003' and period_label='2027-01'"))[0], {b:'Manager-set',p:'PPL-9002'});
await denied('the Creative manager cannot change Growth targets', ()=>q(U.c,"select public.os_kpi_set_target('KPI-9003','2027-01',99,null,'not mine',null)"));
await denied('a member cannot set targets', ()=>q(U.s,"select public.os_kpi_set_target('KPI-9003','2027-01',99,null,'not mine',null)"));
await denied('targets cannot be written directly', ()=>q(U.f,"insert into public.os_kpi_targets (kpi_id,period_type,period_label,period_start,period_end,target_value) values ('KPI-9001','month','2027-03','2027-03-01','2027-03-31',1)"));
await denied('bad period labels are refused', ()=>q(U.f,"select public.os_kpi_set_target('KPI-9001','Q1 2027',1,null,'bad label',null)"), /Period/);
await t('quarter dates are derived', async()=>{await q(U.f,"select public.os_kpi_set_target('KPI-9001','2027-Q2',35000,5000,'Founder Q2 target','Founder target')"); return (await q(U.f,"select period_start::text s, period_end::text e from public.os_kpi_targets where kpi_id='KPI-9001' and period_label='2027-Q2'"))[0];}, {s:'2027-04-01',e:'2027-06-30'});
await t('target changes are in the change history with the reason', async()=>(await db.query("select count(*)::int c from public.os_change_log where table_name='os_kpi_targets' and reason like 'Founder%'")).rows[0].c>=2, true);
await t('target changes become weekly-update drafts, one per KPI per week', async()=>(await db.query("select count(*)::int c from public.os_change_items where related_id='KPI-9001' and kind='kpi_target'")).rows[0].c, 1);

// KPI definitions
await denied('a baseline edit without a reason is refused', ()=>q(U.f,"update public.os_kpis set baseline_value=575 where id='KPI-9001'"), /why/);
await t('a baseline edit with a reason works', async()=>{await q(U.f,`select public.os_kpi_update('KPI-9001','{"baseline_value":575,"baseline_note":"auth.users verified 20 Dec"}','Audited baseline')`); return (await q(U.f,"select baseline_value::int v from public.os_kpis where id='KPI-9001'"))[0].v;}, 575);
await denied('a manager cannot edit an organisation KPI', ()=>q(U.g,`select public.os_kpi_update('KPI-9001','{"name":"x"}','rename')`));
await t('the Growth manager edits their department KPI', async()=>{await q(U.g,`select public.os_kpi_update('KPI-9003','{"definition":"Qualified leads"}','clarify')`); return (await q(U.g,"select definition from public.os_kpis where id='KPI-9003'"))[0].definition;}, 'Qualified leads');
await denied('the Growth manager cannot move their KPI to another division', ()=>q(U.g,"update public.os_kpis set division_id='DIV-04' where id='KPI-9003'"));
await denied('fields outside the list are refused', ()=>q(U.g,`select public.os_kpi_update('KPI-9003','{"tier":"organization"}','escalate')`), /can't be changed/);
await denied('a manager cannot create an organisation KPI', ()=>q(U.g,"insert into public.os_kpis (id,company_code,name,tier) values ('KPI-9099','HQ','x','organization')"));
await t('legacy KPIs keep the old rule (division manager edits)', async()=>{await q(U.g,"update public.os_kpis set notes='ok' where id='KPI-9005'"); return (await q(U.g,"select notes from public.os_kpis where id='KPI-9005'"))[0].notes;}, 'ok');

// Values
await t('the Growth manager logs an actual for their KPI', async()=>{await q(U.g,"insert into public.os_kpi_values (kpi_id,period_label,period_end,value,evidence_link) values ('KPI-9003','2027-01','2027-01-31',38,'https://drive.google.com/x')"); return (await q(U.g,"select recorded_by, id ~ '^LOG-' i from public.os_kpi_values where kpi_id='KPI-9003'"))[0];}, {recorded_by:'PPL-9002',i:true});
await denied('the Creative manager cannot log Growth actuals', ()=>q(U.c,"insert into public.os_kpi_values (kpi_id,period_label,period_end,value) values ('KPI-9003','2027-02','2027-02-28',1)"));
await denied('a manager cannot log organisation actuals unless named update owner', ()=>q(U.g,"insert into public.os_kpi_values (kpi_id,period_label,period_end,value) values ('KPI-9001','2027-01-31','2027-01-31',1)"));
await t('the named update owner can log', async()=>{await q(U.f,`select public.os_kpi_update('KPI-9001','{"update_owner_person_id":"PPL-9002"}','Growth reports users weekly')`); await q(U.g,"insert into public.os_kpi_values (kpi_id,period_label,period_end,value) values ('KPI-9001','2027-01-31','2027-01-31',1200)"); return (await q(U.f,"select value::int v from public.os_kpi_values where kpi_id='KPI-9001'"))[0].v;}, 1200);
await t('the scoreboard shows the latest value', async()=>(await q(U.f,"select latest_value::int v from public.os_kpi_scoreboard where id='KPI-9001'"))[0].v, 1200);
await t('an apprentice does not see the scoreboard rows of other divisions', async()=>(await q(U.a,"select count(*)::int c from public.os_kpi_scoreboard where division_id='DIV-04'"))[0].c, 0);

// Snapshots and autofill
await t('the founder takes a January snapshot', async()=>(await q(U.f,"select public.os_kpi_take_snapshot('2027-01-15') n"))[0].n, 4);
await t('the snapshot scores progress and status', async()=>(await q(U.f,"select actual::int a, target::int t, status from public.os_kpi_snapshots where kpi_id='KPI-9003'"))[0], {a:38,t:40,status:'On track'});
await denied('a manager cannot take snapshots', ()=>q(U.g,"select public.os_kpi_take_snapshot('2027-01-15')"));
await t('autofill skips sources it cannot read and fills the rest', async()=>{await db.exec("update public.os_kpis set auto_source='os_overdue_tasks' where id='KPI-9005'"); return (await q(U.f,"select public.os_kpi_autofill('2027-01-31') n"))[0].n;}, 1);

// Weekly update
const wk=(await db.query("select public.os_week_of()::text w")).rows[0].w;
await t('a manager adds a draft for their division', async()=>{await q(U.g,`insert into public.os_change_items (week_of,kind,title,what_changed,divisions) values ('${wk}','assignment','January lead target','Growth owns 40 leads',array['DIV-03'])`); return (await q(U.g,"select count(*)::int c from public.os_change_items where kind='assignment'"))[0].c;}, 1);
await denied('a manager cannot publish', ()=>q(U.g,`update public.os_change_items set status='published' where kind='assignment'`));
await denied('a manager cannot call publish', ()=>q(U.g,`select public.os_weekly_update_publish('${wk}')`), /founders/i);
await t('members do not see drafts', async()=>(await q(U.s,"select count(*)::int c from public.os_change_items"))[0].c, 0);
await t('the founder publishes the week', async()=>(await q(U.f,`select public.os_weekly_update_publish('${wk}') n`))[0].n>=2, true);
await t('one announcement for the week', async()=>(await db.query("select count(*)::int c from public.os_announcements where title like 'Weekly update%'")).rows[0].c, 1);
await t('managers are notified once; the publisher, members and apprentices are not', async()=>(await db.query("select person_id from public.os_notifications where kind='weekly_update' order by person_id")).rows.map(r=>r.person_id), ['PPL-9002','PPL-9003']);
await t('publishing again does not notify twice', async()=>{await q(U.f,`insert into public.os_change_items (week_of,kind,title,what_changed) values ('${wk}','priority','Late item','x')`); await q(U.f,`select public.os_weekly_update_publish('${wk}')`); return [(await db.query("select count(*)::int c from public.os_notifications where kind='weekly_update'")).rows[0].c, (await db.query("select count(*)::int c from public.os_announcements where title like 'Weekly update%'")).rows[0].c];}, [2,1]);
await t('managers read published manager items', async()=>(await q(U.c,"select count(*)::int c from public.os_change_items where status='published'"))[0].c>=3, true);
await t('members do not read manager-only items', async()=>(await q(U.s,"select count(*)::int c from public.os_change_items"))[0].c, 0);

// Names
await t('all-caps and all-lower names are title-cased, mixed case kept', async()=>(await db.query(`select public.os_tidy_person_name('RIZKYKA AYUDIA APSARI') a, public.os_tidy_person_name('christine  hamdani') b, public.os_tidy_person_name('Fatimah HI') c, public.os_tidy_person_name('Ida Ayu  Divya') d`)).rows[0], {a:'Rizkyka Ayudia Apsari',b:'Christine Hamdani',c:'Fatimah HI',d:'Ida Ayu Divya'});
await t('saving a person tidies the name, email untouched', async()=>{await db.exec("update public.os_people set full_name='GROWTH  MEMBER' where id='PPL-9004'"); return (await db.query("select full_name, google_account from public.os_people where id='PPL-9004'")).rows[0];}, {full_name:'Growth Member',google_account:'s@example.test'});
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
