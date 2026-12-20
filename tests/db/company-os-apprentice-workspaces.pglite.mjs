// Apprentice workspace access and People directory listing (20270122000000) on PGlite, applying every Company OS,
// careers and recruitment migration in order. Not part of `npm test`. Copy next to a PGlite install and run:
//   node company-os-apprentice-workspaces.pglite.mjs <repo>/supabase/migrations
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
for (const f of files) { try { await db.exec(readFileSync(dir+'/'+f,'utf8')); } catch(e){ if(!/pg_trgm|member_stories|circles/.test(e.message)) console.log('ERR', f, e.message.slice(0,150)); } }

// re-apply mine (idempotent)
await db.exec(readFileSync(dir+'/20270122000000_company_os_apprentice_workspaces.sql','utf8'));
let pass=0, fail=0; const ok=(n)=>{pass++;console.log('PASS',n)}; const bad=(n,w)=>{fail++;console.log('FAIL',n,'->',w)};
const U={f:'00000000-0000-0000-0000-00000000000f',m:'00000000-0000-0000-0000-0000000000a1',s:'00000000-0000-0000-0000-0000000000a2',a:'00000000-0000-0000-0000-0000000000b1',b:'00000000-0000-0000-0000-0000000000b2',x:'00000000-0000-0000-0000-0000000000a3'};
const SESS=Object.fromEntries(Object.values(U).map(id=>[id,id.replace(/^00000000/,'5e55a000')]));
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k,id])=>`('${id}','${k}@example.test')`).join(',')};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k,id])=>`('${id}','google','{"email":"${k}@example.test","email_verified":true}')`).join(',')};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map(id=>`('${SESS[id]}','${id}')`).join(',')};
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('PPL-9001','${U.f}','Founder','founder','active','f@example.test'),
  ('PPL-9002','${U.m}','Growth Manager','manager','active','m@example.test'),
  ('PPL-9003','${U.s}','Growth Member','member','active','s@example.test'),
  ('PPL-9004','${U.x}','Creative Member','member','active','x@example.test'),
  ('PPL-9010','${U.a}','Active Apprentice','apprentice','onboarding','a@example.test'),
  ('PPL-9011','${U.b}','Invited Apprentice','apprentice','invited','b@example.test');
 insert into public.os_person_companies values ('PPL-9001','IEL'),('PPL-9002','IEL'),('PPL-9003','IEL'),('PPL-9004','IEL'),('PPL-9010','IEL'),('PPL-9011','IEL');
 delete from public.os_person_divisions where person_id like 'PPL-90%';
 insert into public.os_person_divisions values ('PPL-9002','DIV-03',true),('PPL-9003','DIV-03',false),('PPL-9004','DIV-04',false);
 insert into public.os_apprenticeships (person_id,division_id,role_title,manager_person_id,status) values
  ('PPL-9010','DIV-03','Social Growth','PPL-9002','active'),('PPL-9011','DIV-04','Graphic Designer','PPL-9002','invited');`);
const nowS=()=>Math.floor(Date.now()/1000);
async function q(uid,sql,p=[]){ await db.exec('begin'); try{ await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:uid,role:'authenticated',session_id:SESS[uid],aal:uid===U.f?'aal2':'aal1',amr:[{method:'oauth',timestamp:nowS()-60}]})]); await db.exec('set local role authenticated'); const r=await db.query(sql,p); await db.exec('commit'); return r.rows;}catch(e){await db.exec('rollback'); throw e;} }
const t=async(n,fn,want)=>{try{const g=JSON.stringify(await fn()); g===JSON.stringify(want)?ok(n):bad(n,g)}catch(e){bad(n,e.message)}};
await t('apprentice sees only their division workspace, with edit', ()=>q(U.a,"select code, access from public.os_my_workspaces()"), [{code:'GRO',access:'edit'}]);
await t('apprentice can view internal records in their division', async()=>(await q(U.a,"select public.os_can_view('IEL','DIV-03','Internal','document','D1') v"))[0].v, true);
await t('apprentice can edit internal records in their division', async()=>(await q(U.a,"select public.os_can_edit('IEL','DIV-03','Internal','document','D1') v"))[0].v, true);
await t('restricted records stay closed', async()=>(await q(U.a,"select public.os_can_view('IEL','DIV-03','Restricted','document','D1') v"))[0].v, false);
await t('other divisions stay closed', async()=>(await q(U.a,"select public.os_can_view('IEL','DIV-04','Internal','document','D1') v"))[0].v, false);
await t('apprentice is still not staff', async()=>(await q(U.a,"select public.os_is_staff() v"))[0].v, false);
await t('invited (not accepted) apprentice gets no workspace', ()=>q(U.b,"select code from public.os_my_workspaces()"), []);
await t('apprentice reads names in their division only', async()=>(await q(U.a,"select id from public.os_people order by id")).map(r=>r.id), ['PPL-9002','PPL-9003','PPL-9010']);
await t('apprentice reads division names', async()=>(await q(U.a,"select count(*)::int c from public.os_divisions"))[0].c>0, true);
await t('staff member still sees every workspace row', async()=>(await q(U.s,"select count(*)::int c from public.os_my_workspaces()"))[0].c>1, true);
await t('directory lists both apprentices with their division, title and manager', ()=>q(U.s,"select person_id, division_id, title, manager_person_id from public.os_people_directory() where org_role='apprentice' order by person_id"), [{person_id:'PPL-9010',division_id:'DIV-03',title:'Social Growth',manager_person_id:'PPL-9002'},{person_id:'PPL-9011',division_id:'DIV-04',title:'Graphic Designer',manager_person_id:'PPL-9002'}]);
await t('staff directory rows still have no division_id', async()=>(await q(U.s,"select division_id from public.os_people_directory() where person_id='PPL-9003'"))[0].division_id, null);
await t('apprentice cannot read the directory', ()=>q(U.a,"select person_id from public.os_people_directory()"), []);
await db.exec("update public.os_apprenticeships set status='ended' where person_id='PPL-9010'");
await t('access ends with the apprenticeship', ()=>q(U.a,"select code from public.os_my_workspaces()"), []);
await t('ended apprentice leaves the directory', async()=>(await q(U.s,"select count(*)::int c from public.os_people_directory() where person_id='PPL-9010'"))[0].c, 0);
await t('ended apprentice no longer reads colleagues', async()=>(await q(U.a,"select id from public.os_people order by id")).map(r=>r.id), ['PPL-9010']);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
