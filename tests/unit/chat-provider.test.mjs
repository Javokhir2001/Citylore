import test from 'node:test';
import assert from 'node:assert/strict';
import * as runtime from '../../src/server/chat/runtime.ts';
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
