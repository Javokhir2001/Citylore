import { createHash } from 'node:crypto';
import { backendConfig, type BackendConfig } from '../backend/config.ts';
import { readSession } from '../backend/session.ts';
import { readInput } from '../backend/input.ts';
import { UUID, OPERATION_KEY, parsePricedChatInput } from '../core/chat.ts';
import { chatStream, type Rpc, type Provider, type Admission } from './stream.ts';
export type ChatAction = 'send' | 'create' | 'history' | 'operation' | 'list';
type Identity = { user: {id:string} };
type Dependencies = {config:BackendConfig|null;authenticate:(request:Request,config:BackendConfig)=>Promise<Identity|null>;rpc:Rpc;provider:Provider;providerConfigured:boolean};
const headers={'cache-control':'private, no-store',vary:'Cookie'};
const statusCodes:Record<string,number>={INVALID_INPUT:400,UNAUTHENTICATED:401,FORBIDDEN:403,CONVERSATION_NOT_FOUND:404,POI_NOT_FOUND:404,OPERATION_NOT_FOUND:404,
  ACCOUNT_DELETING:409,IDEMPOTENCY_KEY_REUSED:409,TURN_PENDING:409,INSUFFICIENT_CREDITS:402,RATE_LIMITED:429,AI_DISABLED:503,PROVIDER_BUDGET_EXHAUSTED:503};
function error(code:string,status=statusCodes[code]??503){return Response.json({error:{code}},{status,headers:{...headers,...(status===429?{'retry-after':'60'}:{})}});}
async function defaults():Promise<Dependencies>{
  const config=backendConfig();
  const runtime=await import('./runtime.ts');
  return {config,authenticate:readSession,rpc:runtime.serverRpc(config),provider:runtime.storyProvider,providerConfigured:runtime.modelConfiguration()!==null};
}
export async function chatRequest(request:Request,action:ChatAction,provided?:Dependencies):Promise<Response>{
  try {
    const deps=provided??await defaults();
    if(!deps.config)return error('NOT_CONFIGURED');
    const method=['history','operation','list'].includes(action)?'GET':'POST';
    if(request.method!==method)return error('METHOD_NOT_ALLOWED',405);
    if(request.headers.get('sec-fetch-site')==='cross-site'||(method==='POST'&&request.headers.get('origin')!==deps.config.appOrigin))return error('FORBIDDEN');
    const identity=await deps.authenticate(request,deps.config);
    if(!identity)return error('UNAUTHENTICATED');
    const subject=identity.user.id;
    if(method==='GET'){
      const url=new URL(request.url);
      const fields=[...url.searchParams.keys()];
      if(action==='list'){
        if(fields.length)return error('INVALID_INPUT');
        return Response.json(await deps.rpc('chat_conversations',{p_subject:subject}),{headers});
      }
      if(fields.length!==1)return error('INVALID_INPUT');
      if(action==='history'){
        const id=url.searchParams.get('conversation');
        if(!id||!UUID.test(id)||fields[0]!=='conversation')return error('INVALID_INPUT');
        return Response.json(await deps.rpc('chat_history',{p_subject:subject,p_conversation_id:id}),{headers});
      }
      if(action==='operation'){
        const key=url.searchParams.get('key');
        if(!key||!OPERATION_KEY.test(key)||fields[0]!=='key')return error('INVALID_INPUT');
        return Response.json(await deps.rpc('chat_operation',{p_subject:subject,p_key:key}),{headers});
      }
      return error('INVALID_INPUT');
    }
    if(request.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json')return error('INVALID_INPUT');
    const body=await readInput(request,8192);
    if(action==='create'){
      if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length>2||Object.keys(body).some(k=>!['id','poi_id'].includes(k))||
        typeof body.id!=='string'||!UUID.test(body.id)||(body.poi_id!==undefined&&body.poi_id!==null&&(typeof body.poi_id!=='string'||!UUID.test(body.poi_id))))return error('INVALID_INPUT');
      return Response.json(await deps.rpc('create_chat_conversation',{p_subject:subject,p_id:body.id,p_poi_id:body.poi_id??null}),{headers});
    }
    const input=parsePricedChatInput(body);
    // Configuration gate before debit. Runtime DB kill switch is enforced atomically in admission.
    if(!deps.providerConfigured)return error('AI_DISABLED');
    const fingerprint=createHash('sha256').update(JSON.stringify([input.conversation_id,input.question,input.max_answer_chars,input.max_credits])).digest('hex');
    const admission=await deps.rpc('admit_priced_chat_turn',{p_subject:subject,p_conversation_id:input.conversation_id,p_key:input.key,p_fingerprint:fingerprint,p_question:input.question,
      p_max_answer_chars:input.max_answer_chars,p_max_credits:input.max_credits}) as Admission;
    if(!admission||typeof admission.operation_id!=='string'||typeof admission.replay!=='boolean')return error('BACKEND_UNAVAILABLE');
    if(!admission.replay&&(!admission.billing||admission.billing.max_answer_chars!==input.max_answer_chars||admission.billing.reserved_credits!==input.max_credits))return error('BACKEND_UNAVAILABLE');
    return chatStream(admission,input.conversation_id,deps.rpc,deps.provider,request.signal);
  }catch(e){
    const raw=e instanceof Error?e.message:'';
    return error(Object.hasOwn(statusCodes,raw)?raw:'BACKEND_UNAVAILABLE');
  }
}
