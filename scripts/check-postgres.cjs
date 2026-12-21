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
let port;
const run = (file, args) => execFileSync(path.join(bin, file+'.exe'),args,{windowsHide:true,stdio:'ignore'});
const auth = path.join(dir,'pw');
fs.writeFileSync(auth,password+'\n');
const connect = async () => {
  const db = new Client({host:'127.0.0.1', port, database:'postgres', user:'postgres', password, ssl:false});
  await db.connect();
  return db;
};
async function main(){
  const probe = require('node:net').createServer();
  await new Promise((resolve,reject) => probe.once('error',reject).listen(0,'127.0.0.1',resolve));
  port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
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
      if(file.startsWith('20261213000017_')){
        await q("insert into public.courses(slug,title,description) values ('existing-017','Existing course','Upgrade preservation check')");
      }
    }
    const [prior]=await q("select title,status,owner_organization_id,source_course_id from public.courses where slug='existing-017'");
    assert.deepEqual(prior,{title:'Existing course',status:'DRAFT',owner_organization_id:null,source_course_id:null});
    const fns=await q(`select p.proname, p.prosecdef, p.proconfig,
      has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') browser,
      has_function_privilege('service_role',p.oid,'execute') backend
      from pg_proc p where p.pronamespace='public'::regnamespace and left(p.proname,9)='academic_'`);
    assert.ok(fns.length>=13);
    for(const fn of fns){
      assert.ok(fn.prosecdef && !fn.browser && fn.backend && fn.proconfig?.some(setting=>setting.startsWith('search_path=')),fn.proname);
    }
    console.log('PASS populated 017 upgrade and protected academic functions',fns.length);
    let before;
    const snapshot = async client => (await client.query(`
      SELECT (SELECT count(*) FROM public.courses) AS courses,
       (SELECT count(*) FROM public.enrollments) AS roster,
       (SELECT count(*) FROM public.submission_versions) AS versions,
       (SELECT sum(score) FROM public.grades) AS marks,
       (SELECT count(*) FROM public.quiz_attempts) AS attempts,
       (SELECT count(*) FROM public.audit_logs) AS events,
       (SELECT count(*) FROM public.attendance_records) AS attendance
    `)).rows[0];
    try {
      await checks(q);
      before=await snapshot(db);
    } finally {await db.end()}
    run('pg_ctl',['-D',cluster,'-l',path.join(dir,'log'),'-m','fast','-w','restart']);
    const fresh=await connect();
    try {
      assert.deepEqual(await snapshot(fresh),before);
      assert.equal(Number(before.marks),9);
      console.log('PASS isolated PostgreSQL restart and independent connection persistence');
    } finally {await fresh.end()}
  } finally {
    run('pg_ctl',['-D',cluster,'-m','fast','-w','stop']);
  }
}
main().catch(e=>{console.error(e.stack,e.where);process.exitCode=1});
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
   await academicChecks(q,service,owner,org,other,student,coordinator);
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
// All users and institutions here are synthetic and exist only in this temporary cluster.
async function academicChecks(q,service,owner,org,other,student,coordinator) {
 const call=async(name,who,input={action:'list'})=>(await q('select public.academic_'+name+'($1,$2) result',[who,input]))[0].result;
 const denied=promise=>assert.rejects(promise,{code:'42501'});
 const makeUser=async(kind,scope)=>{
   const id=randomUUID(), email=id+'@example.test';
   await q('reset role');
   await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email]);
   await q(service);
   if(kind==='TEACHER' || kind==='STUDENT'){
     const form={applicantType:kind,organizationId:scope,fullName:'Local Applicant',phone:'123456789',policyConsent:true,
       designation:'Instructor',qualifications:'BS',expertise:'Accounting',experienceYears:3};
     await q('select public.register_application($1,$2,$3)',[id,email,form]);
     const rid=(await q('select id from approval_requests where applicant_user_id=$1',[id]))[0].id;
     await q('select public.sync_auth_profile($1)',[id]);
     const decide="select public.review_application($1,$2,$3,'Review note', $4)";
     if(kind==='TEACHER'){
       await q(decide,[rid,owner,'INFO_REQUESTED',1]);
       const info=await call('application',id);
       assert.equal(info.question,'Review note');
       await call('application',id,{action:'reply',reply:'Instructor details',version:info.version});
       await denied(call('application',id,{action:'reply',reply:'Replay',version:info.version}));
     }
     await q(decide,[rid,kind==='STUDENT'?(scope===other?coB:coordinator):owner,'APPROVED',kind==='STUDENT'?1:3]);
   }else{
     await q('reset role');
     await q("insert into user_profiles(id,email,full_name,display_name,primary_role_code,email_verified,account_status) values($1,$2,'Academic staff','Academic staff',$3,true,'ACTIVE')",[id,email,kind]);
     if(scope) await q("insert into organization_memberships(organization_id,user_id,membership_role,status) values($1,$2,$3,'ACTIVE')",[scope,id,kind==='ADMIN'?'STAFF':'COORDINATOR']);
     await q("insert into user_roles(user_id,role_id,organization_id) select $1,id,$2 from roles where code=$3",[id,scope,kind]);
     await q(service);
   }
   return id;
 };
 await q("set role authenticated");
 for(const table of ['courses','lectures','enrollments','lecture_progress','course_versions','questions','question_options','quiz_answers','coursework_uploads','grades','submissions','submission_files','learning_resource_files']) await denied(q('select * from '+table));
 await denied(call('courses',owner));
 const admin=await makeUser('ADMIN',null),local=await makeUser('ADMIN',org),coB=await makeUser('ORGANIZATION_COORDINATOR',other);
 const teacher=await makeUser('TEACHER',org),teacherB=await makeUser('TEACHER',other),learner=await makeUser('STUDENT',org);
 const inspect={action:'inspect',userId:local,organizationId:org,permissionKey:'courses.create'};
 const control=input=>call('permissions',owner,input);
 const accounts=(await control({action:'list'})).accounts;
 assert.ok(accounts.some(a=>a.id===local) && !accounts.some(a=>a.id===owner));
 await denied(call('permissions',admin,inspect));
 await denied(control({...inspect,userId:owner,organizationId:null}));
 await denied(control({...inspect,organizationId:other}));
 await denied(control({...inspect,permissionKey:'permissions.manage'}));
 assert.equal((await control(inspect)).allowed,true);
 const draft={action:'create',slug:'methods',title:'Research Methods',description:'Study methods',durationWeeks:4,totalSessions:8,trainingHours:12,isFree:true};
 await denied(call('courses',local,draft));
 await denied(call('courses',local,{...draft,ownerOrganizationId:other}));
 const {course}=await call('courses',admin,draft);
 const cid=course.id;
 const change=(who,action,id=cid)=>call('courses',who,{courseId:id,action,title:'Edited title'});
 await assert.rejects(change(owner,'PUBLISHED'),/COURSE_NOT_READY/);
 const mod=(id)=>({action:'create_module',courseId:id,moduleNumber:1,title:'Fundamentals'});
 const moduleId=(await call('curriculum',admin,mod(cid))).module.id;
 const lesson=n=>({action:'create_lecture',courseId:cid,moduleId,lectureNumber:n,weekNumber:1,title:'Lesson '+n,contentMarkdown:'Confidential materials '+n});
 const first=(await call('curriculum',admin,lesson(1))).lecture.id;
 const next=(await call('curriculum',admin,{...lesson(2),prerequisiteLectureId:first})).lecture.id;
 const publish=lectureId=>({action:'update_lecture_status',lectureId,status:'PUBLISHED'});
 for(const id of [first,next])await call('curriculum',owner,publish(id));
 await change(admin,'PUBLISHED');
 const copy=(await call('courses',owner,{...draft,sourceCourseId:cid,slug:'a-copy',ownerOrganizationId:org})).course;
 assert.equal((await call('curriculum',local,{action:'list',courseId:copy.id})).lectures.length,2);
 await denied(call('curriculum',local,mod(cid)));
 await denied(call('curriculum',coB,mod(copy.id)));
 await assert.rejects(call('curriculum',local,{...lesson(3),courseId:copy.id}),{code:'P0002'});
 await change(local,'edit',copy.id);
 await change(local,'ARCHIVED',copy.id);
 await change(local,'RESTORE',copy.id);
 assert.equal((await call('courses',local)).courses.length,1);
 const batch={action:'create',courseId:cid,name:'Mixed cohort',code:'MIX',organizationIds:[org,other],teacherIds:[teacher,teacherB],startDate:'2026-12-01',endDate:'2027-03-01'};
 await denied(call('batches',local,batch));
 const bid=(await call('batches',admin,batch)).batchId;
 assert.equal((await call('batches',local)).batches.length,0);
 await call('batches',admin,{...batch,batchId:bid,action:'edit',name:'New cohort'});
 await call('batches',admin,{action:'status',batchId:bid,status:'ACTIVE'});
 await denied(change(teacher,'ARCHIVED'));
 await denied(change(local,'edit'));
 const enroll=(sid,orgId)=>({action:'enroll',studentId:sid,organizationId:orgId,batchId:bid});
 await denied(call('enrollments',local,enroll(student,other)));
 const link=(await call('enrollments',local,enroll(learner,org))).enrollment;
 await call('enrollments',admin,enroll(student,other));
 await assert.rejects(call('enrollments',admin,enroll(student,other)),{code:'23505'});
 assert.equal((await call('enrollments',local)).enrollments.length,1);
 assert.equal((await q('select public.academic_dashboard($1) d',[local]))[0].d.enrolled,1);
 assert.equal((await q('select public.academic_dashboard($1) d',[admin]))[0].d.enrolled,2);
 assert.equal((await call('courses',learner)).courses.length,1);
 await denied(call('curriculum',learner,{action:'list',courseId:cid}));
 const path=async()=> (await call('roadmap',learner)).courses[0].modules[0].lectures;
 const complete=id=>call('roadmap',learner,{action:'complete_activity',lectureId:id,enrollmentId:link.id});
 assert.equal((await path())[1].contentMarkdown,'');
 await assert.rejects(complete(next),/LECTURE_LOCKED/);
 const resource=await materialChecks(q,service,call,admin,local,learner,teacher,cid,next,copy.id);
 await complete(first);
 const receipt=await call('resources',learner,{action:'download',resourceId:resource});
 assert.equal(receipt.fileName,'lesson.txt');
 assert.equal((await path())[1].contentMarkdown,lesson(2).contentMarkdown);
 await call('enrollments',local,{action:'withdraw',enrollmentId:link.id});
 assert.equal((await call('roadmap',learner)).courses.length,0);
 await denied(call('resources',learner,{action:'download',resourceId:resource}));
 await call('enrollments',local,{action:'restore',enrollmentId:link.id});
 assert.equal((await path())[0].completed,true);
 assert.equal((await q("select count(*)::int n from audit_logs where action='LECTURE_ACTIVITY_COMPLETED'"))[0].n,1);
 await assignmentChecks(q,service,call,teacher,teacherB,learner,student,bid,cid,first,path);
 const separate=(await call('batches',admin,{...batch,name:'One campus',code:'B-ONLY',organizationIds:[other],teacherIds:[teacherB]})).batchId;
 await call('batches',admin,{action:'status',batchId:separate,status:'ACTIVE'});
 const independent=await makeUser('STUDENT',other);
 const otherLink=(await call('enrollments',admin,{...enroll(independent,other),batchId:separate})).enrollment;
 await call('roadmap',independent,{action:'complete_activity',lectureId:first,enrollmentId:otherLink.id});
 await quizChecks(q,service,call,admin,teacher,teacherB,learner,student,bid,cid,first,path,independent);
 await timetableChecks(q,service,admin,local,teacher,teacherB,learner,student,bid,first,org);
 const report=(who,reportType,extra={})=>call('reports',who,{action:'preview',reportType,format:'CSV',...extra});
 assert.equal((await report(coordinator,'students')).total,1);
 assert.equal((await report(admin,'students')).total,3);
 assert.equal((await report(teacher,'students')).total,1);
 assert.equal((await report(local,'students',{studentId:student})).total,0);
 assert.equal((await report(learner,'progress')).rows[0].completed,1);
 assert.equal((await report(learner,'attendance')).rows[0].status,'EXCUSED');
 assert.equal((await report(learner,'quiz-attempts')).total,12);
 await denied(report(learner,'assignments',{studentId:student}));
 const exported=await report(coordinator,'assignments',{action:'export'});
 assert.equal(exported.rows[0].marks,9);
 assert.equal(exported.options.students.length,1);
 assert.equal(exported.exportHistory.length,1);
 assert.equal((await report(coB,'assignments')).total,0);
 assert.equal((await report(coB,'certificates')).exportHistory.length,0);
 console.log('PASS report totals, private filters, course progress, marks and scoped export history');
 const curriculum=await call('curriculum',admin,{action:'list',courseId:copy.id});
 const introduction=curriculum.lectures.find(l=>l.lecture_number===1);
 const followup=curriculum.lectures.find(l=>l.lecture_number===2);
 await call('curriculum',admin,publish(introduction.id));
 await change(admin,'PUBLISHED',copy.id);
 const single=(await call('batches',admin,{...batch,courseId:copy.id,name:'Dedicated cohort',code:'A-ONLY',organizationIds:[org],teacherIds:[teacher]})).batchId;
 await call('batches',admin,{action:'status',batchId:single,status:'ACTIVE'});
 await call('enrollments',local,{...enroll(learner,org),batchId:single});
 await denied(call('curriculum',teacherB,publish(followup.id)));
 await call('curriculum',teacher,publish(followup.id));
 const publishedPath=(await call('roadmap',learner)).courses.find(c=>c.id===copy.id);
 assert.equal(publishedPath.modules[0].lectures.length,2);
 assert.equal(publishedPath.modules[0].lectures[1].unlocked,false);
 console.log('PASS dedicated course teacher publication, denied unrelated teacher and retained prerequisite');
 const restrict={...inspect,action:'change',effect:'DENY',previousVersion:null,reason:'Owner scope test'};
 const restricted=await control(restrict);
 assert.equal(restricted.allowed,false);
 await denied(change(local,'edit',copy.id));
 await assert.rejects(control(restrict),{code:'40001'});
 await assert.rejects(control({...restrict,expiresAt:'2040-01-01'}),{code:'23514'});
 const restored=await control({...restrict,effect:'INHERIT',previousVersion:restricted.previousVersion});
 assert.equal(restored.allowed,true);
 assert.equal(restored.history.length,2);
 console.log('PASS owner permission denial, stale edit protection, inheritance, audit and service enforcement');
 await q('reset role');
 await q("update user_permission_overrides set expires_at=null where user_id=$1",[local]);
 // Existing override reactivated only in this isolated expiry test.

 await q(service);
 await denied(change(local,'edit',copy.id));
 await q('reset role');
 await q("update user_permission_overrides set expires_at=now()-interval '1 day' where user_id=$1",[local]);
 await q(service);
 await change(local,'edit',copy.id);
 await q('reset role');
 await q("alter table audit_logs add constraint simulate_failure check(action<>'COURSE_CREATED') not valid");
 await q(service);
 await assert.rejects(call('courses',owner,{...draft,slug:'rollback'}),{code:'23514'});
 assert.equal((await q("select id from courses where slug='rollback'")).length,0);
 await q('reset role');
 console.log('PASS applications and replies, course copies, curriculum, scoped managers, mixed roster, withdrawals, roadmap locks, audit rollback');
}

async function timetableChecks(q,service,admin,local,teacher,peer,learner,other,bid,lecture,org) {
 const schedule=async(who,payload={action:'list'})=>(await q('select academic_schedules($1,$2) result',[who,payload]))[0].result;
 const attendance=async(who,payload={action:'list'})=>(await q('select academic_attendance($1,$2) result',[who,payload]))[0].result;
 const spec={action:'create',title:'Class one',batchId:bid,teacherId:teacher,lectureId:lecture,recurrenceWeeks:2,
  startsAt:'2026-12-10T06:00:00Z',endsAt:'2026-12-10T07:00:00Z',deliveryMode:'IN_PERSON',classroomLocation:'Room 1'};
 await assert.rejects(schedule(local,spec),{code:'42501'});
 assert.equal((await schedule(teacher)).batches.length,1);
 const created=await schedule(admin,spec);
 assert.equal(created.classes.length,2);
 await assert.rejects(schedule(teacher,{...spec,startsAt:'2026-12-03T06:00:00Z',endsAt:'2026-12-03T07:00:00Z'}),/SCHEDULE_CONFLICT/);
 assert.equal((await schedule(learner)).classes.length,2);
 assert.equal((await schedule(peer)).classes.length,0);
 const classId=created.classes[0].id;
 const proposal={action:'request_reschedule',classId,startsAt:'2026-12-12T06:00:00Z',endsAt:'2026-12-12T07:00:00Z',reason:'Schedule conflict'};
 const {requestId}=await schedule(teacher,proposal);
 await assert.rejects(schedule(teacher,proposal),{code:'23505'});
 await assert.rejects(schedule(peer,proposal),{code:'42501'});
 assert.equal((await schedule(learner)).scheduleChangeRequests.length,0);
 assert.equal((await schedule(admin)).scheduleChangeRequests.length,1);
 await schedule(admin,{action:'review_reschedule',classId,requestId,decision:'APPROVED',reason:'Time slot is free'});
 assert.equal(new Date((await schedule(learner)).classes[0].startsAt).toISOString(),'2026-12-12T06:00:00.000Z');
 await schedule(admin,{action:'cancel',classId:created.classes[1].id,reason:'Holiday'});
 await q('reset role');
 await q("update scheduled_classes set starts_at=now()-interval '1 minute',ends_at=now()+interval '1 hour' where id=$1",[classId]);
 await q(service);
 const start={action:'start_session',scheduledClassId:classId};
 await assert.rejects(attendance(peer,start),{code:'42501'});
 const sessionId=(await attendance(teacher,start)).session.id;
 await assert.rejects(attendance(teacher,start),/CLASS_UNAVAILABLE/);
 await attendance(teacher,{action:'issue_qr',sessionId});
 const scan=(who,oid)=>q("insert into attendance_records(session_id,student_id,organization_id,status,qr_token_hash,recorded_by) values($1,$2,$3,'PRESENT','synthetic',$2)",[sessionId,who,oid]);
 await assert.rejects(scan(other,org),{code:'42501'});
 await scan(learner,org);
 await assert.rejects(scan(learner,org),{code:'23505'});
 assert.equal((await attendance(learner)).sessions[0].sessionCode,null);
 assert.equal((await attendance(learner)).records.length,1);
 assert.equal((await attendance(other)).records.length,0);
 assert.equal((await attendance(teacher)).sessions[0].presentCount,1);
 assert.equal((await q("select count(*)::int n from audit_logs where action='ATTENDANCE_QR_CHECKIN'"))[0].n,1);
 const change={action:'correct_record',sessionId,studentId:learner,status:'EXCUSED',reason:'Documented leave'};
 await assert.rejects(attendance(local,change),{code:'42501'});
 await attendance(admin,change);
 assert.equal((await attendance(learner)).records[0].status,'EXCUSED');
 await attendance(teacher,{action:'close_session',sessionId});
 await assert.rejects(scan(learner,org),{code:'42501'});
 await schedule(teacher,{action:'complete',classId});
 console.log('PASS recurring class rollback, reschedule approval, attendance scope, QR duplicate, correction and closure');
}

async function materialChecks(q,service,call,admin,local,learner,teacher,cid,next,copy) {
 const spec={courseId:cid,entityType:'LECTURE',entityId:next,category:'Exercises',description:'Chapter 2',publicationStatus:'PUBLISHED'};
 const note={...spec,action:'create_note',content:'For enrolled students'};
 await assert.rejects(call('resources',local,note),{code:'42501'});
 await assert.rejects(call('resources',teacher,note),{code:'42501'});
 await assert.rejects(call('resources',admin,{...note,courseId:copy}),{code:'23514'});
 const id=(await call('resources',admin,note)).resource.id;
 await call('resources',admin,{action:'archive',resourceId:id});
 await call('resources',admin,{action:'restore',resourceId:id});
 const files={...spec,action:'prepare',size:50,fileName:'lesson.txt',checksum:'a'.repeat(64),mime:'text/plain'};
 await assert.rejects(call('resources',admin,{...files,size:60*1024*1024}),/FILE_TOO_LARGE/);
 const slot=await call('resources',admin,files);
 const upload={...spec,action:'upload',uploadId:slot.uploadId};
 await assert.rejects(call('resources',admin,upload),{code:'P0002'});
 await q('reset role');
 await q("insert into storage.objects(bucket_id,name) values('lecture-materials',$1)",[slot.objectName]);
 await q(service);
 const resource=(await call('resources',admin,upload)).resource;
 assert.equal(resource.currentVersion,1);
 await assert.rejects(call('resources',admin,upload),{code:'P0002'});
 assert.equal((await call('resources',learner)).resources.length,0);
 const own=await call('resources',admin);
 assert.equal(own.resources.length,2);
 assert.ok(!JSON.stringify(own).includes(slot.objectName));
 await assert.rejects(call('resources',learner,{action:'download',resourceId:resource.id}),{code:'42501'});
 console.log('PASS resource parent scope, private upload reservations, locked content and hidden object paths');
 return resource.id;
}
async function assignmentChecks(q,service,call,teacher,peer,learner,other,bid,cid,first,path) {
 const act=(actor,action,details={})=>call('assignments',actor,{action,...details});
 const work={batchId:bid,courseId:cid,lectureId:first,title:'Private work',status:'DRAFT',
   dueAt:new Date(Date.now()+86400000).toISOString(),instructionsMarkdown:'Send a text file',maxMarks:10,
   isMandatory:true,allowLateSubmissions:false,allowResubmission:true,rubricCriteria:[{criterion:'Quality',maxScore:10}],
   deliverables:[{fieldKey:'text',label:'Document',allowedExtensions:['.txt'],maxFileSizeMb:2,isRequired:true}]};
 const file={fieldKey:'text',fileName:'work.txt',sizeBytes:3,mime:'text/plain',checksum:'x'};
 const upload=async(actor,scope)=>{
  const [slot]=(await act(actor,'prepare',{...scope,files:[file]})).uploads;
  await q('reset role');
  await q('insert into storage.objects(bucket_id,name) values($1,$2)',[slot.bucket,slot.objectName]);
  await q(service);
  return [{...file,uploadId:slot.id}];
 };
 const {assignment}=await act(teacher,'create',{...work,files:await upload(teacher,{batchId:bid})});
 const key={assignmentId:assignment.id};
 assert.equal((await act(learner,'list')).assignments.length,0);
 await act(teacher,'edit_draft',{...work,...key,title:'Edited'});
 await assert.rejects(act(peer,'publish',key),{code:'42501'});
 await act(teacher,'publish',key);
 assert.equal((await path())[1].unlocked,false);
 const view=(await act(learner,'list')).assignments[0];
 assert.equal(view.title,'Edited');
 const ref=view.referenceFiles[0].downloadUrl.split('=')[1];
 assert.equal((await act(learner,'download',{reference:ref})).bucket,'assignments');
 await act(learner,'save_draft',{...key,files:await upload(learner,key)});
 assert.equal((await act(teacher,'list')).submissions.length,0);
 await assert.rejects(act(learner,'submit',{...key,files:[]}),{code:'23514'});
 const files=await upload(learner,key);
 const race=await connect();
 let submissionId,version;
 try {
  await race.query(service);
  const results=await Promise.allSettled([
   act(learner,'submit',{...key,files}),
   race.query('select public.academic_assignments($1,$2) result',[learner,{action:'submit',...key,files}]).then(r=>r.rows[0].result)
  ]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'40001');
  ({submissionId,version}=results.find(r=>r.status==='fulfilled').value);
 } finally {await race.end()}
 await assert.rejects(act(learner,'submit',{...key,files}),{code:'40001'});
 const sub=(await act(teacher,'list')).submissions[0];
 assert.equal(sub.versions.length,1);
 const download={file:sub.versions[0].files[0].downloadUrl.split('=')[1]};
 for(const actor of [other,peer]) await assert.rejects(act(actor,'download',download),{code:'42501'});
 assert.equal((await act(teacher,'download',download)).bucket,'submissions');
 const grade={submissionId,version,score:9,feedback:'Good work',rubric:[{criterion:'Quality',score:9,maxScore:10}]};
 await assert.rejects(act(peer,'grade',grade),{code:'42501'});
 await act(teacher,'request_revision',{submissionId,version,feedback:'Revise'});
 await act(learner,'submit',{...key,files:await upload(learner,key)});
 await assert.rejects(act(teacher,'grade',grade),{code:'40001'});
 await assert.rejects(act(teacher,'grade',{...grade,version:3,score:10}),{code:'23514'});
 await act(teacher,'save_grade',{...grade,version:3});
 assert.equal((await act(teacher,'list')).submissions[0].gradeDraft.score,9);
 assert.equal((await act(learner,'list')).submissions[0].gradeDraft,null);
 assert.equal((await act(learner,'list')).submissions[0].score,null);
 await act(teacher,'grade',{...grade,version:3});
 const mine=(await act(learner,'list')).submissions[0];
 assert.equal(mine.score,9);
 assert.equal(mine.versions.length,3);
 assert.equal((await path())[1].unlocked,true);
 await act(teacher,'archive',key);
 await assert.rejects(act(learner,'download',download),{code:'P0002'});
 console.log('Assignment scope, draft, storage metadata, submit, revision, grading and progression passed');
}
async function quizChecks(q,service,call,admin,teacher,peer,learner,other,bid,cid,first,path,independent) {
 const act=(actor,action,details={})=>call('quizzes',actor,{action,...details});
 const input={courseId:cid,questionType:'SINGLE_MCQ',topic:'Arithmetic',marks:4,difficulty:'EASY',prompt:'One plus one?',
  options:[{key:'A',text:'Two',isCorrect:true},{key:'B',text:'Three',isCorrect:false}],correctAnswer:'',explanation:'Protected key'};
 const {question}=await act(teacher,'create_question',input);
 const qid=question.id;
 const duplicate=await act(teacher,'duplicate_question',{questionId:qid});
 await act(teacher,'archive_question',{questionId:duplicate.question.id});
 await act(teacher,'edit_question',{...input,questionId:qid});
 assert.equal((await act(teacher,'list')).questions.length,1);
 const quiz={courseId:cid,batchId:bid,lectureId:first,timeLimitMinutes:5,isMandatory:true,title:'Numbers',questionIds:[qid]};
 const {quiz:{id:quizId}}=await act(teacher,'create_quiz',{...quiz,status:'DRAFT'});
 assert.equal((await act(learner,'list')).quizzes.length,0);
 await act(teacher,'publish_quiz',{quizId});
 assert.equal((await act(independent,'list')).quizzes.length,0);
 assert.equal((await call('roadmap',independent)).courses[0].modules[0].lectures[1].unlocked,true);
 await assert.rejects(act(independent,'start_attempt',{quizId}),{code:'P0002'});
 assert.equal((await path())[1].unlocked,false);
 await assert.rejects(act(teacher,'edit_question',{...input,questionId:qid}),/QUESTION_IN_USE/);
 const list=await act(learner,'list');
 assert.equal(list.questions.length,0);
 const max=list.quizzes[0].effectiveAttemptLimit;
 assert.equal(max,10);
 for(let i=0;i<max;i++){
  const start=await act(learner,'start_attempt',{quizId});
  assert.doesNotMatch(JSON.stringify(start),/isCorrect|correctAnswer|Protected key/);
  const attemptId=start.attempt.id;
  if(!i){
   await assert.rejects(act(learner,'start_attempt',{quizId}),{code:'40001'});
   await assert.rejects(act(other,'resume_attempt',{attemptId}),{code:'P0002'});
   await act(learner,'save_answers',{attemptId,answers:{[qid]:'B'}});
   assert.equal((await act(learner,'resume_attempt',{attemptId})).attempt.answers[qid],'B');
   await q('reset role');
   await q("update public.quiz_attempts set expires_at=now()-interval '1 second' where id=$1",[attemptId]);
   await q(service);
  }
  const failed=await act(learner,'submit_attempt',{attemptId,answers:{[qid]:i?'B':'A'}});
  assert.equal(failed.timeExpired,i===0);
  assert.equal(failed.result.passed,false);
 }
 await assert.rejects(act(learner,'start_attempt',{quizId}),/QUIZ_UNAVAILABLE/);
 const {approval}=await act(learner,'request_reset',{quizId,reason:'Practice completed'});
 const decision={requestId:approval.id,expectedVersion:approval.version,reason:'Work checked',decision:'APPROVED'};
 await assert.rejects(act(teacher,'review_reset',decision),{code:'42501'});
 await act(admin,'review_reset',decision);
 await assert.rejects(act(admin,'review_reset',decision),{code:'40001'});
 const granted=await act(learner,'list');
 assert.equal(granted.attempts.length,max);
 assert.equal(granted.quizzes[0].effectiveAttemptLimit,20);
 const {attempt}=await act(learner,'start_attempt',{quizId});
 assert.equal((await act(learner,'submit_attempt',{attemptId:attempt.id,answers:{[qid]:'A'}})).result.passed,true);
 assert.equal((await path())[1].unlocked,true);
 const written=(await act(teacher,'create_question',{...input,questionType:'CODING',options:[]})).question;
 const second=await act(teacher,'create_quiz',{...quiz,questionIds:[written.id]});
 const attemptId=(await act(learner,'start_attempt',{quizId:second.quiz.id})).attempt.id;
 const pending=await act(learner,'submit_attempt',{attemptId,answers:{[written.id]:'return 2'}});
 assert.equal(pending.attempt.scorePercentage,null);
 assert.equal((await path())[1].unlocked,false);
 const review={attemptId,scores:{[written.id]:4},feedback:'Correct'};
 await assert.rejects(act(peer,'grade_attempt',review),{code:'42501'});
 await act(teacher,'grade_attempt',review);
 assert.equal((await act(learner,'list')).attempts.find(a=>a.id===attemptId).teacherFeedback,'Correct');
 assert.equal((await path())[1].unlocked,true);
 await act(teacher,'archive_quiz',{quizId});
 console.log('PASS quiz authoring, key isolation, timing, autosave, reset grant, manual grading and progression');
}
