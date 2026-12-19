// Windows local integration harness. No .env, remote addresses or existing databases.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const base = path.resolve('.data/pgcheck');
const { Client } = require(path.join(base, 'node_modules/pg'));
const bin = path.join(base, 'node_modules/@embedded-postgres/windows-x64/native/bin');
const dir = fs.mkdtempSync(path.join(base, 'test-'));
const cluster = path.join(dir, 'cluster');
const password = randomUUID();
const port = 50000 + Math.floor(Math.random()*12000);
const run = (file, args) => execFileSync(path.join(bin, file+'.exe'),args,{windowsHide:true,stdio:'ignore'});
const auth = path.join(dir,'pw');
fs.writeFileSync(auth,password+'\n');
const connect = async () => {
  const db = new Client({host:'127.0.0.1', port, database:'postgres', user:'postgres', password, ssl:false});
  await db.connect();
  return db;
};
async function main(){
  try {
    run('initdb',['-D',cluster,'-U','postgres','--pwfile='+auth,'-A','scram-sha-256','--encoding=UTF8','--locale=C']);
  } finally {fs.unlinkSync(auth)}
  run('pg_ctl',['-D',cluster,'-l',path.join(dir,'log'),'-o','-h 127.0.0.1 -p '+port,'-w','start']);
  try {
    const db=await connect();
    db.on('error',()=>{});
    const q=async(sql,args)=>(await db.query(sql,args)).rows;
    await q(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage; create schema extensions;
      create extension citext schema extensions;
      set search_path=public,extensions;
      create table auth.users(id uuid primary key,email text unique, invited_at timestamptz, raw_user_meta_data jsonb, email_confirmed_at timestamptz, deleted_at timestamptz, banned_until timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.role() returns text language sql stable as $$select current_setting('request.jwt.claim.role',true)$$;
      grant usage on schema auth,extensions to anon,authenticated,service_role;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid,bucket_id text,name text);
      create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    `);
    for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()){
      try{await q(fs.readFileSync('supabase/migrations/'+file,'utf8'))}
      catch(e){console.error(file,e.position,e.where);throw e}
    }
    console.log('Loaded actual migrations into isolated PostgreSQL');
    try {await checks(q)} finally {await db.end()}
  } finally {
    run('pg_ctl',['-D',cluster,'-m','fast','-w','stop']);
  }
}
main().catch(e=>{console.error(e.message,e.stderr?.toString(),e.where);process.exitCode=1});
async function checks(q){
 const denied=async(sql,args,code='42501')=>assert.rejects(q(sql,args),{code});
 const service="set role service_role; set request.jwt.claim.role='service_role'";
 const org=randomUUID(), other=randomUUID(),owner=randomUUID(),coordinator=randomUUID(),student=randomUUID();
 const invite="select public.staff_invitation($1,$2,$3,$4,'Test Person',null,$5) as result";
 const reserve=[null,null,'SUPER_ADMIN','owner@example.test',null];
 await q("insert into organizations(id,name,slug,status,contact_email) values($1,'Example','example','ACTIVE','private@example.test'),($2,'Other','other','SUSPENDED',null)",[org,other]);
 for(const role of ['anon','authenticated','service_role']){
   await q('set role '+role);
   for(const statement of ['update audit_logs set action=action','delete from audit_logs','truncate audit_logs']){
     await denied(statement);
   }
   if(role!=='service_role'){
     assert.equal((await q('select id,name,slug,short_code,organization_type,city from organizations')).length,1);
     await denied('select contact_email from organizations');
     await denied('select custom_branding from organizations');
     await denied(invite,reserve);
     await denied('select * from user_profiles');
     await denied('select * from staff_invitations');
     await denied('select * from support_tickets');
   }
   await q('reset role');
 }
 console.log('PASS directory, restricted tables, RPC grants and audit DML');
 await q(service);
 const second=await connect();
 try{
   await second.query(service);
   const outcomes=await Promise.all([q(invite,reserve),second.query(invite,reserve).then(r=>r.rows)]);
   assert.deepEqual(outcomes.map(r=>r[0].result.state).sort(),['pending','send']);
   const nonce=outcomes.find(r=>r[0].result.id)[0].result.id;
   await denied(invite,[null,null,'SUPER_ADMIN','second@example.test',null],'23505');
   const fakeAuth=async(id,email,token)=>{
     await q('reset role');
     await q("insert into auth.users values($1,$2,clock_timestamp(),jsonb_build_object('accountio_invitation',$3::text),now())",[id,email,token]);
     await q(service);
   };
   await fakeAuth(owner,reserve[3],nonce);
   assert.equal((await q(invite,reserve))[0].result.user,owner);
   assert.equal((await q(invite,reserve))[0].result.state,'existing');
   const co=[owner,org,'ORGANIZATION_COORDINATOR','coord@example.test',null];
   await denied(invite,co);
   await q("select public.sync_auth_profile($1)",[owner]);
   const createOrg="select (public.create_organization_for_super_admin($1,'Authorized Test Institute','authorized-test','ATI','INSTITUTE','Test City')).id as id";
   assert.equal((await q(createOrg,[owner])).length,1);
   await denied(createOrg,[owner],'23505');
   const key=(await q(invite,co))[0].result.id;
   await fakeAuth(coordinator,co[3],key);
   await denied(invite,[...co.slice(0,4),randomUUID()],'23505');
   assert.equal((await q(invite,co))[0].result.user,coordinator);
   assert.equal((await q(invite,co))[0].result.state,'existing');
   await q("select public.sync_auth_profile($1)",[coordinator]);
   await denied(createOrg,[coordinator]);
   assert.equal((await q("select public.is_org_coordinator($1,$2) ok",[org,coordinator]))[0].ok,true);
   assert.equal((await q("select public.is_org_coordinator($1,$2) ok",[other,coordinator]))[0].ok,false);
   assert.equal((await q("select count(*)::int n from organization_memberships"))[0].n,1);
   await denied(invite,[coordinator,org,'ORGANIZATION_COORDINATOR','other@example.test',null]);
   await q("reset role");
   await denied("delete from organizations where id=$1",[org]);
   assert.equal((await q('select count(*)::int n from organizations where id=$1',[org]))[0].n,1);
   await denied("update audit_logs set action='tamper'");
   console.log('PASS concurrent owner, pending reservation, interrupted delivery recovery and coordinator scope');
   await q("update organizations set status='ACTIVE' where id=$1",[other]);
   await q("insert into auth.users(id,email,email_confirmed_at) values($1,'student@example.test',now())",[student]);
   await q(service);
   const form={applicantType:'STUDENT',organizationId:other,fullName:'New Student',phone:'123456789',policyConsent:true};
   const register="select public.register_application($1,'student@example.test',$2)";
   await denied(register,[student,{...form,applicantType:'ADMIN'}]);
   await q(register,[student,form]);
   const req=(await q("select id from approval_requests"))[0].id;
   const review="select public.review_application($1,$2,'APPROVED','verified',1)";
   await denied(review,[req,coordinator]);
   await denied(review,[req,owner],'P0001');
   await q("select public.sync_auth_profile($1)",[student]);
   await q(review,[req,owner]);
   await denied(review,[req,owner],'P0001');
   assert.equal((await q("select count(*)::int n from user_roles where user_id=$1",[student]))[0].n,1);
   const announcement=await q("select public.announcement_workspace($1,$2) w",[owner,{action:'create',title:'Registration open',body:'Check your email',targetScope:'ORGANIZATION',organizationId:other,mode:'PUBLISH_NOW'}]);
   assert.equal(announcement[0].w.announcement.status,'PUBLISHED');
   assert.equal((await q("select public.announcement_workspace($1) w",[coordinator]))[0].w.announcements.length,0);
   assert.equal((await q("select public.announcement_workspace($1) w",[student]))[0].w.announcements.length,1);
   assert.equal((await q("select count(*)::int n from notifications where category='ANNOUNCEMENT' and recipient_user_id=$1",[student]))[0].n,1);
   console.log("PASS organization audience and notification creation");
   const ticket=(await q("select public.support_workspace($1,$2) w",[student,{action:'create',category:'TECHNICAL',subject:'Login support',priority:'HIGH',description:'How do I log in?'}]))[0].w.ticket;
   assert.equal((await q('select public.support_workspace($1) w',[coordinator]))[0].w.tickets.length,0);
   await denied("select public.support_workspace($1,$2)",[coordinator,{action:'reply',ticketId:ticket.id,body:'No'}]);
   await q("select public.support_workspace($1,$2)",[owner,{action:'reply',ticketId:ticket.id,body:'Please check email'}]);
   assert.equal((await q('select public.support_workspace($1) w',[student]))[0].w.tickets[0].messages.length,1);
   await q("select public.workspace_settings($1,$2)",[student,{notifications:{supportUpdates:false}}]);
   assert.equal((await q("select public.workspace_settings($1) w",[student]))[0].w.settings.notifications.supportUpdates,false);
   console.log('PASS persisted preferences, support reply and isolated queues');
   console.log('PASS restricted signup, approval rollback, cross-tenant rejection and duplicate review');
   await denied("select public.manage_lms_account($1,$1,true,'block owner')",[owner]);
   await q("select public.manage_lms_account($1,$2,true,'suspend student')",[owner,student]);
   await denied("select public.workspace_settings($1)",[student]);
   await q("select public.manage_lms_account($1,$2,false,'restore student')",[owner,student]);
   await q("reset role");
   for(const change of ["expires_at=now()-interval '1 minute', starts_at=now()-interval '1 day'","revoked_at=now()","starts_at=now()+interval '1 day'"]){
     await q("begin");
     await q("update user_roles set "+change+" where user_id=$1",[coordinator]);
     assert.equal((await q("select public.is_org_coordinator($1,$2) ok",[org,coordinator]))[0].ok,false);
     await q('rollback');
   }
   await q("update user_profiles set account_status='SUSPENDED' where id=$1",[coordinator]);
   assert.equal((await q("select public.is_org_coordinator($1,$2) ok",[org,coordinator]))[0].ok,false);
   console.log('PASS expired, future, revoked and suspended coordinator');
 }finally{await second.end()}
}
