import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase} from '../../scripts/testing/database.mjs';
import {waitForAdvisoryWaiters} from './locks.mjs';
export async function billingCommitChecks(admin){
 const report={};
 await admin.query('UPDATE app.ai_runtime_config SET disabled=false,daily_cap=100');
 // Dedicated synthetic smoke DB only; reset prior allowance fixtures.
 await admin.query('DELETE FROM app.provider_budget');await admin.query('DELETE FROM app.inference_attempts');
 for(const winner of ['settlement','refund']){
  const owner='billing-race-'+winner;const conversation=randomUUID();const actors=[];let running;
  try{
   await admin.query('INSERT INTO public.profiles(id,email,credit_balance) VALUES($1,$2,20)',[owner,owner+'@example.test']);
   await admin.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES($1,$2,20,'signup_grant')",['SIGNUP#'+owner,owner]);
   for(let i=0;i<2;i++){const c=testDatabase();await c.connect();await c.query('SET ROLE service_role');actors.push(c);}
   const [first,second]=actors;
   await first.query('SELECT public.create_chat_conversation($1,NULL,$2)',[owner,conversation]);
   const op=(await first.query('SELECT public.admit_priced_chat_turn($1,$2,$3,$4,$5,$6,$7) data',[owner,conversation,'billing-race-turn-0001','fingerprint','Question',1000,3])).rows[0].data.operation_id;
   const settle=c=>c.query('SELECT * FROM public.finalize_priced_chat_turn($1,$2::jsonb)',[op,JSON.stringify({conversation_id:conversation,content:'Saved answer'})]);
   const refund=c=>c.query('SELECT * FROM public.refund_ai_operation($1)',[op]);
   await first.query('BEGIN');await (winner==='settlement'?settle(first):refund(first));
   const pid=(await second.query('SELECT pg_backend_pid() pid')).rows[0].pid;
   running=(winner==='settlement'?refund(second):settle(second)).then(value=>({value}),error=>({error}));
   await waitForAdvisoryWaiters(admin,[pid]);await first.query('COMMIT');
   const waited=await running;if(waited.error)throw waited.error;
   await settle(second);await refund(second);
   const {rows:[state]}=await admin.query(`SELECT p.credit_balance,o.status,b.charged_credits,
    (SELECT sum(delta)::int FROM public.credit_entries WHERE owner_id=$1) ledger,
    (SELECT count(*)::int FROM public.messages WHERE operation_id=$2 AND role='assistant') answers
    FROM public.profiles p JOIN app.ai_operations o ON o.owner_id=p.id JOIN app.chat_credit_reservations b ON b.operation_id=o.id WHERE p.id=$1`,[owner,op]);
   assert.equal(state.credit_balance,winner==='settlement'?19:20);assert.equal(state.ledger,state.credit_balance);
   assert.equal(state.status,winner==='settlement'?'succeeded':'refunded');assert.equal(state.answers,winner==='settlement'?1:0);
   assert.equal(state.charged_credits,winner==='settlement'?1:null);
   report[winner+'Wins']='passed (independent sessions, observed advisory waiter)';
  }finally{
   for(const c of actors)await c.query('ROLLBACK').catch(()=>{});
   if(running)await running;await Promise.all(actors.map(c=>c.end()));
  }
 }
 return report;
}
