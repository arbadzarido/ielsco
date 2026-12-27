// Outside guests on one project and the Korea 2027 founders project (20270131000000) on PGlite, applying every
// Company OS, careers and recruitment migration in order. Not part of `npm test`. Copy next to a PGlite install and run:
//   node company-os-project-guests.pglite.mjs <repo>/supabase/migrations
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
const files = readdirSync(dir).filter(f=>f.endsWith('.sql') && (f.includes('os') || f.includes('career') || f.includes('recruit')) ).sort();
for (const f of files) { try { await db.exec(readFileSync(dir+'/'+f,'utf8')); } catch(e){ if(!/pg_trgm|member_stories|circles|btree_gist|foreign key/.test(e.message)) console.log('ERR', f, e.message.slice(0,150)); } }

let pass=0, fail=0; const ok=(n)=>{pass++;console.log('PASS',n)}; const bad=(n,w)=>{fail++;console.log('FAIL',n,'->',w)};
const U={f:'00000000-0000-0000-0000-00000000000f',fa:'00000000-0000-0000-0000-0000000000a1',s:'00000000-0000-0000-0000-0000000000a2',g:'00000000-0000-0000-0000-0000000000c1',h:'00000000-0000-0000-0000-0000000000c2'};
const SESS=Object.fromEntries(Object.values(U).map(id=>[id,id.replace(/^00000000/,'5e55a000')]));
const MAIL={f:'arba@example.test',fa:'farrel@example.test',s:'staff@example.test',g:'fitria@gmail.test',h:'philein@gmail.test'};
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k,id])=>`('${id}','${MAIL[k]}')`).join(',')};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k,id])=>`('${id}','google','{"email":"${MAIL[k]}","email_verified":true}')`).join(',')};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map(id=>`('${SESS[id]}','${id}')`).join(',')};
 delete from public.os_people where id in ('PPL-0001','PPL-0002','PPL-0003');
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('PPL-0001','${U.f}','Arba','founder','active','${MAIL.f}'),
  ('PPL-0002','${U.fa}','Farrel','founder','active','${MAIL.fa}'),
  ('PPL-0003','${U.s}','Growth Member','member','active','${MAIL.s}');
 insert into public.os_person_companies values ('PPL-0001','HQ'),('PPL-0001','IEL'),('PPL-0002','HQ'),('PPL-0002','IEL'),('PPL-0003','IEL');
 insert into public.os_person_divisions values ('PPL-0003','DIV-03',false) on conflict do nothing;
 insert into public.os_projects (id, company_code, division_id, name, owner_person_id, sensitivity) values ('PRJ-9001','IEL','DIV-03','Other project','PPL-0003','Internal');
 insert into public.os_tasks (id, company_code, division_id, project_id, title, owner_person_id) values ('TSK-9001','IEL','DIV-03','PRJ-9001','Other task','PPL-0003');`);
// The seed needs PPL-0001, so apply this migration again now that the people exist (it is idempotent).
await db.exec(readFileSync(dir+'/20270131000000_company_os_project_guests.sql','utf8'));
await db.exec(readFileSync(dir+'/20270131000000_company_os_project_guests.sql','utf8'));
const nowS=()=>Math.floor(Date.now()/1000);
async function q(uid,sql,p=[]){ await db.exec('begin'); try{ await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:uid,role:'authenticated',session_id:SESS[uid],aal:(uid===U.f||uid===U.fa)?'aal2':'aal1',amr:[{method:'oauth',timestamp:nowS()-60}]})]); await db.exec('set local role authenticated'); const r=await db.query(sql,p); await db.exec('commit'); return r.rows;}catch(e){await db.exec('rollback'); throw e;} }
const t=async(n,fn,want)=>{try{const g=JSON.stringify(await fn()); g===JSON.stringify(want)?ok(n):bad(n,g)}catch(e){bad(n,e.message)}};
const refused=async(n,fn,re)=>{try{await fn(); bad(n,'allowed')}catch(e){ re.test(e.message)?ok(n):bad(n,e.message)}};
const one=async(uid,sql,p)=>(await q(uid,sql,p))[0];

const K=(await db.query("select id from public.os_projects where name='Seoul Mission 2027'")).rows;
await t('Korea project is seeded once', async()=>K.length, 1);
const KP=K[0].id;
await t('Korea project: IELSco, Confidential, no division, owner Arba', async()=>(await db.query(`select company_code, division_id, sensitivity, owner_person_id, due_date::text d from public.os_projects where id=$1`,[KP])).rows[0], {company_code:'IEL',division_id:null,sensitivity:'Confidential',owner_person_id:'PPL-0001',d:'2027-07-31'});
await t('team titles: Project Officer and Business Manager', async()=>(await db.query(`select person_id, role, title from public.os_project_members where project_id=$1 order by person_id`,[KP])).rows, [{person_id:'PPL-0001',role:'lead',title:'Project Officer'},{person_id:'PPL-0002',role:'member',title:'Business Manager'}]);
await t('the plan milestones are loaded once, as Backlog tasks', async()=>(await db.query(`select count(*)::int c, count(*) filter (where status='Backlog')::int b from public.os_tasks where project_id=$1`,[KP])).rows[0], {c:15,b:15});
await t('other staff do not see the Korea tasks', ()=>q(U.s,`select id from public.os_tasks where project_id=$1`,[KP]), []);
await t('other staff do not see the Korea project', ()=>q(U.s,`select id from public.os_projects where id=$1`,[KP]), []);
await t('Farrel sees it', async()=>(await q(U.fa,`select id from public.os_projects where id=$1`,[KP])).length, 1);

await refused('a staff member cannot add a guest', ()=>q(U.s,`select public.os_project_guest_add($1,'Fitria','${MAIL.g}','Project Manager')`,[KP]), /Only founders/);
await refused('a staff Google account cannot become a guest', ()=>q(U.f,`select public.os_project_guest_add($1,'Staff Person','${MAIL.s}','Project Manager')`,[KP]), /belongs to IELSco staff/);
await refused('an end date is required in the future', ()=>q(U.f,`select public.os_project_guest_add($1,'Fitria','${MAIL.g}','Project Manager','edit','2020-01-01')`,[KP]), /future/);
const G=(await one(U.f,`select public.os_project_guest_add($1,'Fitria','${MAIL.g}','Project Manager') v`,[KP])).v;
const H=(await one(U.f,`select public.os_project_guest_add($1,'Philein','${MAIL.h}','Marketing Manager','edit','2027-08-31') v`,[KP])).v;
await t('guests get new person ids', async()=>[G,H].every(x=>/^PPL-\d{4}$/.test(x)) && G!==H, true);
await t('re-adding reuses the person and keeps one live grant', async()=>{ await q(U.f,`select public.os_project_guest_add($1,'Fitria','${MAIL.g}','Project Manager')`,[KP]); return (await db.query(`select count(*)::int c from public.os_grants where person_id=$1 and revoked_at is null`,[G])).rows[0].c; }, 1);
await t('founder lists the guests with title, level and end date', async()=>(await q(U.f,`select full_name, title, level, to_char(expires_at at time zone 'Asia/Jakarta','YYYY-MM-DD') e from public.os_project_guests($1)`,[KP])), [{full_name:'Fitria',title:'Project Manager',level:'edit',e:'2027-09-01'},{full_name:'Philein',title:'Marketing Manager',level:'edit',e:'2027-09-01'}]);
// First sign-in links the login (os_claim_account), as /os/auth/callback does.
await db.exec(`update public.os_people set user_id='${U.g}' where id='${G}'; update public.os_people set user_id='${U.h}' where id='${H}';`);
await t('guest can sign in', async()=>(await one(U.g,`select public.os_access_status() v`)).v, true);
await t('guest is not staff', async()=>(await one(U.g,`select public.os_is_staff() v`)).v, false);
await t('guest sees only the Korea project', ()=>q(U.g,`select id from public.os_projects`), [{id:KP}]);
await t('guest home lists the project with their title', ()=>q(U.g,`select project_id, title, level from public.os_my_guest_projects()`), [{project_id:KP,title:'Project Manager',level:'edit'}]);
await t('guest reads names of the project team only', async()=>(await q(U.g,`select id from public.os_people order by id`)).map(r=>r.id), ['PPL-0001','PPL-0002',G,H].sort());
await t('guest sees the project tasks and no others', async()=>(await q(U.g,`select count(*)::int c, count(*) filter (where project_id<>'${KP}')::int o from public.os_tasks`))[0], {c:15,o:0});
await t('guest reads no directory, profiles, divisions, KPIs or documents', async()=>[
  (await q(U.g,`select count(*)::int c from public.os_people_directory()`))[0].c,
  (await q(U.g,`select count(*)::int c from public.os_person_profiles`))[0].c,
  (await q(U.g,`select count(*)::int c from public.os_person_divisions`))[0].c,
  (await q(U.g,`select count(*)::int c from public.os_kpis`))[0].c,
  (await q(U.g,`select count(*)::int c from public.os_documents`))[0].c,
  (await q(U.g,`select count(*)::int c from public.os_fin_transactions`))[0].c,
  (await q(U.g,`select count(*)::int c from public.os_timeline_items`))[0].c,
], [0,0,0,0,0,0,0]);
await t('guest workspaces list is empty', ()=>q(U.g,`select code from public.os_my_workspaces()`), []);

await t('guest adds a task; it takes the project company, division and sensitivity', ()=>q(U.g,`insert into public.os_tasks (company_code, division_id, project_id, title, owner_person_id, sensitivity) values ('ELC','DIV-03',$1,'Shortlist events','${G}','Internal') returning company_code, division_id, sensitivity`,[KP]), [{company_code:'IEL',division_id:null,sensitivity:'Confidential'}]);
const T1=(await db.query(`select id from public.os_tasks where title='Shortlist events'`)).rows[0].id;
await refused('guest cannot add a task outside the project', ()=>q(U.g,`insert into public.os_tasks (company_code, title) values ('IEL','Loose task')`), /own project|row-level|policy/);
await refused('guest cannot add a task to another project', ()=>q(U.g,`insert into public.os_tasks (company_code, project_id, title) values ('IEL','PRJ-9001','x')`), /own project|row-level|policy/);
await refused('guest cannot give a task to someone off the project', ()=>q(U.g,`update public.os_tasks set owner_person_id='PPL-0003' where id=$1`,[T1]), /on this project/);
await t('guest can give a task to Farrel', ()=>q(U.g,`update public.os_tasks set owner_person_id='PPL-0002' where id=$1 returning owner_person_id`,[T1]), [{owner_person_id:'PPL-0002'}]);
await t('guest can assign a fellow guest', ()=>q(U.g,`insert into public.os_task_assignees (task_id, person_id) values ($1,'${H}') returning person_id`,[T1]), [{person_id:H}]);
await refused('guest cannot assign someone off the project', ()=>q(U.g,`insert into public.os_task_assignees (task_id, person_id) values ($1,'PPL-0003')`,[T1]), /on this project|row-level|policy/);
await t('founder can assign a guest of the project', ()=>q(U.f,`insert into public.os_task_assignees (task_id, person_id) values ($1,'${G}') returning person_id`,[T1]), [{person_id:G}]);
await refused('a guest cannot be assigned outside their project', ()=>q(U.f,`insert into public.os_task_assignees (task_id, person_id) values ('TSK-9001','${G}')`), /row-level|policy/);
await t('fellow guest sees the new task', async()=>(await q(U.h,`select id from public.os_tasks where id=$1`,[T1])).length, 1);
await t('other staff do not see the guest task', ()=>q(U.s,`select id from public.os_tasks where id=$1`,[T1]), []);
await t('guest comments on the project', ()=>q(U.g,`insert into public.os_comments (entity_type, entity_id, body) values ('project',$1,'Educon dates?') returning author_person_id`,[KP]), [{author_person_id:G}]);
await refused('guest cannot comment on another project', ()=>q(U.g,`insert into public.os_comments (entity_type, entity_id, body) values ('project','PRJ-9001','hi')`), /row-level|policy/);
await t('guest updates the next action', ()=>q(U.g,`update public.os_projects set next_action='Email Educon organisers' where id=$1 returning next_action`,[KP]), [{next_action:'Email Educon organisers'}]);
await refused('guest cannot change the sensitivity', ()=>q(U.g,`update public.os_projects set sensitivity='Internal' where id=$1`,[KP]), /Only IELSco staff/);
await refused('guest cannot change the owner', ()=>q(U.g,`update public.os_projects set owner_person_id='${G}' where id=$1`,[KP]), /Only IELSco staff/);
await t('guest cannot add project members', async()=>{ try { await q(U.g,`insert into public.os_project_members (project_id, person_id) values ($1,'PPL-0003')`,[KP]); return 'allowed'; } catch(e){ return /row-level|policy/.test(e.message); } }, true);
await t('guest cannot remove project members', async()=>{ await q(U.g,`delete from public.os_project_members where project_id=$1 and person_id='PPL-0002'`,[KP]); return (await db.query(`select count(*)::int c from public.os_project_members where project_id=$1 and person_id='PPL-0002'`,[KP])).rows[0].c; }, 1);
await refused('guest cannot grant access', ()=>q(U.g,`insert into public.os_grants (person_id, resource_type, resource_id, level, reason, expires_at) values ('${H}','project','PRJ-9001','edit','x', now()+interval '1 day')`), /row-level|policy|staff/);
await t('founder can still add project members', ()=>q(U.f,`insert into public.os_project_members (project_id, person_id, title) values ($1,'PPL-0003','Adviser') returning title`,[KP]), [{title:'Adviser'}]);
await db.exec(`delete from public.os_project_members where person_id='PPL-0003' and project_id='${KP}'`);

await refused('only founders end guest access', ()=>q(U.s,`select public.os_project_guest_end($1,'${H}','Trip done')`,[KP]), /Only founders/);
await q(U.f,`select public.os_project_guest_end($1,'${H}','Trip done')`,[KP]);
await t('ended guest is inactive and off the project', async()=>(await db.query(`select p.status, (select count(*)::int from public.os_project_members m where m.person_id=p.id) m, (select count(*)::int from public.os_task_assignees a where a.person_id=p.id) a from public.os_people p where id=$1`,[H])).rows[0], {status:'inactive',m:0,a:0});
await t('ended guest can no longer sign in', async()=>(await one(U.h,`select public.os_access_status() v`)).v, false);
await t('remaining guest no longer reads the ended guest', async()=>(await q(U.g,`select id from public.os_people where id=$1`,[H])).length, 0);
await db.exec(`update public.os_grants set revoked_at=now() where person_id='${G}' and revoked_at is null`);
await t('a guest without a live grant sees nothing', async()=>[(await q(U.g,`select count(*)::int c from public.os_projects`))[0].c,(await q(U.g,`select count(*)::int c from public.os_tasks`))[0].c,(await q(U.g,`select count(*)::int c from public.os_people`))[0].c], [0,0,1]);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
