import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';
const withDatabase=databaseSuite({seedCatalog:true});

import {chatRequest} from '../../src/server/chat/api.ts';
for(const general of [false,true])for(const failure of [false,true])test(`real database + ${general?'city guide':'POI'} chat request + stream ${failure?'failure/refund':'success/replay'}`,async()=>withDatabase(async c=>{
 await owner(c);await c.query('SELECT public.create_chat_conversation($1,$2,$3)',['owner-a',general?null:poi,conv]);await c.query('RESET ROLE');await c.query('UPDATE app.ai_runtime_config SET disabled=false');await c.query('SET LOCAL ROLE service_role');
 let invocations=0;
 const rpc=async(name,args)=>{
  const sql={admit_priced_chat_turn:'SELECT public.admit_priced_chat_turn($1,$2,$3,$4,$5,$6,$7) AS data',finalize_priced_chat_turn:'SELECT * FROM public.finalize_priced_chat_turn($1,$2::jsonb)',finalize_ai_operation:'SELECT * FROM public.finalize_ai_operation($1,$2,$3::jsonb)',refund_ai_operation:'SELECT * FROM public.refund_ai_operation($1)',chat_operation:'SELECT public.chat_operation($1,$2) AS data'}[name];
  assert.ok(sql,'unexpected privileged RPC');
  const values=Object.values(args).map(v=>v&&typeof v==='object'?JSON.stringify(v):v);
  const result=await c.query(sql,values);return name==='admit_priced_chat_turn'||name==='chat_operation'?result.rows[0].data:result.rows;
 };
 const deps={config:{url:'https://backend.example.test',publishableKey:'public',appOrigin:'https://app.example.test',secureCookies:true},authenticate:async()=>({user:{id:'owner-a'}}),rpc,
  providerConfigured:true,provider:async function*(){invocations++;yield 'A grounded answer';if(failure)throw Error('provider fixture failure');}};
 const request=()=>new Request('https://app.example.test/api/chat',{method:'POST',headers:{origin:'https://app.example.test','content-type':'application/json'},body:JSON.stringify({conversation_id:conv,key:'turn-route-0000001',question:'Why?',max_answer_chars:1000,max_credits:3})});
 const body=await(await chatRequest(request(),'send',deps)).text();
 assert.match(body,new RegExp('"type":"'+(failure?'error':'done')+'"'));
 await(await chatRequest(request(),'send',deps)).text();assert.equal(invocations,1);
 const state=await rpc('chat_operation',{p_subject:'owner-a',p_key:'turn-route-0000001'});
 assert.equal(state.status,failure?'refunded':'succeeded');
 await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,failure?20:19);
 assert.equal((await c.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,1);
 assert.equal((await c.query("SELECT count(*)::int n FROM public.messages WHERE role='assistant'")).rows[0].n,failure?0:1);
}));

test('rejected new admission rolls back its expiry sweep; status recovery still refunds durably',async()=>withDatabase(async c=>{
 await conversation(c);await c.query('RESET ROLE');await c.query('UPDATE app.ai_runtime_config SET disabled=false');await c.query('SET LOCAL ROLE service_role');
 await admit(c);
 await c.query('RESET ROLE');await c.query("UPDATE app.chat_turns SET expires_at=clock_timestamp()-interval '1 second'");await c.query('UPDATE app.ai_runtime_config SET disabled=true');await c.query('SET LOCAL ROLE service_role');
 await c.query('SAVEPOINT new_attempt');await assert.rejects(admit(c,'turn-after-expiry-0001'),/AI_DISABLED/);await c.query('ROLLBACK TO SAVEPOINT new_attempt');
 await c.query('RESET ROLE');assert.equal((await c.query('SELECT status FROM app.ai_operations')).rows[0].status,'pending');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,19);
 await c.query('SET LOCAL ROLE service_role');const recovered=(await c.query('SELECT public.chat_operation($1,$2)',['owner-a','turn-one-00000001'])).rows[0].chat_operation;
 assert.equal(recovered.status,'refunded');await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,20);
}));
for(const scenario of ['budget','pending','rate','reused','expiry','privilege','unpublished','list']){
 test(`chat guard: ${scenario}`,async()=>withDatabase(async c=>{
   await conversation(c);
   await c.query('RESET ROLE');await c.query('UPDATE app.ai_runtime_config SET disabled=false');
   if(scenario==='budget')await c.query("INSERT INTO app.provider_budget VALUES ((clock_timestamp() AT TIME ZONE 'UTC')::date,2000,2000)");
   if(scenario==='unpublished')await c.query("UPDATE public.pois SET status='draft' WHERE id=$1",[poi]);
   await c.query('SET LOCAL ROLE service_role');
   if(scenario==='budget'||scenario==='unpublished'){
     await c.query('SAVEPOINT rejected');
     await assert.rejects(admit(c),new RegExp(scenario==='budget'?'PROVIDER_BUDGET_EXHAUSTED':'POI_NOT_FOUND'));
     await c.query('ROLLBACK TO SAVEPOINT rejected');await c.query('RESET ROLE');
     assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,20);return;
   }
   if(scenario==='privilege'){
     await c.query('RESET ROLE');await c.query('SET LOCAL ROLE authenticated');
     await assert.rejects(admit(c),/permission denied/);return;
   }
   if(scenario==='list'){
     const list=(await c.query('SELECT public.chat_conversations($1)',['owner-a'])).rows[0].chat_conversations;
     assert.equal(list.length,1);assert.equal(list[0].id,conv);
     assert.deepEqual((await c.query('SELECT public.chat_conversations($1)',['owner-b'])).rows[0].chat_conversations,[]);return;
   }
   const first=(await admit(c)).rows[0].admit_chat_turn;
   if(scenario==='expiry'){
     await c.query('RESET ROLE');await c.query("UPDATE app.chat_turns SET expires_at=clock_timestamp()-interval '1 second'");await c.query('SET LOCAL ROLE service_role');
     for(let i=0;i<2;i++)assert.equal((await c.query('SELECT public.chat_operation($1,$2)',['owner-a','turn-one-00000001'])).rows[0].chat_operation.status,'refunded');
     await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,20);
     assert.equal((await c.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,1);return;
   }
   if(scenario==='rate'){
     await c.query('SELECT public.refund_ai_operation($1)',[first.operation_id]);
     await c.query('RESET ROLE');await c.query('UPDATE app.ai_runtime_config SET attempts_per_minute=1');await c.query('SET LOCAL ROLE service_role');
   }
   await assert.rejects(admit(c,scenario==='reused'?'turn-one-00000001':'turn-two-00000002','Different question'),new RegExp({pending:'TURN_PENDING',rate:'RATE_LIMITED',reused:'IDEMPOTENCY_KEY_REUSED'}[scenario]));
 }));
}
const poi='00000000-0000-4000-8000-000000000001';
const conv='10000000-0000-4000-8000-000000000001';
async function owner(c) {
  await c.query("SELECT set_config('request.jwt.claim.sub','owner-a',true)");
  await c.query('SET LOCAL ROLE authenticated');
  await c.query('SELECT public.ensure_profile()');
  await c.query('RESET ROLE');
  await c.query('SET LOCAL ROLE service_role');
}
test('chat creates an owned POI-bound conversation and refuses foreign history',async()=>{
  await withDatabase(async c=>{
    await owner(c);
    const created=(await c.query('SELECT public.create_chat_conversation($1,$2,$3)', ['owner-a',poi,conv])).rows[0].create_chat_conversation;
    assert.equal(created.id,conv);
    assert.equal(created.poi_id,poi);
    const history=(await c.query('SELECT public.chat_history($1,$2)', ['owner-a',conv])).rows[0].chat_history;
    assert.deepEqual(history.messages,[]);
    await assert.rejects(c.query('SELECT public.chat_history($1,$2)',['owner-b',conv]),/CONVERSATION_NOT_FOUND/);
  });
});

async function conversation(c) {
  await owner(c);
  await c.query('SELECT public.create_chat_conversation($1,$2,$3)',['owner-a',poi,conv]);
}
const admit=(c,key='turn-one-00000001',question='Tell me the story')=>c.query('SELECT public.admit_chat_turn($1,$2,$3,$4,$5)', ['owner-a',conv,key,'fingerprint:'+question,question]);
test('chat admission defaults disabled then atomically charges once and reserves one unit',async()=>{
  await withDatabase(async c=>{
    await conversation(c);
    await c.query('SAVEPOINT disabled');
    await assert.rejects(admit(c),/AI_DISABLED/);
    await c.query('ROLLBACK TO SAVEPOINT disabled');
    await c.query('RESET ROLE');
    await c.query('UPDATE app.ai_runtime_config SET disabled=false');
    await c.query('SET LOCAL ROLE service_role');
    const first=(await admit(c)).rows[0].admit_chat_turn;
    assert.equal(first.replay,false);
    assert.equal(first.status,'pending');
    assert.equal(first.context.poi.name,'Center');
    assert.equal(first.context.question,'Tell me the story');
    const history=(await c.query('SELECT public.chat_history($1,$2)',['owner-a',conv])).rows[0].chat_history;
    assert.equal(history.pending_key,'turn-one-00000001');
    const replay=(await admit(c)).rows[0].admit_chat_turn;
    assert.equal(replay.replay,true);
    assert.equal(replay.operation_id,first.operation_id);
    await c.query('RESET ROLE');
    assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,19);
    assert.equal((await c.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,1);
    assert.equal((await c.query("SELECT count(*)::int n FROM public.messages WHERE role='user'")).rows[0].n,1);
  });
});
// General city-guide conversations use the same ownership, debit and recovery path.
test('city guide admits without a POI, finalizes and replays with one charge',async()=>withDatabase(async c=>{
 await owner(c);
 const created=(await c.query('SELECT public.create_chat_conversation($1,$2,$3)',['owner-a',null,conv])).rows[0].create_chat_conversation;
 assert.equal(created.poi_id,null);
 assert.equal(created.title,'Tashkent city guide');
 await c.query('RESET ROLE');await c.query('UPDATE app.ai_runtime_config SET disabled=false');await c.query('SET LOCAL ROLE service_role');
 const first=(await admit(c)).rows[0].admit_chat_turn;
 assert.equal(first.context.poi,null);assert.equal(first.context.city,'Tashkent');
 await c.query('SELECT * FROM public.finalize_ai_operation($1,$2,$3::jsonb)',[first.operation_id,'succeeded',JSON.stringify({conversation_id:conv,content:'What would you like to explore in Tashkent?'})]);
 assert.equal((await admit(c)).rows[0].admit_chat_turn.replay,true);
 const history=(await c.query('SELECT public.chat_history($1,$2)',['owner-a',conv])).rows[0].chat_history;
 assert.equal(history.messages.length,2);
 assert.ok(history.messages[1].sources.some(source=>source.url==='https://uzbekistan.travel/en/o/sqvare-of-amir-temur/'));
 await c.query('SAVEPOINT foreign_owner');
 await assert.rejects(c.query('SELECT public.create_chat_conversation($1,$2,$3)',['owner-b',null,conv]),/CONVERSATION_NOT_FOUND/);
 await c.query('ROLLBACK TO SAVEPOINT foreign_owner');
 await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,19);
 assert.equal((await c.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,1);
}));