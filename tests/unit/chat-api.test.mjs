import test from 'node:test';
import assert from 'node:assert/strict';
import { chatRequest } from '../../src/server/chat/api.ts';
const config={url:'https://backend.example.test',publishableKey:'public',appOrigin:'https://app.example.test',secureCookies:true};
const id='10000000-0000-4000-8000-000000000001';
const request=(body,origin=config.appOrigin)=>new Request(config.appOrigin+'/api/chat',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
const input={conversation_id:id,key:'turn-one-00000001',question:'Tell me about it',max_answer_chars:1000,max_credits:3};
function fixture(){const calls=[];return{calls,dependencies:{config,authenticate:async()=>({user:{id:'owner-a'}}),rpc:async(name,args)=>{calls.push([name,args]);if(name==='admit_priced_chat_turn')return {operation_id:id,status:'pending',replay:true};return{};},provider:async function*(){throw Error('must not call on replay');},providerConfigured:true}};}
test('chat route authenticates and refuses cross-site/forged subject before privileged admission',async()=>{
 const f=fixture();
 assert.equal((await chatRequest(request(input,'https://evil.test'),'send',f.dependencies)).status,403);
 assert.equal((await chatRequest(request({...input,p_subject:'victim'}),'send',f.dependencies)).status,400);
 assert.equal(f.calls.length,0);
 const response=await chatRequest(request(input),'send',f.dependencies);
 assert.equal(response.status,200);await response.text();
 assert.equal(f.calls[0][1].p_subject,'owner-a');
 assert.match(f.calls[0][1].p_fingerprint,/^[0-9a-f]{64}$/);
});
test('chat ingress accepts its documented 4000-byte text limit within a bounded envelope',async()=>{
 const f=fixture();
 const response=await chatRequest(request({...input,question:'x'.repeat(4000),max_credits:10}),'send',f.dependencies);
 assert.equal(response.status,200);await response.text();
 assert.equal((await chatRequest(request({...input,question:'x'.repeat(4001)}),'send',f.dependencies)).status,400);
});
test('conversation list is owner-derived and bounded by the database RPC',async()=>{
 const f=fixture();
 const response=await chatRequest(new Request(config.appOrigin+'/api/conversations'),'list',f.dependencies);
 assert.equal(response.status,200);
 assert.deepEqual(f.calls,[['chat_conversations',{p_subject:'owner-a'}]]);
});
test('chat fails closed without backend/session/provider and never exposes exception details',async()=>{
 const f=fixture();
 assert.equal((await chatRequest(request(input),'send',{...f.dependencies,config:null})).status,503);
 assert.equal((await chatRequest(request(input),'send',{...f.dependencies,authenticate:async()=>null})).status,401);
 assert.equal((await chatRequest(request(input),'send',{...f.dependencies,providerConfigured:false})).status,503);
 const response=await chatRequest(request(input),'send',{...f.dependencies,rpc:async()=>{throw Error('PRIVATE SQL');}});
 assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/PRIVATE SQL/);
});
test('admission denials never invoke Bedrock and rate limits carry bounded retry guidance',async()=>{
 for(const [code,status] of [['RATE_LIMITED',429],['PROVIDER_BUDGET_EXHAUSTED',503],['PRIVATE DATABASE FAILURE',503]]){
  const f=fixture();let invocations=0;
  const response=await chatRequest(request(input),'send',{...f.dependencies,
   rpc:async()=>{throw Error(code);},provider:async function*(){invocations++;yield 'must not run';}});
  assert.equal(response.status,status);assert.equal(invocations,0);
  assert.equal((await response.json()).error.code,code==='PRIVATE DATABASE FAILURE'?'BACKEND_UNAVAILABLE':code);
  if(status===429)assert.equal(response.headers.get('retry-after'),'60');
 }
});

test('fresh priced admission without matching billing metadata never invokes provider',async()=>{
 const f=fixture();let invocations=0;
 const response=await chatRequest(request(input),'send',{...f.dependencies,
  rpc:async()=>({operation_id:id,status:'pending',replay:false,context:{question:'q',poi:null,history:[]}}),
  provider:async function*(){invocations++;yield 'answer';}});
 assert.equal(response.status,503);assert.equal(invocations,0);
});
test('missing, forged or malformed credit acknowledgements reject before admission',async()=>{
 for(const body of [{conversation_id:id,key:input.key,question:input.question},{...input,max_credits:1},{...input,max_answer_chars:0},{...input,question:'bad\ud800'}]){
  const f=fixture();assert.equal((await chatRequest(request(body),'send',f.dependencies)).status,400);assert.equal(f.calls.length,0);
 }
});
test('conversation creation permits omitted or null POI but rejects invalid and foreign fields',async()=>{
 for(const body of [{id},{id,poi_id:null},{id,poi_id:id}]){
  const f=fixture();const response=await chatRequest(request(body),'create',f.dependencies);
  assert.equal(response.status,200);
  assert.deepEqual(f.calls,[['create_chat_conversation',{p_subject:'owner-a',p_id:id,p_poi_id:body.poi_id??null}]]);
 }
 for(const body of [{id,poi_id:''},{id,poi_id:12},{id,p_subject:'victim'},{id,city:'invalid'},{}]){
  const f=fixture();assert.equal((await chatRequest(request(body),'create',f.dependencies)).status,400);assert.equal(f.calls.length,0);
 }
});
