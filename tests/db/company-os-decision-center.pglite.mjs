// Decision Center (20270125000000) on PGlite, applying every Company OS, careers and recruitment migration in order:
// who may record, prepare and answer decisions; the impact map; explicit confirmation and all-or-nothing financial
// changes; follow-up tasks; notifications to the affected people only; permanent history; revisions; detection and
// capture; and that programme decisions are never listed twice. Not part of `npm test`. Copy next to a PGlite
// install and run:
//   node company-os-decision-center.pglite.mjs <repo>/supabase/migrations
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
const nowS=()=>Math.floor(Date.now()/1000);
async function q(uid,sql,p=[]){ await db.exec('begin'); try{ await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:uid,role:'authenticated',session_id:SESS[uid],aal:uid===U.f?'aal2':'aal1',amr:[{method:'oauth',timestamp:nowS()-60}]})]); await db.exec('set local role authenticated'); const r=await db.query(sql,p); await db.exec('commit'); return r.rows;}catch(e){await db.exec('rollback'); throw e;} }
const t=async(n,fn,want)=>{try{const g=JSON.stringify(await fn()); g===JSON.stringify(want)?ok(n):bad(n,g)}catch(e){bad(n,e.message)}};
const denied=async(n,fn,re=/./)=>{try{const r=await fn(); bad(n,'allowed: '+JSON.stringify(r))}catch(e){re.test(e.message)?ok(n):bad(n,e.message)}};

const U={f:'00000000-0000-0000-0000-00000000000f',f2:'00000000-0000-0000-0000-0000000000f2',ops:'00000000-0000-0000-0000-0000000000a1',gro:'00000000-0000-0000-0000-0000000000a2',m:'00000000-0000-0000-0000-0000000000b1',x:'00000000-0000-0000-0000-0000000000b2'};
const SESS=Object.fromEntries(Object.values(U).map(id=>[id,id.replace(/^00000000/,'5e55a000')]));
const MFA=new Set([U.f,U.f2]);
await db.exec(`insert into auth.users (id,email) values ${Object.entries(U).map(([k,id])=>`('${id}','${k}@example.test')`).join(',')};
 insert into auth.identities (user_id,provider,identity_data) values ${Object.entries(U).map(([k,id])=>`('${id}','google','{"email":"${k}@example.test","email_verified":true}')`).join(',')};
 insert into auth.sessions (id,user_id) values ${Object.values(U).map(id=>`('${SESS[id]}','${id}')`).join(',')};
 insert into auth.mfa_factors (user_id,status) values ('${U.f}','verified'),('${U.f2}','verified');
 insert into public.os_people (id,user_id,full_name,org_role,status,google_account) values
  ('PPL-9001','${U.f}','Founder One','founder','active','f@example.test'),
  ('PPL-9002','${U.f2}','Founder Two','founder','active','f2@example.test'),
  ('PPL-9003','${U.ops}','Ops Manager','manager','active','ops@example.test'),
  ('PPL-9004','${U.gro}','Growth Manager','manager','active','gro@example.test'),
  ('PPL-9005','${U.m}','Ops Associate','member','active','m@example.test'),
  ('PPL-9006','${U.x}','Growth Associate','member','active','x@example.test');
 insert into public.os_person_companies values ('PPL-9001','IEL'),('PPL-9002','IEL'),('PPL-9003','IEL'),('PPL-9004','IEL'),('PPL-9005','IEL'),('PPL-9006','IEL');
 delete from public.os_person_divisions where person_id like 'PPL-90%';
 insert into public.os_person_divisions values ('PPL-9003','DIV-02',true),('PPL-9004','DIV-03',true),('PPL-9005','DIV-02',false),('PPL-9006','DIV-03',false);
 insert into public.os_projects (id,company_code,division_id,name,status,owner_person_id) values ('PRJ-9001','IEL','DIV-02','Course project','Active','PPL-9001');`);
// Finance and work fixtures, written as the service (like a seed).
await db.exec(`
 insert into public.os_fin_products (id,ref,company_code,line,name,class,revenue_model,unit,price,price_status,variable_cost,group_cost,group_size,cost_evidence,cost_basis,fee_pct,upfront_pct,recognise)
   values ('FPR-9001','course.test','IEL','Course','Group class','revenue','subscription','student',1000,'live',100,400,20,'estimate','Assumed 50 a session',3,100,'sale');
 insert into public.os_fin_budgets (id,company_code,project_id,name,period_start,period_end,amount,status) values ('BUD-9001','IEL','PRJ-9001','Course ceiling','2027-01-01','2027-08-31',6000,'approved');
 insert into public.os_documents (id,title,company_code,division_id,doc_type,status,sensitivity,owner_person_id) values ('DOC-9001','Course plan','IEL','DIV-02','PLN','Draft','Internal','PPL-9003');
 insert into public.os_tasks (id,company_code,division_id,project_id,title,owner_person_id,reviewer_person_id,status,priority) values
   ('TSK-9001','IEL','DIV-02','PRJ-9001','Prepare the decision on tutor rates','PPL-9003','PPL-9001','In Progress','P1 Critical'),
   ('TSK-9002','IEL','DIV-02','PRJ-9001','Tutor readiness','PPL-9005',null,'Blocked','P2 High'),
   ('TSK-9003','IEL','DIV-03',null,'Founder: decide the sponsor offer','PPL-9001',null,'Ready','P2 High'),
   ('TSK-9004','IEL','DIV-03',null,'Write the newsletter','PPL-9006',null,'Ready','P3 Normal');
 update public.os_tasks set blocker='Waiting for the rate decision' where id='TSK-9002';`);

const P=(await db.query(`select id from public.os_fin_products where ref='course.test'`)).rows[0].id;
const B=(await db.query(`select id from public.os_fin_budgets where name='Course ceiling'`)).rows[0].id;
const DOC=(await db.query(`select id from public.os_documents where title='Course plan'`)).rows[0].id;
const one=async(uid,sql)=>(await q(uid,sql))[0];
const svc=async(sql)=>(await db.query(sql)).rows;

// Schema
await t('migration is idempotent', async()=>{await db.exec(readFileSync(dir+'/20270125000000_company_os_decision_center.sql','utf8')); return true;}, true);

// A structured decision prepared by a founder
const D=(await one(U.f,`select public.os_decision_save(null, '${JSON.stringify({company_code:'IEL',division_id:'DIV-02',project_id:'PRJ-9001',title:'Tutor rate',question:'Which tutor rate?',priority:'P1 Critical',owner_person_id:'PPL-9003',source_kind:'task',source_ref:'TSK-9001',recommended_option:'A',recommendation:'A keeps margin above 40%',options:[{key:'A',kind:'approve',label:'Approve 75 a session'},{key:'B',kind:'alternative',label:'Keep 50 a session'},{key:'C',kind:'analysis',label:'Request further analysis'},{key:'D',kind:'reject',label:'Reject'}]})}'::jsonb) id`)).id;
await t('decision id is an OD id', async()=>/^OD-\d{4,}$/.test(D), true);
await denied('the same open source cannot be captured twice', ()=>q(U.f,`select public.os_decision_save(null,'{"company_code":"IEL","title":"dup","source_kind":"task","source_ref":"TSK-9001"}'::jsonb)`), /duplicate|unique/);
await denied('an associate cannot record decisions', ()=>q(U.m,`select public.os_decision_save(null,'{"company_code":"IEL","division_id":"DIV-02","title":"x"}'::jsonb)`), /Founders and managers/);
const imp=(o)=>`select public.os_decision_add_impact('${D}','${JSON.stringify(o)}'::jsonb)`;
await t('founder maps the impacts', async()=>{
  await q(U.f, imp({option_key:'A',module:'finance_product',target_ref:P,field:'group_cost',new_value:600,label:'Group class tutor cost per month',sort:1}));
  await q(U.f, imp({option_key:'A',module:'finance_product',target_ref:P,field:'cost_basis',new_value:'Agreed 75 a session',label:'Cost basis',sort:2}));
  await q(U.f, imp({module:'finance_budget',target_ref:B,field:'notes',op:'append',new_value:'Tutor rate decided',label:'Note on the budget',sort:3}));
  await q(U.f, imp({module:'document',target_ref:DOC,field:'drift_findings',op:'flag',new_value:'Tutor rate section is out of date',label:'Course plan out of date',sort:4}));
  await q(U.f, imp({module:'followup',mode:'task',label:'Rewrite the tutor rate section of the course plan',task_title:'Update the course plan with the decided tutor rate',task_owner:'PPL-9003',sort:5}));
  await q(U.f, imp({module:'task',target_ref:'TSK-9002',field:'blocker',new_value:null,label:'Unblock tutor readiness',sort:6}));
  await q(U.f, imp({module:'task',target_ref:'TSK-9001',field:'status',new_value:'Done',label:'Close the source task',sort:7}));
  return (await svc(`select count(*)::int c, count(*) filter (where financial)::int f from public.os_decision_impacts where decision_id='${D}'`))[0];
}, {c:7,f:3});
await denied('a manager cannot map financial changes', ()=>q(U.ops, imp({module:'finance_product',target_ref:P,field:'price',new_value:1,label:'Change the price'})), /Finance/);
await t('a manager can add a non-financial impact to their division decision', async()=>{const id=(await one(U.ops, imp({module:'timeline',mode:'task',label:'Move the launch milestone if needed',sort:9}))).os_decision_add_impact; await q(U.ops,`select public.os_decision_remove_impact(${id})`); return true;}, true);

// Visibility
await t('the preview shows current and new values to a founder', async()=>(await one(U.f,`select (x->'current'->>'value') cur, x->>'new_value' nv from jsonb_array_elements(public.os_decision_preview('${D}','A')) x where x->>'field'='group_cost'`)), {cur:'400',nv:'600'});
await t('a manager without finance access does not see financial values', async()=>(await one(U.ops,`select x->'current' cur, x->'new_value' nv from jsonb_array_elements(public.os_decision_preview('${D}','A')) x where x->>'field'='group_cost'`)), {cur:null,nv:null});
await t('a manager cannot read financial impact rows', async()=>(await one(U.ops,`select count(*)::int c from public.os_decision_impacts where decision_id='${D}' and financial`)).c, 0);
await t('the inbox lists the decision as Pending', async()=>(await one(U.ops,`select status, structured from public.os_decision_inbox where ref='${D}'`)), {status:'Pending',structured:true});

// Answering
await denied('an associate cannot decide', ()=>q(U.m,`select public.os_decision_decide('${D}','choose','A',null,true)`), /founder/);
await denied('a manager cannot make a founder decision', ()=>q(U.ops,`select public.os_decision_decide('${D}','choose','A',null,true)`), /founder/);
await denied('a different option needs a reason', ()=>q(U.f,`select public.os_decision_decide('${D}','choose','B',null,true)`), /why/);
await denied('financial changes need explicit confirmation', ()=>q(U.f,`select public.os_decision_decide('${D}','choose','A',null,false)`), /confirm/);
await t('nothing changed after the refused attempt', async()=>(await svc(`select (select status from public.os_decisions where id='${D}') s, (select group_cost::int from public.os_fin_products where id='${P}') g`))[0], {s:'Proposed',g:400});

// A stale financial value rolls the whole decision back
await db.exec(`update public.os_fin_products set group_cost=450 where id='${P}'`);
await denied('a financial value changed since the proposal blocks the decision', ()=>q(U.f,`select public.os_decision_decide('${D}','choose','A',null,true)`), /cannot be applied safely/);
await t('and nothing at all was applied', async()=>(await svc(`select (select status from public.os_decisions where id='${D}') s, (select count(*)::int from public.os_decision_impacts where decision_id='${D}' and status<>'planned') n, (select status from public.os_tasks where id='TSK-9001') t`))[0], {s:'Proposed',n:0,t:'In Progress'});
await db.exec(`update public.os_fin_products set group_cost=400 where id='${P}'`);

const R=await one(U.f,`select public.os_decision_decide('${D}','choose','A','Margin stays healthy at 8 students',true,'2027-01-04') r`);
await t('approve with confirmation applies the changes', async()=>({s:R.r.status,a:R.r.applied,k:R.r.tasks}), {s:'Approved',a:6,k:1});
await t('the product cost is updated', async()=>(await svc(`select group_cost::int g, cost_basis b from public.os_fin_products where id='${P}'`))[0], {g:600,b:'Agreed 75 a session'});
await t('the previous value is kept on the impact', async()=>(await svc(`select previous_value::text p, applied_value::text a from public.os_decision_impacts where decision_id='${D}' and field='group_cost'`))[0], {p:'400',a:'600'});
await t('the budget gets a note, the amount is unchanged', async()=>(await svc(`select amount::int a, notes like '%${D}: Tutor rate decided' n from public.os_fin_budgets where id='${B}'`))[0], {a:6000,n:true});
await t('the document is flagged out of date', async()=>(await svc(`select drift_findings->0->>'decision' d from public.os_documents where id='${DOC}'`))[0].d, D);
await t('the source task is done and the blocked task unblocked', async()=>(await svc(`select (select status from public.os_tasks where id='TSK-9001') a, (select blocker from public.os_tasks where id='TSK-9002') b`))[0], {a:'Done',b:null});
const FU=(await svc(`select task_id from public.os_decision_impacts where decision_id='${D}' and module='followup'`))[0].task_id;
await t('a follow-up task is created for the manual update', async()=>(await svc(`select owner_person_id o, status s, project_id p from public.os_tasks where id='${FU}'`))[0], {o:'PPL-9003',s:'Ready',p:'PRJ-9001'});
await t('the decision record carries the option, rationale, effective date and announcement', async()=>(await svc(`select final_option o, rationale r, effective_on::text e, decided_by b, announcement like 'What was decided: Tutor rate%' a, implementation_status i from public.os_decisions where id='${D}'`))[0], {o:'A',r:'Margin stays healthy at 8 students',e:'2027-01-04',b:'PPL-9001',a:true,i:'in_progress'});
await t('founders, the division manager and affected task owners are notified', async()=>(await svc(`select array_agg(person_id order by person_id) p from public.os_notifications where kind='decision_made' and entity_id='${D}'`))[0].p, ['PPL-9002','PPL-9003','PPL-9005']);
await t('people outside the decision are not notified', async()=>(await svc(`select count(*)::int c from public.os_notifications where entity_id='${D}' and person_id in ('PPL-9004','PPL-9006')`))[0].c, 0);
await t('the history has the approval and each impact', async()=>(await svc(`select count(*) filter (where action='approved')::int a, count(*) filter (where action='impact_applied')::int i, count(*) filter (where action='impact_task')::int k from public.os_decision_events where decision_id='${D}'`))[0], {a:1,i:6,k:1});
await t('financial before/after values are not copied into the history', async()=>(await svc(`select count(*)::int c from public.os_decision_events where decision_id='${D}' and action='impact_applied' and payload->>'field'='group_cost' and payload->'before' <> 'null'::jsonb`))[0].c, 0);
await denied('history cannot be edited', ()=>db.query(`update public.os_decision_events set note='x' where decision_id='${D}'`), /permanent/);
await denied('a decided item cannot be decided again', ()=>q(U.f,`select public.os_decision_decide('${D}','choose','B','try',true)`), /already/);
await t('closing the follow-up marks the decision Implemented', async()=>{await db.exec(`update public.os_tasks set status='Done' where id='${FU}'`); return (await svc(`select status s, implementation_status i from public.os_decisions where id='${D}'`))[0];}, {s:'Implemented',i:'done'});

// Revising keeps the old decision
const N=(await one(U.f,`select public.os_decision_revise('${D}','Tutors asked for a higher rate') id`)).id;
await t('revision creates a new decision and supersedes the old one', async()=>(await svc(`select (select status from public.os_decisions where id='${D}') o, (select superseded_by_id from public.os_decisions where id='${D}') b, (select supersedes_id from public.os_decisions where id='${N}') s, (select status from public.os_decisions where id='${N}') n`))[0], {o:'Superseded',b:N,s:D,n:'Proposed'});
await t('the old decision keeps its applied values', async()=>(await svc(`select count(*)::int c from public.os_decision_impacts where decision_id='${D}' and status='applied'`))[0].c, 6);
await t('the revision has a fresh impact map based on today', async()=>(await svc(`select expected_value::text e, status from public.os_decision_impacts where decision_id='${N}' and field='group_cost'`))[0], {e:'600',status:'planned'});

// Analysis and rejection
await denied('requesting analysis needs the question', ()=>q(U.f,`select public.os_decision_decide('${N}','choose','C',null)`), /analysis/);
await t('requesting analysis moves it to Under Review and tells the owner', async()=>{await q(U.f,`select public.os_decision_decide('${N}','choose','C','Show the margin at 6 students')`); return (await svc(`select (select status from public.os_decisions where id='${N}') s, (select count(*)::int from public.os_notifications where kind='decision_review' and entity_id='${N}' and person_id='PPL-9003') n`))[0];}, {s:'Under Review',n:1});
await t('rejecting closes it and changes no record', async()=>{await q(U.f,`select public.os_decision_decide('${N}','choose','D','Keep the agreed rate')`); return (await svc(`select (select status from public.os_decisions where id='${N}') s, (select count(*)::int from public.os_decision_impacts where decision_id='${N}' and status='applied') a, (select group_cost::int from public.os_fin_products where id='${P}') g`))[0];}, {s:'Rejected',a:0,g:600});

// A decision recorded before the Decision Center gets the three default choices
const OLD=(await svc(`insert into public.os_decisions (company_code,division_id,decision,status) values ('IEL','DIV-03','Weekly newsletter on Mondays','Proposed') returning id`))[0].id;
await t('an unstructured proposal can be approved with the default option A', async()=>(await one(U.f,`select public.os_decision_decide('${OLD}','choose','A',null) r`)).r.status, 'Implemented');
const DIV=(await svc(`insert into public.os_decisions (company_code,division_id,decision,status,approver) values ('IEL','DIV-03','Growth posting rhythm','Proposed','division_lead') returning id`))[0].id;
await denied('another division manager cannot decide a division decision', ()=>q(U.ops,`select public.os_decision_decide('${DIV}','choose','A',null)`), /manager/);
await t('the division manager decides their division decision', async()=>(await one(U.gro,`select public.os_decision_decide('${DIV}','choose','A',null) r`)).r.status, 'Implemented');

// Detection and capture
await t('tasks that ask for a decision are detected', async()=>(await q(U.f,`select source_ref from public.os_decision_candidates() where source_kind='task' order by 1`)).map(r=>r.source_ref), ['TSK-9003']);
await t('associates do not get candidates', async()=>(await q(U.m,`select count(*)::int c from public.os_decision_candidates()`))[0].c, 0);
const C=(await one(U.f,`select public.os_decision_capture('task','TSK-9003') id`)).id;
await t('capture creates a record and the task stops being a candidate', async()=>({c:(await q(U.f,`select count(*)::int c from public.os_decision_candidates() where source_ref='TSK-9003'`))[0].c, s:(await svc(`select source_kind||':'||source_ref s from public.os_decisions where id='${C}'`))[0].s}), {c:0,s:'task:TSK-9003'});
await t('capturing again returns the same record', async()=>(await one(U.f,`select public.os_decision_capture('task','TSK-9003') id`)).id, C);
await t('approving a captured task decision closes the task', async()=>{await q(U.f,`select public.os_decision_decide('${C}','choose','A',null)`); return (await svc(`select status from public.os_tasks where id='TSK-9003'`))[0].status;}, 'Done');

// Programme decisions are not duplicated
await db.exec(`insert into public.os_projects (id,company_code,division_id,name,status,owner_person_id) values ('PRJ-9002','IEL','DIV-02','Programme','Active','PPL-9001');
  insert into public.os_programmes (project_id,code,name) values ('PRJ-9002','SU','Step Up test');
  insert into public.os_programme_decisions (code,project_id,title,question,priority,status) values ('SU-DEC-901','PRJ-9002','Prices','Which prices?','High','Pending Decision');
  insert into public.os_decisions (company_code,project_id,decision,status) values ('IEL','PRJ-9002','SU-DEC-901 (Proposed) Prices as in the plan','Proposed');
  insert into public.os_tasks (id,company_code,project_id,title,owner_person_id,status,priority) values ('TSK-9010','IEL','PRJ-9002','Decide Step Up prices (SU-DEC-901)','PPL-9001','Ready','P1 Critical');`);
await db.exec(readFileSync(dir+'/20270125000000_company_os_decision_center.sql','utf8'));
await t('the old proposed copy is tagged with its programme code', async()=>(await svc(`select source_ref from public.os_decisions where decision like 'SU-DEC-901 (Proposed)%'`))[0].source_ref, 'SU-DEC-901');
await t('the inbox shows the programme decision once', async()=>(await q(U.f,`select kind, href from public.os_decision_inbox where source_ref='SU-DEC-901'`)), [{kind:'programme',href:'/os/step-up/decisions/SU-DEC-901'}]);
await t('the task naming the programme decision is not a new candidate', async()=>(await q(U.f,`select count(*)::int c from public.os_decision_candidates() where source_ref='TSK-9010'`))[0].c, 0);
await t('deciding it in the register supersedes the copy, closes the task and notifies', async()=>{
  await db.exec(`insert into public.os_decisions (company_code,project_id,decision,rationale,decided_by,decided_on,status,source_link,sensitivity) values ('IEL','PRJ-9002','SU-DEC-901 Prices: A','Fits the model','PPL-9001',current_date,'Approved','/os/gif/decisions/SU-DEC-901','Internal')`);
  return (await svc(`select (select status from public.os_decisions where decision like 'SU-DEC-901 (Proposed)%') o, (select status from public.os_tasks where id='TSK-9010') t, (select count(*)::int from public.os_notifications n join public.os_decisions d on d.id=n.entity_id where d.source_ref='SU-DEC-901' and d.status='Approved' and n.kind='decision_made') k`))[0];
}, {o:'Superseded',t:'Done',k:3});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
