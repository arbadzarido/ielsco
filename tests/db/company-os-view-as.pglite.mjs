// Founders' "View as" (20270129100000) on PGlite, applying every Company OS, careers and recruitment migration in
// order. Not part of `npm test`. Copy next to a PGlite install and run:
//   node company-os-view-as.pglite.mjs <repo>/supabase/migrations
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
const files = readdirSync(dir).filter(f=>f.endsWith('.sql') && (f.includes('os') || f.includes('career') || f.includes('recruit')) ).sort();
for (const f of files) { try { await db.exec(readFileSync(dir+'/'+f,'utf8')); } catch(e){ if(!/pg_trgm|member_stories|circles/.test(e.message)) console.log('ERR', f, e.message.slice(0,150)); } }

// re-apply mine (idempotent)
await db.exec(readFileSync(dir+"/20270129100000_company_os_view_as.sql","utf8"));

let pass=0, fail=0; const ok=(n)=>{pass++;console.log('PASS',n)}; const bad=(n,w)=>{fail++;console.log('FAIL',n,'->',w)};
const U={f:'00000000-0000-0000-0000-00000000000f',g:'00000000-0000-0000-0000-00000000000e',m:'00000000-0000-0000-0000-0000000000a1',s:'00000000-0000-0000-0000-0000000000a2',x:'00000000-0000-0000-0000-0000000000a3',a:'00000000-0000-0000-0000-0000000000b1'};
const SESS=Object.fromEntries(Object.values(U).map(id=>[id,id.replace(/^00000000/,'5e55a000')]));
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k,id])=>`('${id}','${k}@example.test')`).join(',')};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k,id])=>`('${id}','google','{"email":"${k}@example.test","email_verified":true}')`).join(',')};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map(id=>`('${SESS[id]}','${id}')`).join(',')};
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('PPL-9001','${U.f}','Founder','founder','active','f@example.test'),
  ('PPL-9005','${U.g}','Co-founder','founder','active','g@example.test'),
  ('PPL-9002','${U.m}','Growth Manager','manager','active','m@example.test'),
  ('PPL-9003','${U.s}','Growth Member','member','active','s@example.test'),
  ('PPL-9004','${U.x}','Creative Member','member','active','x@example.test'),
  ('PPL-9010','${U.a}','Active Apprentice','apprentice','onboarding','a@example.test'),
  ('PPL-9012',null,'Left','member','offboarded',null);
 insert into public.os_person_companies values ('PPL-9001','IEL'),('PPL-9005','IEL'),('PPL-9002','IEL'),('PPL-9003','IEL'),('PPL-9004','IEL'),('PPL-9010','IEL'),('PPL-9012','IEL');
 delete from public.os_person_divisions where person_id like 'PPL-90%';
 insert into public.os_person_divisions values ('PPL-9002','DIV-03',true),('PPL-9003','DIV-03',false),('PPL-9004','DIV-04',false);
 insert into public.os_apprenticeships (person_id,division_id,role_title,manager_person_id,status) values ('PPL-9010','DIV-03','Social Growth','PPL-9002','active');
 insert into public.os_notifications (person_id, kind, entity_type, entity_id, title, dedupe_key) values ('PPL-9001','mention','task','T1','For the founder','k1'),('PPL-9003','mention','task','T2','For the member','k2');`);
const nowS=()=>Math.floor(Date.now()/1000);
// ro=true runs the request like a PostgREST GET (read-only transaction); aal1 can be forced for a founder.
async function q(uid,sql,{ro=false,aal}={}){ await db.exec(ro?'begin read only':'begin'); try{ await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:uid,role:'authenticated',session_id:SESS[uid],aal:aal??([U.f,U.g].includes(uid)?'aal2':'aal1'),amr:[{method:'oauth',timestamp:nowS()-60}]})]); await db.exec('set local role authenticated'); const r=await db.query(sql); await db.exec('commit'); return r.rows;}catch(e){await db.exec('rollback'); throw e;} }
const t=async(n,fn,want)=>{try{const g=JSON.stringify(await fn()); g===JSON.stringify(want)?ok(n):bad(n,g)}catch(e){bad(n,e.message)}};
const v=async(uid,sql,o)=>(await q(uid,sql,o))[0].v;
const rejects=async(n,fn,re)=>{try{await fn(); bad(n,'no error')}catch(e){re.test(e.message)?ok(n):bad(n,e.message)}};

await t('no preview: founder is founder', ()=>v(U.f,'select public.os_is_founder() v',{ro:true}), true);
await t('candidates: everyone usable except founders and leavers, managers first', async()=>(await q(U.f,'select person_id, org_role from public.os_view_as_candidates()',{ro:true})).map(r=>r.person_id+':'+r.org_role), ['PPL-9002:manager','PPL-9004:member','PPL-9003:member','PPL-9010:apprentice']);
await t('candidates carry divisions with the manager flag', async()=>(await q(U.f,"select divisions v from public.os_view_as_candidates() where person_id='PPL-9002'",{ro:true}))[0].v, [{id:'DIV-03',name:(await q(U.f,"select name from public.os_divisions where id='DIV-03'"))[0].name,manager:true}]);
await t('non-founders get no candidates', ()=>q(U.m,'select person_id from public.os_view_as_candidates()',{ro:true}), []);
await rejects('a manager cannot start a preview', ()=>q(U.m,"select public.os_view_as_start('PPL-9003')"), /Only founders/);
await rejects('a founder without two-step verification cannot start one', ()=>q(U.f,"select public.os_view_as_start('PPL-9003')",{aal:'aal1'}), /Only founders/);
await rejects('founders cannot be previewed', ()=>q(U.f,"select public.os_view_as_start('PPL-9005')"), /Choose an active/);
await rejects('people who left cannot be previewed', ()=>q(U.f,"select public.os_view_as_start('PPL-9012')"), /Choose an active/);

await q(U.f,"select public.os_view_as_start('PPL-9003', 60)");
await t('status names the previewed person and the founder', async()=>{const s=await v(U.f,'select public.os_view_as_status() v',{ro:true}); return [s.as_person_id,s.org_role,s.founder.id,s.founder.org_role];}, ['PPL-9003','member','PPL-9001','founder']);
await t('the apprentice view still finds the founder via status (own row may be unreadable)', async()=>{await q(U.f,"select public.os_view_as_start('PPL-9010')"); const s=await v(U.f,'select public.os_view_as_status() v',{ro:true}); await q(U.f,"select public.os_view_as_start('PPL-9003')"); return s.founder.id;}, 'PPL-9001');
await t('reads run as the member', ()=>v(U.f,'select public.os_current_person() v',{ro:true}), 'PPL-9003');
await t('reads: not a founder any more', ()=>v(U.f,'select public.os_is_founder() v',{ro:true}), false);
await t('reads: previewing flag on', ()=>v(U.f,'select public.os_previewing() v',{ro:true}), true);
await t('reads: member sees their own division only for confidential records', async()=>[await v(U.f,"select public.os_can_view('IEL','DIV-03','Confidential','document','D') v",{ro:true}), await v(U.f,"select public.os_can_view('IEL','DIV-04','Confidential','document','D') v",{ro:true})], [true,false]);
await t('reads: restricted records closed, as for the member', ()=>v(U.f,"select public.os_can_view('IEL','DIV-03','Restricted','document','D') v",{ro:true}), false);
await t('reads: Admin (os_is_founder_needing_mfa) not offered', ()=>v(U.f,'select public.os_is_founder_needing_mfa() v',{ro:true}), false);
await t('writes still run as the founder', ()=>v(U.f,'select public.os_current_person() v'), 'PPL-9001');
await t('writes keep founder rights', ()=>v(U.f,'select public.os_is_founder() v'), true);
await t('the founder\'s own notifications, never the member\'s', async()=>(await q(U.f,'select title from public.os_notifications',{ro:true})).map(r=>r.title), ['For the founder']);
await t('the member still sees their own notifications', async()=>(await q(U.s,'select title from public.os_notifications',{ro:true})).map(r=>r.title), ['For the member']);
await t('other people are unaffected by the founder\'s preview', ()=>v(U.m,'select public.os_current_person() v',{ro:true}), 'PPL-9002');
await t('the co-founder is unaffected', ()=>v(U.g,'select public.os_is_founder() v',{ro:true}), true);
await t('nobody can read the preview table directly', async()=>{try{await q(U.f,'select * from public.os_view_as'); return 'readable';}catch(e){return /permission denied/.test(e.message);}}, true);

await q(U.f,"select public.os_view_as_start('PPL-9002')");
await t('switching to a manager', ()=>v(U.f,"select public.os_manages_division('DIV-03') v",{ro:true}), true);
await q(U.f,"select public.os_view_as_start('PPL-9010')");
await t('as the apprentice: not staff', ()=>v(U.f,'select public.os_is_staff() v',{ro:true}), false);
await t('as the apprentice: only their division workspace', async()=>(await q(U.f,"select code from public.os_my_workspaces() where access <> 'none'",{ro:true})).map(r=>r.code), ['GRO']);

await db.exec("update public.os_people set org_role='member' where id='PPL-9001'");
await t('a founder who stops being one loses the preview at once', ()=>v(U.f,'select public.os_current_person() v',{ro:true}), 'PPL-9001');
await db.exec("update public.os_people set org_role='founder' where id='PPL-9001'");
await t('back when founder again', ()=>v(U.f,'select public.os_current_person() v',{ro:true}), 'PPL-9010');
await db.exec("update public.os_view_as set started_at=now()-interval '3 hours', expires_at=now()-interval '1 minute'");
await t('an expired preview ends by itself', ()=>v(U.f,'select public.os_current_person() v',{ro:true}), 'PPL-9001');
await q(U.f,"select public.os_view_as_start('PPL-9003')");
await q(U.f,'select public.os_view_as_stop()');
await t('stop returns to the founder view', ()=>v(U.f,'select public.os_current_person() v',{ro:true}), 'PPL-9001');
await t('status is empty after stop', ()=>v(U.f,'select public.os_view_as_status() v',{ro:true}), null);
await t('start and stop are in the audit log, by the founder', async()=>(await db.query("select actor_person_id, action, target_id from public.os_audit_log where action like 'view_as_%' order by id")).rows.map(r=>`${r.actor_person_id} ${r.action} ${r.target_id}`),
  ['PPL-9001 view_as_start PPL-9003','PPL-9001 view_as_start PPL-9010','PPL-9001 view_as_start PPL-9003','PPL-9001 view_as_start PPL-9002','PPL-9001 view_as_start PPL-9010','PPL-9001 view_as_start PPL-9003','PPL-9001 view_as_stop PPL-9003']);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
