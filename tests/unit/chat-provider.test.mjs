import test from 'node:test';
import assert from 'node:assert/strict';
import * as runtime from '../../src/server/chat/runtime.ts';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { modelConfiguration, bedrockStory } from '../../src/server/chat/runtime.ts';
test('service RPC credential resolution requires an explicit valid AWS region',()=>{
 assert.equal(typeof runtime.serviceRegion,'function','no silent service-region fallback');
 for(const env of [{},{AWS_REGION:''},{AWS_REGION:'not-a-region'}])assert.throws(()=>runtime.serviceRegion(env),/AWS_REGION_REQUIRED/);
 assert.equal(runtime.serviceRegion({AWS_REGION:'eu-north-1'}),'eu-north-1');
});
test('model has no guessed default and requires explicit enable plus pinned integration configuration',()=>{
 assert.equal(modelConfiguration({}),null);
 assert.equal(modelConfiguration({BEDROCK_MODEL_ID:'model',BEDROCK_REGION:'eu-north-1'}),null);
 assert.deepEqual(modelConfiguration({CITYLORE_AI_ENABLED:'true',BEDROCK_MODEL_ID:'eu.anthropic.test:0',BEDROCK_REGION:'eu-north-1'}),{model:'eu.anthropic.test:0',region:'eu-north-1'});
});
test('Bedrock stream passes capped Converse input and propagates stream errors without retry',async()=>{
 const calls=[];const controller=new AbortController();
 const mock={send:async(command,options)=>{calls.push({command,options});return {stream:(async function*(){yield {contentBlockDelta:{delta:{text:'A story'}}};yield {messageStop:{stopReason:'end_turn'}};})()};}};
 const context={question:'Why?',poi:{name:'Place',story:'Known',facts:'[]',sources:[]},history:[]};
 const chunks=[];for await(const text of bedrockStory(context,controller.signal,mock,'pinned-model'))chunks.push(text);
 assert.deepEqual(chunks,['A story']);assert.equal(calls.length,1);
 assert.equal(calls[0].command.input.inferenceConfig.maxTokens,1000);
 assert.equal(calls[0].options.abortSignal,controller.signal);
 mock.send=async()=>({stream:(async function*(){yield {modelStreamErrorException:{message:'secret'}};})()});
 await assert.rejects(async()=>{for await(const _ of bedrockStory(context,controller.signal,mock,'pinned-model')){}},/PROVIDER_STREAM_FAILED/);
});
test('Haiku 5.5 explicitly disables billable thinking and SDK serializes one bounded request without retry',async()=>{
 const calls=[];
 const client=new BedrockRuntimeClient({region:'eu-north-1',maxAttempts:1,
  credentials:{accessKeyId:'SYNTHETIC',secretAccessKey:'synthetic-test-only'},
  requestHandler:{handle:async request=>{calls.push(request);return{response:{statusCode:503,headers:{'content-type':'application/json'},body:new TextEncoder().encode('{"message":"synthetic unavailable"}')}};}}});
 try {
  await assert.rejects(async()=>{for await(const _ of bedrockStory({question:'What is known?',poi:null,city:'Tashkent',guide:[],history:[]},new AbortController().signal,client,'eu.anthropic.claude-haiku-5-5')){}});
  assert.equal(calls.length,1);
  const request=calls[0];const body=JSON.parse(new TextDecoder().decode(request.body));
  assert.equal(request.hostname,'bedrock-runtime.eu-north-1.amazonaws.com');
  assert.match(request.path,/eu.anthropic.claude-haiku-5-5/);
  assert.deepEqual(body.additionalModelRequestFields,{thinking:{type:'disabled'},output_config:{effort:'low'}});
  assert.deepEqual(body.inferenceConfig,{maxTokens:1000});
  assert.equal(body.toolConfig,undefined);assert.equal(body.serviceTier,undefined);
 }finally{client.destroy();}
});
