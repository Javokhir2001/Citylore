import { BedrockRuntimeClient, ConverseStreamCommand } from '@aws-sdk/client-bedrock-runtime';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import type { BackendConfig } from '../backend/config.ts';
import { backendFetch } from '../backend/transport.ts';
import { assembleChatContext, type ChatContext } from '../core/chat.ts';
import type { Rpc } from './stream.ts';
export function modelConfiguration(env:Record<string,string|undefined>=process.env){
  const region=env.BEDROCK_REGION;
  const model=env.BEDROCK_MODEL_ID;
  if(env.CITYLORE_AI_ENABLED!=='true'||!region||!model||!/^[-a-z]+-\d+$/.test(region)||!/^[-A-Za-z0-9.:]{1,200}$/.test(model))return null;
  return {region,model};
}
export function serviceRegion(env:Record<string,string|undefined>=process.env):string {
  const region=env.AWS_REGION;
  if(!region||!/^[-a-z]+-\d+$/.test(region))throw Error('AWS_REGION_REQUIRED');
  return region;
}
function client(region:string){return new BedrockRuntimeClient({region,maxAttempts:1});}
export function serverRpc(config:BackendConfig|null):Rpc {
  // Lazily resolve the SDK's standard ambient credential chain. Nothing calls AWS
  // while collecting route modules during a build. No static keys or admin JWTs.
  let admin:ReturnType<typeof createClient>|undefined;
  return async(name,args)=>{
    if(!config)throw Error('NOT_CONFIGURED');
    if(!admin){
      const credentials=client(serviceRegion()).config.credentials;
      admin=createClient(config.url,{awsCredentialsProvider:()=>credentials(),global:{fetch:backendFetch},db:{timeout:8000,retry:false}});
    }
    const answer=await admin.rpc(name,args);
    if(answer.error)throw new Error(answer.error.message);
    return answer.data;
  };
}
export async function* bedrockStory(context:ChatContext,signal:AbortSignal,bedrock:BedrockRuntimeClient,model:string):AsyncGenerator<string>{
  const prompt=assembleChatContext(context);
  // Claude 5 defaults to adaptive thinking; omission would silently add output
  // charges. Pin the known Haiku 5.5 text path to disabled thinking / low effort.
  const haiku55=/^(?:(?:eu|us|global)\.)?anthropic\.claude-haiku-5-5$/.test(model);
  const result=await bedrock.send(new ConverseStreamCommand({modelId:model,system:[{text:prompt.system}],messages:prompt.messages,
    inferenceConfig:haiku55?{maxTokens:1000}:{maxTokens:1000,temperature:0.4},
    ...(haiku55?{additionalModelRequestFields:{thinking:{type:'disabled'},output_config:{effort:'low'}}}:{})}),{abortSignal:signal});
  if(!result.stream)throw new Error('PROVIDER_STREAM_FAILED');
  let stopped=false;
  for await(const event of result.stream){
    signal.throwIfAborted();
    if('internalServerException' in event||'modelStreamErrorException' in event||'validationException' in event||'throttlingException' in event||'serviceUnavailableException' in event)throw new Error('PROVIDER_STREAM_FAILED');
    const text=event.contentBlockDelta?.delta?.text;
    if(text)yield text;
    if(event.messageStop){
      if(event.messageStop.stopReason!=='end_turn')throw new Error('PROVIDER_STREAM_FAILED');
      stopped=true;
    }
  }
  if(!stopped)throw new Error('PROVIDER_STREAM_FAILED');
}
export async function* storyProvider(context:ChatContext,signal:AbortSignal){
  const config=modelConfiguration();
  if(!config)throw Error('AI_DISABLED');
  const bedrock=client(config.region);
  try {yield* bedrockStory(context,signal,bedrock,config.model);} finally {bedrock.destroy();}
}
