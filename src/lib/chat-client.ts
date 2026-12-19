export type ChatEvent = {type:'op'|'token'|'done'|'error'|'recovery';id?:string;text?:string;messageId?:string;code?:string;status?:string};
export type OperationState = {operation_id:string;conversation_id:string;status:'pending'|'succeeded'|'failed'|'refunded';message:{id:string;content:string}|null};
export async function readChatStream(response:Response,onEvent:(event:ChatEvent)=>void){
  if(!response.ok||!response.body)throw Error('RECOVERY_REQUIRED');
  const reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});
  let buffer='';let terminal=false;let bytes=0;
  function line(text:string){
    const e=JSON.parse(text) as ChatEvent;
    if(!e||!['op','token','done','error','recovery'].includes(e.type))throw Error('RECOVERY_REQUIRED');
    if(e.type==='token'&&typeof e.text!=='string')throw Error('RECOVERY_REQUIRED');
    if(e.type==='done'&&typeof e.messageId!=='string')throw Error('RECOVERY_REQUIRED');
    if(['done','error','recovery'].includes(e.type))terminal=true;
    onEvent(e);
    if(e.type==='error'||e.type==='recovery')throw Error('RECOVERY_REQUIRED');
  }
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      // Include JSON escaping and a separate envelope per content character,
      // not only the server's 32,000-byte aggregate output limit.
      bytes+=value.byteLength;if(bytes>2_000_000)throw Error('RECOVERY_REQUIRED');
      buffer+=decoder.decode(value,{stream:true});
      let index;while((index=buffer.indexOf('\n'))>=0){const text=buffer.slice(0,index);buffer=buffer.slice(index+1);if(text)line(text);}
    }
    buffer+=decoder.decode();if(buffer.trim())line(buffer);
    if(!terminal)throw Error('RECOVERY_REQUIRED');
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
const pause=(ms:number,signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  const abort=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
  signal.addEventListener('abort',abort,{once:true});
});
export async function recoverChatOperation(key:string,signal:AbortSignal,fetcher:typeof fetch=fetch,wait=pause):Promise<OperationState>{
  let delay=500;
  for(let attempt=0;attempt<14;attempt++){
    signal.throwIfAborted();
    const response=await fetcher('/api/operations?key='+encodeURIComponent(key),{method:'GET',credentials:'same-origin',cache:'no-store',signal});
    if(response.status===404){await wait(delay,signal);delay=Math.min(delay*2,4000);continue;}
    if(!response.ok)throw Error('RECOVERY_REQUIRED');
    const operation=await response.json() as OperationState;
    if(!['pending','succeeded','failed','refunded'].includes(operation.status))throw Error('RECOVERY_REQUIRED');
    if(operation.status!=='pending')return operation;
    await wait(delay,signal);delay=Math.min(delay*2,4000);
  }
  throw Error('STILL_PENDING');
}
