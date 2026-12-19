import test from 'node:test';
import assert from 'node:assert/strict';
import { chatStream } from '../../src/server/chat/stream.ts';
const context={question:'Why?',poi:{name:'Place',story:'Curated',facts:'[]',sources:[]},history:[]};
const admission={operation_id:'op-1',status:'pending',replay:false,context};
function fixture({replay=false,fail=false,settled='succeeded'}={}){
  const calls=[];let invoked=0;
  return {calls,get invoked(){return invoked;},
    provider:async function*(){invoked++;yield 'A story';if(fail)throw Error('PRIVATE AWS ERROR');},
    rpc:async(name,args)=>{calls.push([name,args]);if(name==='finalize_ai_operation')return [{status:settled,result_message_id:'msg-1'}];if(name==='chat_operation')return {status:'succeeded',message:{id:'msg-1'}};return {};},
    admission:{...admission,replay},
  };
}
test('stream persists before done and never reinvokes on replay',async()=>{
  for(const replay of [false,true]){
    const f=fixture({replay});const body=await chatStream(f.admission,'conversation',f.rpc,f.provider,new AbortController().signal).text();
    assert.equal(f.invoked,replay?0:1);assert.match(body,/"type":"op"/);
    if(!replay){assert.match(body,/"type":"done"/);assert.equal(f.calls[0][0],'finalize_ai_operation');}
    else assert.match(body,/"type":"recovery"/);
  }
});
test('partial failure refunds and emits only sanitized in-stream error',async()=>{
  const f=fixture({fail:true});const body=await chatStream(f.admission,'conversation',f.rpc,f.provider,new AbortController().signal).text();
  assert.match(body,/"type":"token"/);assert.match(body,/"type":"error"/);assert.doesNotMatch(body,/PRIVATE AWS|"type":"done"/);
  assert.ok(f.calls.some(c=>c[0]==='refund_ai_operation'));
});
test('late result after refund is discarded instead of reporting success',async()=>{
  const f=fixture({settled:'refunded'});const body=await chatStream(f.admission,'conversation',f.rpc,f.provider,new AbortController().signal).text();
  assert.doesNotMatch(body,/"type":"done"/);assert.match(body,/"type":"error"/);
});
