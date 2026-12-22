import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {databaseSuite} from '../helpers/database.mjs';
const withDatabase=databaseSuite({seedCatalog:true});
const conversation='50000000-0000-4000-8000-000000000001';
async function setup(c){
 await c.query("INSERT INTO public.profiles(id,email,credit_balance) VALUES('priced-owner','priced@example.test',20)");
 await c.query("INSERT INTO public.credit_entries(id,owner_id,delta,reason) VALUES('SIGNUP#priced-owner','priced-owner',20,'signup_grant')");
 await c.query('UPDATE app.ai_runtime_config SET disabled=false');
 await c.query('SET LOCAL ROLE service_role');
 await c.query('SELECT public.create_chat_conversation($1,NULL,$2)',['priced-owner',conversation]);
}
async function admit(c,question='x',answer=1000,max=3,key='priced-turn-00000001'){
 return (await c.query('SELECT public.admit_priced_chat_turn($1,$2,$3,$4,$5,$6,$7) data',['priced-owner',conversation,key,createHash('sha256').update(JSON.stringify([question,answer,max])).digest('hex'),question,answer,max])).rows[0].data;
}
async function finish(c,op,answer){return (await c.query('SELECT * FROM public.finalize_priced_chat_turn($1,$2)',[op,JSON.stringify({conversation_id:conversation,content:answer})])).rows[0];}
async function denied(c,run,message){await c.query('SAVEPOINT denied');await assert.rejects(run,error=>error.message===message);await c.query('ROLLBACK TO SAVEPOINT denied');}
test('failed priced turns refund the full reservation exactly once but keep provider allowance',async()=>withDatabase(async c=>{
 await setup(c);const result=await admit(c);
 await c.query('SELECT public.refund_ai_operation($1)',[result.operation_id]);await c.query('SELECT public.refund_ai_operation($1)',[result.operation_id]);
 assert.equal((await finish(c,result.operation_id,'late answer')).status,'refunded');
 await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,20);
 assert.equal((await c.query('SELECT reserved_units FROM app.provider_budget')).rows[0].reserved_units,1);
 assert.equal((await c.query("SELECT count(*)::int n FROM public.credit_entries WHERE reason='refund'")).rows[0].n,1);
}));
test('invalid quote or insufficient reservation rolls back provider budget and wallet',async()=>withDatabase(async c=>{
 await setup(c);await denied(c,()=>admit(c,'q',1000,1),'INVALID_INPUT');
 await c.query('RESET ROLE');await c.query('UPDATE public.profiles SET credit_balance=1');await c.query('SET LOCAL ROLE service_role');
 await denied(c,()=>admit(c),'INSUFFICIENT_CREDITS');await c.query('RESET ROLE');
 for(const table of ['app.provider_budget','app.inference_attempts','app.chat_credit_reservations','app.ai_operations','public.messages'])assert.equal((await c.query('SELECT count(*)::int n FROM '+table)).rows[0].n,0);
 assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,1);
}));
test('same priced request replays; changed answer ceiling cannot reuse the key',async()=>withDatabase(async c=>{
 await setup(c);await admit(c);assert.equal((await admit(c)).replay,true);
 await denied(c,()=>admit(c,'x',499,1),'IDEMPOTENCY_KEY_REUSED');
}));
test('overlong answers are rejected without releasing the reservation',async()=>withDatabase(async c=>{
 await setup(c);const result=await admit(c,'q',499,1);
 await denied(c,()=>finish(c,result.operation_id,'界'.repeat(500)),'INVALID_INPUT');
 await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,19);
 assert.equal((await c.query('SELECT status FROM app.ai_operations')).rows[0].status,'pending');
}));
test('late settlement ledger failure rolls back saved answer and successful status together',async()=>withDatabase(async c=>{
 await setup(c);const result=await admit(c);await c.query('RESET ROLE');
 await c.query("CREATE FUNCTION app.reject_settlement_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id LIKE 'SETTLEMENT#%' THEN RAISE EXCEPTION 'FIXTURE_SETTLEMENT_FAILED'; END IF; RETURN NEW; END $$");
 await c.query('CREATE TRIGGER reject_settlement BEFORE INSERT ON public.credit_entries FOR EACH ROW EXECUTE FUNCTION app.reject_settlement_fixture()');
 await c.query('SET LOCAL ROLE service_role');await denied(c,()=>finish(c,result.operation_id,'Answer'),'FIXTURE_SETTLEMENT_FAILED');await c.query('RESET ROLE');
 assert.equal((await c.query('SELECT status FROM app.ai_operations')).rows[0].status,'pending');
 assert.equal((await c.query("SELECT count(*)::int n FROM public.messages WHERE role='assistant'")).rows[0].n,0);
 assert.equal((await c.query('SELECT charged_credits FROM app.chat_credit_reservations')).rows[0].charged_credits,null);
 assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,17);
}));
test('priced RPCs are service-only and billing reservations expose no client table access',async()=>withDatabase(async c=>{
 for(const role of ['anon','authenticated'])for(const signature of ['public.admit_priced_chat_turn(text,uuid,text,text,text,integer,integer)','public.finalize_priced_chat_turn(uuid,jsonb)']){
  assert.equal((await c.query("SELECT has_function_privilege($1,$2,'EXECUTE') allowed",[role,signature])).rows[0].allowed,false);
 }
 for(const role of ['anon','authenticated','service_role'])assert.equal((await c.query("SELECT has_table_privilege($1,'app.chat_credit_reservations','SELECT') allowed",[role])).rows[0].allowed,false);
}));

test('priced chat reserves max and settles actual combined Unicode characters atomically',async()=>withDatabase(async c=>{
 await setup(c);const result=await admit(c,'😀'.repeat(250),1000,3);
 assert.equal(result.billing.reserved_credits,3);assert.equal(result.billing.max_answer_chars,1000);
 await c.query('RESET ROLE');assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,17);
 await c.query('SET LOCAL ROLE service_role');
 const done=await finish(c,result.operation_id,'界'.repeat(250));assert.equal(done.charged_credits,1);
 await finish(c,result.operation_id,'ignored replay');await c.query('SELECT public.refund_ai_operation($1)',[result.operation_id]);
 await c.query('RESET ROLE');
 assert.equal((await c.query('SELECT credit_balance FROM public.profiles')).rows[0].credit_balance,19);
 assert.equal(Number((await c.query('SELECT sum(delta) balance FROM public.credit_entries')).rows[0].balance),19);
 assert.equal((await c.query("SELECT count(*)::int n FROM public.credit_entries WHERE id LIKE 'SETTLEMENT#%'")).rows[0].n,1);
}));
