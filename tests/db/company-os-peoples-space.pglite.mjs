// People's Space (20270201000000): apprentice proof and approval, IELS FRAME, member KPIs, CC and recruitment requests, on
// PGlite after every Company OS, careers and recruitment migration. Not part of `npm test`. Copy next to a PGlite install and run:
//   node company-os-peoples-space.pglite.mjs <repo>/supabase/migrations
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
// f, fa founders; y People manager (DIV-05); r Operations manager (DIV-02); a1, a2 People apprentices; a3 Operations apprentice.
const U={f:'00000000-0000-0000-0000-00000000000f',fa:'00000000-0000-0000-0000-0000000000a1',y:'00000000-0000-0000-0000-0000000000b1',r:'00000000-0000-0000-0000-0000000000b2',a1:'00000000-0000-0000-0000-0000000000c1',a2:'00000000-0000-0000-0000-0000000000c2',a3:'00000000-0000-0000-0000-0000000000c3'};
const P={f:'PPL-0001',fa:'PPL-0002',y:'PPL-0006',r:'PPL-0007',a1:'PPL-0101',a2:'PPL-0102',a3:'PPL-0103'};
const SESS=Object.fromEntries(Object.values(U).map(id=>[id,id.replace(/^00000000/,'5e55a000')]));
const MAIL=Object.fromEntries(Object.keys(U).map(k=>[k,`${k}@example.test`]));
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k,id])=>`('${id}','${MAIL[k]}')`).join(',')};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k,id])=>`('${id}','google','{"email":"${MAIL[k]}","email_verified":true}')`).join(',')};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map(id=>`('${SESS[id]}','${id}')`).join(',')};
 delete from public.os_people where id in (${Object.values(P).map(x=>`'${x}'`).join(',')});
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('${P.f}','${U.f}','Arba','founder','active','${MAIL.f}'), ('${P.fa}','${U.fa}','Farrel','founder','active','${MAIL.fa}'),
  ('${P.y}','${U.y}','Yasmine','manager','active','${MAIL.y}'), ('${P.r}','${U.r}','Ren','manager','active','${MAIL.r}'),
  ('${P.a1}','${U.a1}','Appr One','apprentice','onboarding','${MAIL.a1}'), ('${P.a2}','${U.a2}','Appr Two','apprentice','onboarding','${MAIL.a2}'),
  ('${P.a3}','${U.a3}','Appr Three','apprentice','onboarding','${MAIL.a3}');
 insert into public.os_person_companies select id,'IEL' from public.os_people where id in (${Object.values(P).map(x=>`'${x}'`).join(',')}) on conflict do nothing;
 insert into public.os_person_companies values ('${P.f}','HQ'),('${P.fa}','HQ'),('${P.y}','HQ'),('${P.r}','HQ') on conflict do nothing;
 insert into public.os_person_divisions values ('${P.y}','DIV-05',true),('${P.r}','DIV-02',true) on conflict do nothing;
 insert into public.os_apprenticeships (person_id, division_id, role_title, manager_person_id, status, starts_on, ends_on) values
  ('${P.a1}','DIV-05','People Associate','${P.y}','active','2026-12-01','2027-01-31'),
  ('${P.a2}','DIV-05','People Associate','${P.y}','active','2026-12-01','2027-01-31'),
  ('${P.a3}','DIV-02','Ops Associate','${P.r}','active','2026-12-01','2027-01-31');`);
const nowS=()=>Math.floor(Date.now()/1000);
const FOUND=new Set([U.f,U.fa]);
async function q(uid,sql,p=[]){ await db.exec('begin'); try{ await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:uid,role:'authenticated',session_id:SESS[uid],aal:FOUND.has(uid)?'aal2':'aal1',amr:[{method:'oauth',timestamp:nowS()-60}]})]); await db.exec('set local role authenticated'); const r=await db.query(sql,p); await db.exec('commit'); return r.rows;}catch(e){await db.exec('rollback'); throw e;} }
const t=async(n,fn,want)=>{try{const g=JSON.stringify(await fn()); g===JSON.stringify(want)?ok(n):bad(n,g)}catch(e){bad(n,e.message)}};
const refused=async(n,fn,re)=>{try{await fn(); bad(n,'allowed')}catch(e){ re.test(e.message)?ok(n):bad(n,e.message)}};
const one=async(uid,sql,p)=>(await q(uid,sql,p))[0];
const A=Object.fromEntries((await db.query(`select person_id, id from public.os_apprenticeships`)).rows.map(r=>[r.person_id,r.id]));

// ── Apprentice tracker
await t('manager adds a training to every apprentice in the division', async()=>(await one(U.y,`select public.os_apprentice_record_add(null,'DIV-05','training','Division training 1','Bring a screenshot','2027-01-05') n`)).n, 2);
await refused('manager of another division cannot add to it', ()=>q(U.r,`select public.os_apprentice_record_add($1,null,'assignment','Extra task')`,[A[P.a1]]), /manager or People/);
await t('apprentice sees only their own records', async()=>(await q(U.a1,`select count(*)::int n from public.os_apprentice_records`))[0].n, 1);
await t('other division manager sees none of them', async()=>(await q(U.r,`select count(*)::int n from public.os_apprentice_records`))[0].n, 0);
const R1=(await db.query(`select id from public.os_apprentice_records where apprenticeship_id=$1`,[A[P.a1]])).rows[0].id;
await refused('submit needs proof', ()=>q(U.a1,`select public.os_apprentice_record_submit($1,null,null,'done')`,[R1]), /Add proof/);
await refused('someone else cannot submit for the apprentice', ()=>q(U.a2,`select public.os_apprentice_record_submit($1,'https://x.test/a',null,null)`,[R1]), /Only the apprentice/);
await refused("proof file from another person's folder", ()=>q(U.a1,`select public.os_apprentice_record_submit($1,null,'${P.a2}/shot.png',null)`,[R1]), /not yours/);
await t('apprentice submits a screenshot', async()=>{ await q(U.a1,`select public.os_apprentice_record_submit($1,null,'${P.a1}/shot.png','Stayed to the end')`,[R1]); return (await one(U.a1,`select state from public.os_apprentice_records where id=$1`,[R1])).state; }, 'submitted');
await refused('the apprentice cannot approve their own', ()=>q(U.a1,`select public.os_apprentice_record_review($1,true,null)`,[R1]), /manager or People/);
await refused('rejecting needs a reason', ()=>q(U.y,`select public.os_apprentice_record_review($1,false,'')`,[R1]), /reason/);
await t('manager rejects with a reason', async()=>{ await q(U.y,`select public.os_apprentice_record_review($1,false,'Screenshot is from another session')`,[R1]); return (await one(U.a1,`select state, review_reason from public.os_apprentice_records where id=$1`,[R1])); }, {state:'rejected',review_reason:'Screenshot is from another session'});
await t('resubmit then approve', async()=>{ await q(U.a1,`select public.os_apprentice_record_submit($1,'https://drive.google.com/x',null,null)`,[R1]); await q(U.y,`select public.os_apprentice_record_review($1,true,null)`,[R1]); return (await one(U.a1,`select state from public.os_apprentice_records where id=$1`,[R1])).state; }, 'approved');
await t('apprentice logs their own attendance', async()=>(await one(U.a1,`select public.os_apprentice_record_add($1,null,'attendance','Circle session') n`,[A[P.a1]])).n, 1);
await refused('apprentice cannot create an assignment', ()=>q(U.a1,`select public.os_apprentice_record_add($1,null,'assignment','Self-assigned')`,[A[P.a1]]), /manager or People/);
await refused('no direct writes', ()=>q(U.a1,`update public.os_apprentice_records set state='approved'`), /permission denied/);

// ── FRAME
const month=(await db.query(`select date_trunc('month', now() at time zone 'Asia/Jakarta')::date::text m`)).rows[0].m;
const list=async(uid)=>(await one(uid,`select public.os_frame_my_list($1::date) l`,[month])).l.map(x=>`${x.subject}:${x.relation}`).sort();
await t('People manager reviews the founders and her apprentices', ()=>list(U.y), [`${P.f}:manager`,`${P.fa}:manager`,`${P.a1}:report`,`${P.a2}:report`].sort());
await t('apprentice reviews their manager and their division peer', ()=>list(U.a1), [`${P.y}:manager`,`${P.a2}:peer`].sort());
await t('founder reviews the other founder and the managers', ()=>list(U.f), [`${P.fa}:peer`,`${P.y}:report`,`${P.r}:report`].sort());
const R={collaboration:4,communication:5,ownership:3,quality:4,growth:5};
await refused('cannot review someone outside the list', ()=>q(U.a1,`select public.os_frame_submit($1::date,$2,$3::jsonb,'Good teammate overall','Could reply faster')`,[month,P.r,JSON.stringify(R)]), /don't review/);
await refused('every statement must be rated 1-5', ()=>q(U.a1,`select public.os_frame_submit($1::date,$2,$3::jsonb,'Good teammate overall','Could reply faster')`,[month,P.y,JSON.stringify({...R,growth:9})]), /Rate every/);
await refused('months long past are closed', ()=>q(U.a1,`select public.os_frame_submit('2025-01-01'::date,$1,$2::jsonb,'Good teammate overall','Could reply faster')`,[P.y,JSON.stringify(R)]), /this month and last month/);
await t('one review: only the count, nothing to identify the reviewer', async()=>{ await q(U.a1,`select public.os_frame_submit($1::date,$2,$3::jsonb,'Explains things clearly','Could reply faster')`,[month,P.y,JSON.stringify(R)]); return (await one(U.y,`select public.os_frame_results($1,$2::date) r`,[P.y,month])).r; }, {min:2,count:1});
await t('two reviews: averages and unattributed comments', async()=>{ await q(U.a2,`select public.os_frame_submit($1::date,$2,$3::jsonb,'Very supportive manager','More structured meetings')`,[month,P.y,JSON.stringify({...R,ownership:5})]); const r=(await one(U.y,`select public.os_frame_results($1,$2::date) r`,[P.y,month])).r; return [r.count, r.averages.ownership, r.strengths.length, JSON.stringify(r).includes(P.a1)||JSON.stringify(r).includes(P.a2)]; }, [2,4,2,false]);
await refused('nobody reads the answers table directly, founders included', ()=>q(U.f,`select * from public.os_frame_reviews`), /permission denied/);
await refused('a peer apprentice cannot see their manager results', ()=>q(U.a1,`select public.os_frame_results($1,$2::date)`,[P.y,month]), /Not visible/);
await t('a founder sees the results', async()=>(await one(U.f,`select public.os_frame_results($1,$2::date) r`,[P.y,month])).r.count, 2);
await t('completion for People: owed and given, no content', async()=>{ const c=(await one(U.y,`select public.os_frame_completion($1::date) c`,[month])).c.find(x=>x.person_id===P.a1); return [c.owed,c.given]; }, [2,1]);
await refused('completion is not for apprentices', ()=>q(U.a1,`select public.os_frame_completion($1::date)`,[month]), /Founders and People/);
await t('editing a review keeps one row', async()=>{ await q(U.a1,`select public.os_frame_submit($1::date,$2,$3::jsonb,'Explains things clearly!','Could reply faster!')`,[month,P.y,JSON.stringify(R)]); return (await db.query(`select count(*)::int n from public.os_frame_reviews where reviewer_person_id=$1`,[P.a1])).rows[0].n; }, 1);

// ── Member KPIs
let K;
await t('manager sets a monthly KPI for an apprentice', async()=>{ K=(await one(U.y,`select public.os_member_kpi_save(null,$1,'2027-01-01',$2::jsonb) id`,[P.a1,JSON.stringify({title:'Screen applicants',target:'40 CVs',measure:'Count in Recruitment'})])).id; return (await q(U.a1,`select title, target from public.os_member_kpis`)).map(r=>r.title); }, ['Screen applicants']);
await refused('the member cannot set their own KPI', ()=>q(U.a1,`select public.os_member_kpi_save(null,$1,'2027-01-01','{"title":"Mine","target":"1"}'::jsonb)`,[P.a1]), /manager sets/);
await t('the member records the actual but cannot change the target', async()=>{ await q(U.a1,`select public.os_member_kpi_save($1,null,null,'{"actual":"38","target":"1","member_note":"Two withdrew"}'::jsonb)`,[K]); return await one(U.y,`select target, actual, member_note from public.os_member_kpis where id=$1`,[K]); }, {target:'40 CVs',actual:'38',member_note:'Two withdrew'});
await t('another division manager cannot see it', async()=>(await q(U.r,`select count(*)::int n from public.os_member_kpis`))[0].n, 0);
await t('my people for the People manager', async()=>(await one(U.y,`select public.os_ps_my_people() p`)).p.map(x=>x.id).sort(), [P.a1,P.a2].sort());

// ── CC
let C;
await t('manager logs a CC; both see it, a founder does not see the notes', async()=>{ C=(await one(U.y,`select public.os_cc_save(null,$1,'2027-01-03','{"notes":"Feeling stretched by exams"}'::jsonb) id`,[P.a1])).id;
  return [(await q(U.a1,`select notes from public.os_cc_sessions`)).length, (await q(U.f,`select notes from public.os_cc_sessions`)).length, (await q(U.a2,`select notes from public.os_cc_sessions`)).length]; }, [1,0,0]);
await t('founders see only that it happened', async()=>Object.keys((await one(U.f,`select public.os_cc_overview('2026-12-01') o`)).o[0]).sort(), ['held_on','manager','member']);
await refused('a manager cannot log a CC with someone they do not manage', ()=>q(U.r,`select public.os_cc_save(null,$1,'2027-01-03','{}'::jsonb)`,[P.a1]), /manager logs/);
await t('the member adds their own note only', async()=>{ await q(U.a1,`select public.os_cc_save($1,null,null,'{"member_note":"Thanks","notes":"changed"}'::jsonb)`,[C]); return await one(U.y,`select notes, member_note from public.os_cc_sessions where id=$1`,[C]); }, {notes:'Feeling stretched by exams',member_note:'Thanks'});

// ── Recruitment requests
let RR;
await t('Operations manager sends a recruitment request', async()=>{ RR=(await one(U.r,`select public.os_rr_submit('DIV-02','additional','Event Associate',2,'Organised, available weekends','Run event logistics','Circle sessions double in Feb','2027-02-01') id`)).id; return (await q(U.y,`select role_title, status from public.os_recruitment_requests`)); }, [{role_title:'Event Associate',status:'submitted'}]);
await refused('a manager cannot request for another division', ()=>q(U.r,`select public.os_rr_submit('DIV-05','new_position','X',1,'qualif','respons','because','2027-02-01')`), /division's manager/);
await refused('the requester cannot approve their own request', ()=>q(U.r,`select public.os_rr_decide($1,'approved',null)`,[RR]), /People reviews/);
await refused('declining needs a reason', ()=>q(U.y,`select public.os_rr_decide($1,'declined','')`,[RR]), /reason/);
await t('People approves', async()=>{ await q(U.y,`select public.os_rr_decide($1,'approved','Approved for Feb intake')`,[RR]); return (await one(U.r,`select status, decided_by from public.os_recruitment_requests where id=$1`,[RR])); }, {status:'approved',decided_by:P.y});
await t('apprentices see no recruitment requests', async()=>(await q(U.a3,`select count(*)::int n from public.os_recruitment_requests`))[0].n, 0);

// ── OKR data is kept
await t('OKR tables are still there', async()=>(await db.query(`select to_regclass('public.os_objectives')::text o`)).rows[0].o, 'os_objectives');

// Applying the migration twice changes nothing.
await t('idempotent', async()=>{ await db.exec(readFileSync(dir+'/20270201000000_company_os_peoples_space.sql','utf8')); return 'ok'; }, 'ok');
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
