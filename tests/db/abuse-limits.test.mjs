import test from 'node:test';
import assert from 'node:assert/strict';
import {databaseSuite} from '../helpers/database.mjs';
const withDatabase=databaseSuite({seedCatalog:true});

for(const previous of [{daily:2000,minute:10,disabled:false},{daily:20,minute:2,disabled:true}]){
 test(`upgrade preserves counters and ${previous.disabled?'disabled/lower':'enabled/higher'} operator settings safely`,async()=>withDatabase(async c=>{
  const {rows:[config]}=await c.query('SELECT * FROM app.ai_runtime_config');
  assert.equal(config.daily_cap,Math.min(previous.daily,100));
  assert.equal(config.attempts_per_minute,Math.min(previous.minute,6));
  assert.equal(config.disabled,previous.disabled);
  assert.equal(Number((await c.query('SELECT sum(reserved_units) n FROM app.provider_budget')).rows[0].n),1000);
  assert.equal((await c.query('SELECT count(*)::int n FROM app.inference_attempts')).rows[0].n,1);
  await c.query('UPDATE app.ai_runtime_config SET disabled=false');
  await c.query('SET LOCAL ROLE service_role');
  assert.equal((await admit(c,'upgrade-owner',8,'upgrade-existing-0001')).replay,true);
  await denied(c,()=>admit(c,'upgrade-next',9,'upgrade-new-turn-0001'),'PROVIDER_BUDGET_EXHAUSTED');
 },{beforeMigration:async(c,name)=>{
  if(name!=='20261222010000_inference_abuse_limits.sql')return;
  for(const [subject,i] of [['upgrade-owner',8],['upgrade-next',9]]){
   await c.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES($1,$2,20)',[subject,subject+'@example.test']);
   await c.query('SELECT public.create_chat_conversation($1,$2,$3)',[subject,null,conversation(i)]);
  }
  await c.query('UPDATE app.ai_runtime_config SET disabled=false,daily_cap=$1,attempts_per_minute=$2',[previous.daily,previous.minute]);
  const result=await admit(c,'upgrade-owner',8,'upgrade-existing-0001');
  await c.query('SELECT public.refund_ai_operation($1)',[result.operation_id]);
  await c.query("INSERT INTO app.provider_budget SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date-i,CASE WHEN i=10 THEN 99 ELSE 100 END,2000 FROM generate_series(1,10) i");
  await c.query('UPDATE app.ai_runtime_config SET disabled=$1',[previous.disabled]);
 }}));
}
const poi='00000000-0000-4000-8000-000000000001';
const conversation=i=>`30000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
async function setup(c,subject='limit-owner',i=1){
  await c.query('RESET ROLE');
  await c.query("INSERT INTO public.profiles(id,email,credit_balance) VALUES($1,$2,20) ON CONFLICT DO NOTHING",[subject,subject+'@example.test']);
  await c.query('UPDATE app.ai_runtime_config SET disabled=false');
  await c.query('SET LOCAL ROLE service_role');
  await c.query('SELECT public.create_chat_conversation($1,$2,$3)',[subject,poi,conversation(i)]);
}
async function admit(c,subject='limit-owner',i=1,key='launch-turn-00000001'){
  return (await c.query('SELECT public.admit_chat_turn($1,$2,$3,$4,$5) AS data',[subject,conversation(i),key,'fingerprint','Tell me the story'])).rows[0].data;
}
async function denied(c,action,code){
  await c.query('SAVEPOINT rejected');
  await assert.rejects(action,error=>error.message===code);
  await c.query('ROLLBACK TO SAVEPOINT rejected');
}

test('one pending inference per user across different conversations',async()=>withDatabase(async c=>{
  await setup(c);await setup(c,'limit-owner',2);
  await admit(c);
  await denied(c,()=>admit(c,'limit-owner',2,'launch-turn-00000002'),'RATE_LIMITED');
}));

test('global concurrency admits five different users and rejects a sixth',async()=>withDatabase(async c=>{
  for(let i=1;i<=6;i++)await setup(c,'global-owner-'+i,i);
  for(let i=1;i<=5;i++)await admit(c,'global-owner-'+i,i);
  await denied(c,()=>admit(c,'global-owner-6',6),'RATE_LIMITED');
  await c.query('RESET ROLE');
  assert.equal((await c.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,5);
  assert.equal((await c.query("SELECT credit_balance FROM public.profiles WHERE id='global-owner-6'")).rows[0].credit_balance,20);
}));

test('global rolling minute counts refunded attempts across users',async()=>withDatabase(async c=>{
  for(let i=1;i<=11;i++){
    await setup(c,'burst-owner-'+i,i);
    if(i===11){await denied(c,()=>admit(c,'burst-owner-'+i,i),'RATE_LIMITED');break;}
    const result=await admit(c,'burst-owner-'+i,i);
    await c.query('SELECT public.refund_ai_operation($1)',[result.operation_id]);
  }
}));

test('1,000 historical reservations stop inference even on a fresh UTC day',async()=>withDatabase(async c=>{
  await setup(c);await c.query('RESET ROLE');
  await c.query("INSERT INTO app.provider_budget(day,reserved_units,cap_units) SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date-i,100,100 FROM generate_series(1,10) i");
  await c.query('SET LOCAL ROLE service_role');
  await denied(c,()=>admit(c),'PROVIDER_BUDGET_EXHAUSTED');
  await c.query('RESET ROLE');
  assert.equal((await c.query('SELECT count(*)::int n FROM app.ai_operations')).rows[0].n,0);
}));

test('expired pending turns cannot bypass the global burst gate',async()=>withDatabase(async c=>{
  await setup(c);await admit(c);await c.query('RESET ROLE');
  await c.query("UPDATE app.chat_turns SET expires_at=clock_timestamp()-interval '1 second'");
  await c.query("INSERT INTO app.inference_attempts SELECT gen_random_uuid(),clock_timestamp(),clock_timestamp()-interval '1 second' FROM generate_series(1,9)");
  await c.query('SET LOCAL ROLE service_role');
  await denied(c,()=>admit(c,'limit-owner',1,'launch-after-expiry-0001'),'RATE_LIMITED');
}));

test('deleting operation history cannot free unexpired global slots',async()=>withDatabase(async c=>{
  for(let i=1;i<=6;i++)await setup(c,'deleted-owner-'+i,i);
  for(let i=1;i<=5;i++)await admit(c,'deleted-owner-'+i,i);
  await c.query('RESET ROLE');
  await c.query('DELETE FROM public.credit_entries');await c.query('DELETE FROM app.ai_operations');
  await c.query('SET LOCAL ROLE service_role');
  await denied(c,()=>admit(c,'deleted-owner-6',6),'RATE_LIMITED');
}));

test('launch per-user rate cannot be configured above six',async()=>withDatabase(async c=>{
  await denied(c,()=>c.query('UPDATE app.ai_runtime_config SET attempts_per_minute=7'),'new row for relation "ai_runtime_config" violates check constraint "ai_runtime_config_attempts_per_minute_check"');
}));

test('launch inference daily allowance defaults to 100 and remains disabled',async()=>withDatabase(async c=>{
  const {rows:[config]}=await c.query('SELECT * FROM app.ai_runtime_config');
  assert.equal(config.daily_cap,100);
  assert.equal(config.disabled,true);
}));

for(const boundary of ['daily','lifetime'])test(`last ${boundary} slot admits once; refund and replay never restore it`,async()=>withDatabase(async c=>{
  await setup(c);await setup(c,'next-owner',2);await c.query('RESET ROLE');
  if(boundary==='daily')await c.query("INSERT INTO app.provider_budget VALUES((clock_timestamp() AT TIME ZONE 'UTC')::date,99,100)");
  else await c.query("INSERT INTO app.provider_budget SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date-i,CASE WHEN i=10 THEN 99 ELSE 100 END,100 FROM generate_series(1,10) i");
  await c.query('SET LOCAL ROLE service_role');
  const first=await admit(c);
  await c.query('SELECT public.refund_ai_operation($1)',[first.operation_id]);
  assert.equal((await admit(c)).replay,true);
  await denied(c,()=>admit(c,'next-owner',2),'PROVIDER_BUDGET_EXHAUSTED');
  await c.query('RESET ROLE');
  assert.equal(Number((await c.query('SELECT sum(reserved_units) n FROM app.provider_budget')).rows[0].n),boundary==='daily'?100:1000);
  assert.equal((await c.query('SELECT count(*)::int n FROM app.inference_attempts')).rows[0].n,1);
}));

test('six refunded attempts consume the user minute allowance',async()=>withDatabase(async c=>{
  await setup(c);
  for(let i=0;i<6;i++){
    const result=await admit(c,'limit-owner',1,'user-rate-attempt-000'+i);
    await c.query('SELECT public.refund_ai_operation($1)',[result.operation_id]);
  }
  await denied(c,()=>admit(c,'limit-owner',1,'user-rate-seventh-0001'),'RATE_LIMITED');
}));

test('missing protection config fails closed and private admission cannot bypass limits',async()=>withDatabase(async c=>{
  await setup(c);await c.query('RESET ROLE');
  for(const role of ['anon','authenticated','service_role']){
    const {rows:[acl]}=await c.query("SELECT has_function_privilege($1,'app.admit_chat_turn(text,uuid,text,text,text)','EXECUTE') allowed",[role]);
    assert.equal(acl.allowed,false);
  }
  assert.equal((await c.query("SELECT relrowsecurity FROM pg_class WHERE oid='app.inference_attempts'::regclass")).rows[0].relrowsecurity,true);
  await c.query('DELETE FROM app.ai_runtime_config');await c.query('SET LOCAL ROLE service_role');
  await denied(c,()=>admit(c),'AI_DISABLED');
}));

test('late attempt-history write failure rolls back wallet, daily budget and messages',async()=>withDatabase(async c=>{
  await setup(c);await c.query('RESET ROLE');
  await c.query("CREATE FUNCTION app.reject_attempt_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FIXTURE_WRITE_FAILURE'; END $$");
  await c.query('CREATE TRIGGER reject_attempt BEFORE INSERT ON app.inference_attempts FOR EACH ROW EXECUTE FUNCTION app.reject_attempt_fixture()');
  await c.query('SET LOCAL ROLE service_role');await denied(c,()=>admit(c),'FIXTURE_WRITE_FAILURE');await c.query('RESET ROLE');
  assert.equal((await c.query("SELECT credit_balance FROM public.profiles WHERE id='limit-owner'")).rows[0].credit_balance,20);
  for(const table of ['app.ai_operations','app.provider_budget','app.inference_attempts','public.messages','public.credit_entries']){
    assert.equal((await c.query('SELECT count(*)::int n FROM '+table)).rows[0].n,0);
  }
}));

test('expired global leases and minute history allow a new admission',async()=>withDatabase(async c=>{
  for(let i=1;i<=6;i++)await setup(c,'expire-owner-'+i,i);
  for(let i=1;i<=5;i++)await admit(c,'expire-owner-'+i,i);
  await c.query('RESET ROLE');
  await c.query("UPDATE app.inference_attempts SET expires_at=clock_timestamp()-interval '1 second',admitted_at=clock_timestamp()-interval '61 seconds'");
  await c.query('SET LOCAL ROLE service_role');assert.equal((await admit(c,'expire-owner-6',6)).replay,false);
}));
