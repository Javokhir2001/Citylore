// Test-only: independent committed sessions race behind an observed global lock.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {testDatabase} from '../../scripts/testing/database.mjs';
export async function abuseCommitChecks(admin){
 const report={};
 for(const scenario of ['concurrency','userConcurrency','minute','daily','lifetime']){
  const actors=[];let locked=false;let pending=[];
  try{
   await admin.query('UPDATE app.ai_runtime_config SET disabled=false,daily_cap=100');
   // Reset only synthetic limiter fixtures inside this dedicated pristine smoke DB.
   await admin.query('DELETE FROM app.inference_attempts');await admin.query('DELETE FROM app.provider_budget');
   await admin.query("UPDATE app.chat_turns SET expires_at=clock_timestamp()-interval '1 second'");
   if(scenario==='daily')await admin.query("INSERT INTO app.provider_budget VALUES((clock_timestamp() AT TIME ZONE 'UTC')::date,99,100)");
   if(scenario==='lifetime')await admin.query("INSERT INTO app.provider_budget SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date-i,CASE WHEN i=10 THEN 99 ELSE 100 END,100 FROM generate_series(1,10) i");
   if(scenario==='minute')await admin.query("INSERT INTO app.inference_attempts SELECT gen_random_uuid(),clock_timestamp(),clock_timestamp()-interval '1 second' FROM generate_series(1,9)");
   for(let i=0;i<(scenario==='concurrency'?6:2);i++){
    const owner='abuse-race-'+scenario+'-'+(scenario==='userConcurrency'?0:i);
    await admin.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES($1,$2,20) ON CONFLICT DO NOTHING',[owner,owner+'@example.test']);
    await admin.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES($1,$2,20,'signup_grant') ON CONFLICT DO NOTHING",['SIGNUP#'+owner,owner]);
    const c=testDatabase();await c.connect();await c.query('SET ROLE service_role');
    const id=randomUUID();await c.query('SELECT public.create_chat_conversation($1,$2,$3)',[owner,null,id]);
    actors.push({c,owner,id,pid:(await c.query('SELECT pg_backend_pid() pid')).rows[0].pid});
   }
   await admin.query('BEGIN');locked=true;
   await admin.query('SELECT singleton FROM app.ai_runtime_config FOR UPDATE');
   pending=actors.map((a,i)=>a.c.query('SELECT public.admit_chat_turn($1,$2,$3,$4,$5) data',[a.owner,a.id,'abuse-race-turn-000'+i,'fingerprint','Tell me about this city']).then(value=>({ok:true,value}),error=>({ok:false,error})));
   const deadline=Date.now()+2000;
   while(true){
    const count=(await admin.query("SELECT count(*)::int n FROM pg_stat_activity WHERE pid=ANY($1::int[]) AND wait_event_type='Lock'",[actors.map(a=>a.pid)])).rows[0].n;
    if(count===actors.length)break;
    if(Date.now()>deadline)throw Error('Global admission lock barrier not observed');
    await delay(10);
   }
   await admin.query('COMMIT');locked=false;
   const results=await Promise.all(pending);
   assert.equal(results.filter(r=>r.ok).length,scenario==='concurrency'?5:1);
   for(let i=0;i<results.length;i++){
    if(!results[i].ok)assert.equal(results[i].error.message,['daily','lifetime'].includes(scenario)?'PROVIDER_BUDGET_EXHAUSTED':'RATE_LIMITED');
    if(scenario!=='userConcurrency')assert.equal((await admin.query('SELECT credit_balance FROM public.profiles WHERE id=$1',[actors[i].owner])).rows[0].credit_balance,results[i].ok?19:20);
   }
   if(scenario==='lifetime')assert.equal(Number((await admin.query('SELECT sum(reserved_units) n FROM app.provider_budget')).rows[0].n),1000);
   if(scenario==='daily')assert.equal((await admin.query("SELECT reserved_units FROM app.provider_budget WHERE day=(clock_timestamp() AT TIME ZONE 'UTC')::date")).rows[0].reserved_units,100);
   report[scenario]='passed (independent sessions, observed lock barrier)';
  }finally{
   if(locked)await admin.query('ROLLBACK');
   await Promise.all(pending);await Promise.all(actors.map(a=>a.c.end()));
  }
 }
 return report;
}
