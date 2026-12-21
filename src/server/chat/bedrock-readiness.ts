// Pure offline planning; never creates clients or changes runtime settings.
export type Selection = {app:string;environment:string;region:string;model:string;account:string;destinationRegions:string[]};
const euDestinations=['eu-central-1','eu-north-1','eu-south-1','eu-south-2','eu-west-1','eu-west-3'];
export function connectionPlan(selection:Selection) {
  const {app,environment,region,model,account,destinationRegions}=selection;
  const profile=['eu.anthropic.claude-haiku-5-5','eu.amazon.nova-2-lite-v1:0'].includes(model);
  if(app!=='citylore-ai-stockholm'||environment!=='preview'||region!=='eu-north-1'||
    typeof account!=='string'||!/^\d{12}$/.test(account)||(!profile&&model!=='amazon.nova-lite-v1:0')||!Array.isArray(destinationRegions)||
    (profile ? JSON.stringify([...destinationRegions].sort())!==JSON.stringify(euDestinations) : destinationRegions.length!==0))throw Error('INVALID_BEDROCK_SELECTION');
  const integrationArn=profile?`arn:aws:bedrock:${region}:${account}:inference-profile/${model}`:`arn:aws:bedrock:${region}::foundation-model/${model}`;
  type Statement={Effect:string;Action:string[];Resource:string[];Condition?:{StringEquals:Record<string,string>}};
  const statements:Statement[]=[{Effect:'Allow',Action:['bedrock:InvokeModelWithResponseStream'],Resource:[integrationArn]}];
  if(profile)statements.push({Effect:'Allow',Action:['bedrock:InvokeModelWithResponseStream'],
    Resource:euDestinations.map(r=>`arn:aws:bedrock:${r}::foundation-model/${model.slice(3)}`),
    Condition:{StringEquals:{'bedrock:InferenceProfileArn':integrationArn}}});
  return {integrationArn,policy:{Version:'2012-10-17',Statement:statements},
    runtime:{AWS_REGION:region,BEDROCK_REGION:region,BEDROCK_MODEL_ID:model,CITYLORE_AI_ENABLED:'false'}};
}
// Standard, uncached EU-source rates checked 2026-12-20; see docs/16.
// A planning rejection is not a live dollar cap or a tokenizer guarantee.
export function budgetEstimate(model:string,inputTokensPerTurn:number,dailyAttempts:number,maxDailyUsd:number) {
 const rates:Record<string,[number,number]>={
  'amazon.nova-lite-v1:0':[0.065,0.26],
  'eu.anthropic.claude-haiku-5-5':[0.11,0.55],
  'eu.amazon.nova-2-lite-v1:0':[0.363,2.992],
 };
 const rate=rates[model];
 if(!rate||!Number.isSafeInteger(inputTokensPerTurn)||inputTokensPerTurn<1||inputTokensPerTurn>100000||
   !Number.isSafeInteger(dailyAttempts)||dailyAttempts<1||dailyAttempts>2000||!Number.isFinite(maxDailyUsd)||maxDailyUsd<=0)throw Error('INVALID_BUDGET_SCENARIO');
 const dailyUsd=(inputTokensPerTurn*rate[0]+1000*rate[1])*dailyAttempts/1000000;
 if(dailyUsd>maxDailyUsd)throw Error('BUDGET_SCENARIO_EXCEEDS_CEILING');
 return {planningOnly:true,dailyUsd,inputTokensPerTurn,maxOutputTokens:1000,dailyAttempts,maxDailyUsd,rateChecked:'2026-12-20'};
}
