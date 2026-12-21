/* eslint-disable @typescript-eslint/no-require-imports */
// Read-only verification for the linked Accountio project. Never prints credentials.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { Client } = require(path.resolve('.data/pgcheck/node_modules/pg'));
const values = {};
for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
  if (match) values[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
}
const expected = 'vyunvwgtnoluwcygfwua';
const url = new URL(values.DIRECT_URL || values.DATABASE_URL);
assert(url.hostname === 'db.' + expected + '.supabase.co' || url.username === 'postgres.' + expected, 'Wrong database target');
assert(url.hostname === 'db.' + expected + '.supabase.co' || url.hostname.endsWith('.pooler.supabase.com'));
url.search = '';
const caPath = process.env.SUPABASE_DB_CA_CERT || values.SUPABASE_DB_CA_CERT;
const db = new Client({ connectionString: url.toString(), ssl: { rejectUnauthorized: true, ...(caPath ? { ca: fs.readFileSync(caPath, 'utf8') } : {}) }, connectionTimeoutMillis: 12000 });
async function rows(sql) { return (await db.query(sql)).rows; }
async function main() {
  await db.connect();
  try {
    await db.query('BEGIN TRANSACTION READ ONLY');
    const identity = await rows("select current_database() name, current_user role, (select count(*)::int from supabase_migrations.schema_migrations) migrations");
    const versions = fs.readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort().map(n=>n.slice(0,14));
    assert.equal(identity[0].migrations, versions.length);
    assert.deepEqual((await rows("select version from supabase_migrations.schema_migrations order by version")).map(r=>r.version), versions);
    console.log('PASS linked migration history',versions.length);
    const functions=await rows(`select p.proname, p.prosecdef, p.proconfig,
      has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') browser,
      has_function_privilege('service_role',p.oid,'execute') backend
      from pg_proc p where p.pronamespace='public'::regnamespace and left(p.proname,9)='academic_'`);
    assert.equal(functions.length,14);
    for(const fn of functions) assert.ok(fn.prosecdef && !fn.browser && fn.backend && fn.proconfig?.some(x=>x.startsWith('search_path=')),fn.proname);
    const tablesToCheck=['courses','lectures','enrollments','assignments','submissions','questions','quiz_answers','coursework_uploads','learning_resources','learning_resource_files','schedule_change_requests','attendance_records'];
    const protectedTables=await db.query(`select relname from pg_class where relnamespace='public'::regnamespace and relname=any($1)
      and relrowsecurity and not has_table_privilege('authenticated',oid,'select,insert,update,delete')
      and not has_table_privilege('anon',oid,'select,insert,update,delete')`,[tablesToCheck]);
    assert.equal(protectedTables.rowCount,tablesToCheck.length);
    assert.equal((await rows("select id from storage.buckets where not public and id in ('lecture-materials','assignments','submissions','research','exports','certificates','documents')")).length,7);
    assert.equal((await rows("select policyname from pg_policies where schemaname='storage' and tablename='objects' and permissive='RESTRICTIVE' and policyname in ('coursework_server_only','learning_materials_server_only')")).length,2);
    assert.equal((await rows("select 1 from organizations where short_code='ALMSTEST26'")).length,1);
    console.log('PASS academic RPC grants, RLS, private buckets, restrictive storage policies and organization presence');
    const owner = await rows(`select
      (select count(*)::int from public.staff_invitations where staff_role='SUPER_ADMIN') reservations,
      (select count(*)::int from public.staff_invitations where staff_role='SUPER_ADMIN' and provisioned_id is null) pending,
      (select count(*)::int from public.user_profiles p join public.user_roles u on u.user_id=p.id
       join public.roles r on r.id=u.role_id where r.code='SUPER_ADMIN' and r.archived_at is null
       and u.is_active and u.revoked_at is null and u.starts_at<=now()
       and (u.expires_at is null or u.expires_at>now()) and p.account_status='ACTIVE') active_owners`);
    console.log('OWNER_PREFLIGHT reservations=' + owner[0].reservations + ' pending=' + owner[0].pending +
      ' assigned_active_profiles=' + owner[0].active_owners);
    if (values.SUPER_ADMIN_EMAIL) {
      const sameMailbox = await db.query('select count(*)::int n from auth.users where lower(email)=lower($1)', [values.SUPER_ADMIN_EMAIL]);
      console.log('OWNER_PREFLIGHT matching_auth_users=' + sameMailbox.rows[0].n);
      const linkage = await db.query(`select count(*)::int n from public.staff_invitations i
        join auth.users a on lower(a.email)=lower(i.email) and a.id=i.provisioned_id
        join public.user_profiles p on p.id=a.id and p.primary_role_code='SUPER_ADMIN'
        join public.user_roles ur on ur.user_id=p.id and ur.is_active and ur.revoked_at is null
        join public.roles r on r.id=ur.role_id and r.code='SUPER_ADMIN' and r.archived_at is null
        where lower(i.email)=lower($1) and i.staff_role='SUPER_ADMIN' and i.sent_at is not null`, [values.SUPER_ADMIN_EMAIL]);
      console.log('OWNER_PREFLIGHT linked_invitation_profile_role=' + linkage.rows[0].n);
      const state = await db.query(`select p.account_status::text profile_status, p.email_verified profile_email_verified,
        (a.email_confirmed_at is not null) auth_email_confirmed, (a.last_sign_in_at is not null) signed_in,
        (a.invited_at is not null) invited, (i.sent_at is not null) invite_recorded,
        public.active_lms_role(p.id,'SUPER_ADMIN',null) active_owner
        from public.staff_invitations i join auth.users a on a.id=i.provisioned_id
        join public.user_profiles p on p.id=a.id where lower(i.email)=lower($1)`, [values.SUPER_ADMIN_EMAIL]);
      if (state.rows.length) console.log('OWNER_STATE ' + JSON.stringify(state.rows[0]));
    }
    const tables = await rows("select table_name from information_schema.tables where table_schema='public' and table_name in ('staff_invitations','organizations','audit_logs','approval_requests','support_tickets','announcements','user_preferences') order by table_name");
    assert.equal(tables.length, 7);
    console.log('PASS expected 017 schema objects');
    const grants = await rows(`select
      has_table_privilege('anon','public.organizations','SELECT') anon_table,
      has_column_privilege('anon','public.organizations','name','SELECT') anon_name,
      has_column_privilege('anon','public.organizations','contact_email','SELECT') anon_contact,
      has_table_privilege('authenticated','public.organizations','SELECT') auth_table,
      has_column_privilege('authenticated','public.organizations','contact_email','SELECT') auth_contact,
      has_table_privilege('service_role','public.audit_logs','INSERT') audit_insert,
      has_table_privilege('service_role','public.audit_logs','UPDATE') audit_update,
      has_table_privilege('service_role','public.audit_logs','DELETE') audit_delete,
      has_table_privilege('service_role','public.audit_logs','TRUNCATE') audit_truncate,
      has_any_column_privilege('service_role','public.audit_logs','UPDATE') audit_column_update`);
    const g = grants[0];
    assert.equal(g.anon_table,false);assert.equal(g.anon_name,true);assert.equal(g.anon_contact,false);
    assert.equal(g.auth_table,false);assert.equal(g.auth_contact,false);
    assert.equal(g.audit_insert,true);assert.equal(g.audit_update,false);assert.equal(g.audit_delete,false);
    assert.equal(g.audit_truncate,false);assert.equal(g.audit_column_update,false);
    console.log('PASS directory column grants and audit effective privileges');
    const f = await rows(`select
      has_function_privilege('anon','public.staff_invitation(uuid,uuid,public.app_role_code,text,text,text,uuid)','EXECUTE') anon_invite,
      has_function_privilege('authenticated','public.staff_invitation(uuid,uuid,public.app_role_code,text,text,text,uuid)','EXECUTE') auth_invite,
      has_function_privilege('service_role','public.staff_invitation(uuid,uuid,public.app_role_code,text,text,text,uuid)','EXECUTE') service_invite,
      has_function_privilege('anon','public.manage_lms_account(uuid,uuid,boolean,text)','EXECUTE') anon_manage,
      has_function_privilege('service_role','public.manage_lms_account(uuid,uuid,boolean,text)','EXECUTE') service_manage`);
    assert.equal(f[0].anon_invite,false);assert.equal(f[0].auth_invite,false);
    assert.equal(f[0].service_invite,true);assert.equal(f[0].anon_manage,false);assert.equal(f[0].service_manage,true);
    console.log('PASS restricted function execution grants');
    const trigger = await rows("select tgname from pg_trigger where tgrelid='public.audit_logs'::regclass and tgname='audit_append_only' and not tgisinternal");
    assert.equal(trigger.length,1);
    console.log('PASS audit append-only trigger installed');
    const {createClient}=require('@supabase/supabase-js');
    assert.equal(values.NEXT_PUBLIC_SUPABASE_URL,'https://'+expected+'.supabase.co');
    const client=createClient(values.NEXT_PUBLIC_SUPABASE_URL,values.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const {rows:[actor]}=await db.query("select id from user_profiles where lower(email::text)=lower($1) and public.active_lms_role(id,'SUPER_ADMIN',null)",[values.SUPER_ADMIN_EMAIL]);
    assert.ok(actor);
    for(const name of ['dashboard','courses','batches','enrollments','schedules','attendance','resources','assignments','quizzes','reports','permissions']){
      const payload=name==='reports'?{action:'preview',format:'CSV',reportType:'progress'}:{action:'list'};
      const {data,error}=await client.rpc('academic_'+name,{actor:actor.id,...(name==='dashboard'?{}:{payload})});
      assert.ok(!error && data,name+' '+(error?.code ?? 'missing result'));
    }
    console.log('PASS owner-scoped read calls via 11 hosted PostgREST functions');
    await db.query('ROLLBACK');
  } finally { await db.end(); }
}
async function checkApi() {
  const base = values.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '');
  assert.equal(new URL(base).hostname, 'vyunvwgtnoluwcygfwua.supabase.co');
  const key = values.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const health = await fetch(base + '/auth/v1/health', { headers: { apikey: key }, signal: AbortSignal.timeout(10000) });
  assert.equal(health.ok, true, 'Auth health failed');
  const directory = await fetch(base + '/rest/v1/organizations?select=id,name&limit=1', {
    headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(10000)
  });
  assert.equal(directory.ok, true, 'Public directory failed');
  const privateColumn = await fetch(base + '/rest/v1/organizations?select=contact_email&limit=1', {
    headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(10000)
  });
  assert.equal(privateColumn.ok, false, 'Confidential column exposed');
  console.log('PASS live Auth health, public directory and confidential-column denial');
}
main().then(checkApi).catch(e => { console.error('Verification failed:', e.code || e.message); process.exitCode=1; });
