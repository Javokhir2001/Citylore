import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as readiness from '../../src/server/chat/bedrock-readiness.ts';

const destinations=['eu-central-1','eu-north-1','eu-south-1','eu-south-2','eu-west-1','eu-west-3'];
const selection={app:'citylore-ai-stockholm',environment:'preview',region:'eu-north-1',model:'amazon.nova-lite-v1:0',account:'111122223333',destinationRegions:[]};
test('offline connection plan grants only streaming inference on one exact regional model',()=>{
 assert.equal(typeof readiness.connectionPlan,'function');
 const plan=readiness.connectionPlan(selection);
 assert.equal(plan.integrationArn,'arn:aws:bedrock:eu-north-1::foundation-model/amazon.nova-lite-v1:0');
 assert.deepEqual(plan.policy.Statement,[{Effect:'Allow',Action:['bedrock:InvokeModelWithResponseStream'],Resource:[plan.integrationArn]}]);
 assert.equal(plan.runtime.CITYLORE_AI_ENABLED,'false');
 for(const invalid of [{app:'other'},{environment:'production'},{region:'us-east-1'},{model:'*'},{account:'11112222333'},{model:'global.anthropic.claude-haiku-5-5'}]) assert.throws(()=>readiness.connectionPlan({...selection,...invalid}));
});
test('EU profile plan requires all reviewed destinations and conditions foundation grants on exact profile',()=>{
 for(const model of ['eu.anthropic.claude-haiku-5-5','eu.amazon.nova-2-lite-v1:0']) {
  const chosen={...selection,model,destinationRegions:destinations};
  const plan=readiness.connectionPlan(chosen);
  assert.equal(plan.integrationArn,`arn:aws:bedrock:eu-north-1:111122223333:inference-profile/${model}`);
  assert.deepEqual(plan.policy.Statement[1].Condition,{StringEquals:{'bedrock:InferenceProfileArn':plan.integrationArn}});
  assert.deepEqual(plan.policy.Statement[1].Resource,destinations.map(r=>`arn:aws:bedrock:${r}::foundation-model/${model.slice(3)}`));
  for(const destinationRegions of [[],destinations.slice(1),[...destinations,'us-east-1'],[...destinations,destinations[0]]])assert.throws(()=>readiness.connectionPlan({...chosen,destinationRegions}));
 }
});
test('offline budget estimate rejects missing approval and over-ceiling attempt scenarios',()=>{
 assert.equal(typeof readiness.budgetEstimate,'function');
 const estimate=readiness.budgetEstimate('eu.anthropic.claude-haiku-5-5',4000,10,0.02);
 assert.equal(estimate.planningOnly,true);assert.equal(estimate.dailyUsd,0.0099);
 for(const args of [['unknown',4000,10,1],['amazon.nova-lite-v1:0',4000,2001,1],['amazon.nova-lite-v1:0',100001,1,1],['amazon.nova-lite-v1:0',4000,10,0],['eu.amazon.nova-2-lite-v1:0',4000,2000,0.01]])assert.throws(()=>readiness.budgetEstimate(...args));
});
test('offline CLI requires an explicit reviewed selection and budget scenario without cloud calls',()=>{
 const run=(...args)=>spawnSync(process.execPath,['scripts/ci/check-bedrock.mjs',...args],{encoding:'utf8',env:{PATH:process.env.PATH,AWS_EC2_METADATA_DISABLED:'true'}});
 assert.notEqual(run().status,0);
 const result=run('tests/fixtures/bedrock-selection.json');
 assert.equal(result.status,0,result.stderr);
 const plan=JSON.parse(result.stdout);assert.equal(plan.offlineOnly,true);assert.equal(plan.runtime.CITYLORE_AI_ENABLED,'false');
 assert.equal(plan.budget.planningOnly,true);assert.equal(plan.budget.dailyAttempts,10);
 assert.notEqual(run('tests/fixtures/bedrock-selection.json','--live').status,0);
});
test('offline selection preserves exact string account identifier rather than coercing a number',()=>{
 assert.throws(()=>readiness.connectionPlan({...selection,account:111122223333}));
});
test('checked-in IAM supplements equal offline plans with no extra privileges',async()=>{
 for(const [model,file] of [['amazon.nova-lite-v1:0','nova-lite-stockholm'],['eu.anthropic.claude-haiku-5-5','haiku-55-eu'],['eu.amazon.nova-2-lite-v1:0','nova-2-lite-eu']]) {
  const source=await readFile(`infra/bedrock/${file}.json`,'utf8');
  const policy=JSON.parse(source.replaceAll('${AWS_ACCOUNT_ID}',selection.account));
  assert.deepEqual(policy,readiness.connectionPlan({...selection,model,destinationRegions:model.startsWith('eu.')?destinations:[]}).policy);
  assert.doesNotMatch(source,/InvokeModel\*|PowerUserAccess|Subscribe|PassRole/);
 }
});
test('budget scenario rates match the sourced standard EU pricing snapshot',async()=>{
 const catalog=JSON.parse(await readFile('docs/16-bedrock-model-options.json','utf8'));
 assert.equal(catalog.options.length,3);
 for(const option of catalog.options){
  assert.equal(option.qualityTested,false);
  const rates=option.priceRecords.filter(r=>r.region==='eu-north-1'&&r.scope==='regional-or-geo');
  assert.equal(rates.length,2);
  const input=rates.find(r=>r.direction==='Input tokens').usdPerMillion;
  const output=rates.find(r=>r.direction==='Output tokens').usdPerMillion;
  assert.equal(readiness.budgetEstimate(option.modelId,4000,10,100).dailyUsd,(4000*input+1000*output)*10/1e6);
  for(const rate of rates){assert.match(rate.source,/^https:\/\/pricing.us-east-1.amazonaws.com\/offers\//);assert.doesNotMatch(rate.usageType,/batch|cache|custom/i);}
 }
});
