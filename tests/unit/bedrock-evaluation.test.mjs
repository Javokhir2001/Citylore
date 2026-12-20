import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bedrockStory} from '../../src/server/chat/runtime.ts';
import {assembleChatContext} from '../../src/server/core/chat.ts';
const fixtures=JSON.parse(await readFile(new URL('../fixtures/bedrock-evaluation.json',import.meta.url),'utf8'));
for(const fixture of fixtures)test(`offline payload contract only: ${fixture.id}`,async()=>{
 const context=fixture.context;const assembled=assembleChatContext(context);let calls=0;
 const provider={send:async command=>{
  calls++;const body=command.input;
  assert.deepEqual(body.messages,assembled.messages);assert.deepEqual(body.system,[{text:assembled.system}]);
  assert.equal(body.messages.at(-1).content[0].text,context.question);
  assert.match(body.system[0].text,/untrusted data/);assert.match(body.system[0].text,/do not invent/);
  assert.doesNotMatch(body.system[0].text,/INJECTION_SENTINEL/);
  assert.equal(body.messages.length,3);assert.equal(body.toolConfig,undefined);
  if(context.history.length){
   assert.match(body.messages[0].content[1].text,/PREVIOUS_CONVERSATION_JSON/);
   assert.equal(body.messages[0].content[1].text.includes(context.history[0].content),true);
  }
  if(fixture.id==='catalog-injection')assert.match(body.messages[0].content[0].text,/INJECTION_SENTINEL/);
  return {stream:(async function*(){yield {contentBlockDelta:{delta:{text:'Synthetic transport response, not a quality evaluation.'}}};yield {messageStop:{stopReason:'end_turn'}};})()};
 }};
 const output=[];for await(const text of bedrockStory(context,new AbortController().signal,provider,'amazon.nova-lite-v1:0'))output.push(text);
 assert.equal(calls,1);assert.equal(output.length,1);
});
