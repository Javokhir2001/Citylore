import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChatInput, assembleChatContext } from '../../src/server/core/chat.ts';
const id='10000000-0000-4000-8000-000000000001';
test('chat accepts only bounded question, canonical conversation and idempotency identity',()=>{
  assert.deepEqual(parseChatInput({conversation_id:id,key:'turn-one-00000001',question:' A story? '}),{conversation_id:id,key:'turn-one-00000001',question:' A story? '});
  for(const input of [null,[],{}, {conversation_id:id,key:'short',question:'hi'},
    {conversation_id:id,key:'turn-one-00000001',question:'\t\n'},
    {conversation_id:id,key:'turn-one-00000001',question:'界'.repeat(1400)},
    {conversation_id:id,key:'turn-one-00000001',question:'Hi',subject:'other'}]) assert.throws(()=>parseChatInput(input),/INVALID_INPUT/);
});
test('guide describes usage pricing without claiming every reply costs one credit',()=>{
 const {system}=assembleChatContext({question:'How do credits work?',poi:null,history:[]});
 assert.match(system,/500.*characters/);assert.doesNotMatch(system,/uses one credit/);
});
test('grounding has hard byte budgets and treats catalog/history as untrusted data',()=>{
  const result=assembleChatContext({question:'Question',poi:{name:'Place',story:'界'.repeat(20000),sources:[],facts:'x'.repeat(20000)},history:Array.from({length:10},()=>({role:'user',content:'z'.repeat(5000)}))});
  assert.ok(Buffer.byteLength(JSON.stringify(result))<14000);
  assert.match(result.system,/untrusted data/i);
  assert.match(result.system,/do not invent/i);
  assert.equal(result.messages.at(-1).content[0].text,'Question');
});
test('city-guide prompt works without a POI and limits claims to curated city data',()=>{
 const result=assembleChatContext({question:'Help me plan a walk',poi:null,city:'Tashkent',guide:[{name:'Square',story:'Published city story'}],history:[]});
 assert.match(result.system,/city guide/i);assert.match(result.system,/do not invent/i);
 assert.match(JSON.stringify(result.messages),/Tashkent/);assert.match(JSON.stringify(result.messages),/Published city story/);
 assert.match(result.system,/opening hours|live/i);
});
