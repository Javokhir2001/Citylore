'use client';

import { useEffect, useRef, useState } from 'react';
import { useAccount } from '../lib/hooks/use-account';
import { readChatStream, recoverChatOperation } from '../lib/chat-client';
import { initializeChatSession, recoverPendingChatTurn } from '../lib/chat-session';
import { ChatView, type ChatMessage } from './chat-view';
const button='min-h-11 rounded-sm border border-rule px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50';
type Conversation={id:string;title:string;poi_id:string};
type History={conversation:Conversation;messages:ChatMessage[];pending_key?:string|null};
const errors:Record<string,string>={AI_DISABLED:'AI storytelling is not enabled yet. Your credits have not been charged.',INSUFFICIENT_CREDITS:'You do not have enough credits for another answer.',RATE_LIMITED:'Please wait before asking another question.',PROVIDER_BUDGET_EXHAUSTED:'Today’s storytelling allowance is used up. Your credits have not been charged.',POI_NOT_FOUND:'This place is no longer published.',CONVERSATION_NOT_FOUND:'This conversation is unavailable.',UNAUTHENTICATED:'Your session ended. Sign in again.',ACCOUNT_DELETING:'This account is being deleted.',TURN_PENDING:'Another answer is still being processed. Check its status before sending again.'};
export function ChatPanel({poiId,conversationId}:{poiId?:string;conversationId?:string}){
  const account=useAccount();
  if(account.status==='loading')return <p role="status" className="text-muted">Checking your account…</p>;
  if(account.status==='unconfigured')return <section className="space-y-3"><h2 className="text-xl font-medium">Storytelling is not connected</h2><p className="text-muted">No messages are sent and no credits are charged.</p></section>;
  if(account.status!=='signed-in')return <div className="space-y-4"><p className="text-muted">Sign in to ask about a place and save your conversation.</p><a className={`${button} inline-flex items-center`} href="/login">Sign in</a></div>;
  if(!account.account?.profile)return <p className="text-muted">Complete <a href="/profile" className="underline">account setup</a> before starting a conversation.</p>;
  return <SessionChat key={`${account.account.user.id}:${conversationId??''}:${poiId??''}`} owner={account.account.user.id} balance={account.account.profile.credit_balance} refresh={account.refresh} {...(poiId?{poiId}:{})} {...(conversationId?{initialConversation:conversationId}:{})}/>;
}
function SessionChat({owner,balance,refresh,poiId,initialConversation}:{owner:string;balance:number;refresh:()=>Promise<boolean>;poiId?:string;initialConversation?:string}){
  const [history,setHistory]=useState<History|null>(null);
  const [recent,setRecent]=useState<Conversation[]>([]);
  const [question,setQuestion]=useState('');
  const [partial,setPartial]=useState('');
  const [state,setState]=useState<'loading'|'idle'|'sending'|'recovering'|'unresolved'>('loading');
  const [notice,setNotice]=useState('');
  const lifetime=useRef<AbortController|null>(null);
  const pending=useRef<string|null>(null);
  const pendingDiscovery=useRef(false);
  const newId=useRef<string|null>(null);
  const marker=(conversation:string)=>`citylore:pending:${owner}:${conversation}`;
  async function json(path:string,signal:AbortSignal,body?:object){
    const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal,
      ...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
    const value=await response.json();signal.throwIfAborted();
    if(!response.ok)throw Error(value?.error?.code??'BACKEND_UNAVAILABLE');
    return value;
  }
  async function load(id:string,signal:AbortSignal){
    const value=await json('/api/conversations/history?conversation='+encodeURIComponent(id),signal) as History;
    if(!value?.conversation||!Array.isArray(value.messages))throw Error('BACKEND_UNAVAILABLE');
    signal.throwIfAborted();setHistory(value);setPartial('');return value;
  }
  async function recover(id:string,key:string,signal:AbortSignal){
    setState('recovering');setNotice('Checking the saved operation. This does not send another question or charge again.');
    try{
      const operation=await recoverChatOperation(key,signal);
      if(operation.conversation_id!==id)throw Error('RECOVERY_REQUIRED');
      await load(id,signal);
      pending.current=null;try{sessionStorage.removeItem(marker(id));}catch{/* memory recovery still available */}
      setState('idle');setNotice(operation.status==='succeeded'?'Answer saved.':'The answer did not complete. Its credit has been refunded; you may explicitly send a new question.');
      void refresh();
    }catch{
      if(signal.aborted)return;
      setState('unresolved');setPartial('');setNotice('The operation is not confirmed yet. Check again before sending a new question; no automatic resend will occur.');
    }
  }
  async function discoverPending(id:string,signal:AbortSignal){
    setState('recovering');setPartial('');setNotice(errors.TURN_PENDING!);
    try{
      const found=await recoverPendingChatTurn(id,conversation=>load(conversation,signal),key=>{
        pending.current=key;pendingDiscovery.current=false;
        try{sessionStorage.setItem(marker(id),key);}catch{/* current-tab recovery uses pending ref */}
      },(conversation,key)=>recover(conversation,key,signal));
      if(!found){
        pendingDiscovery.current=false;setState('idle');setNotice('Conversation refreshed. The other answer is no longer pending.');
        void refresh();
      }
    }catch{
      if(signal.aborted)return;
      setState('unresolved');setNotice('The pending operation could not be loaded. Check its status again before sending; no automatic resend will occur.');
    }
  }
  useEffect(()=>{
    const controller=new AbortController();lifetime.current=controller;
    void (async()=>{
      try{
        const list=await json('/api/conversations',controller.signal);
        if(Array.isArray(list))setRecent(list);
        if(initialConversation||poiId){
          const loaded=await initializeChatSession(initialConversation,async()=>{
            newId.current??=crypto.randomUUID();
            const created=await json('/api/conversations',controller.signal,{id:newId.current,poi_id:poiId});
            return created.id;
          },url=>window.location.replace(url),id=>load(id,controller.signal));
          // A full canonical navigation supplies fresh server props. Do not
          // enable a composer in the old POI-keyed session while it is pending.
          if(!loaded)return;
          const id=loaded.conversation.id;
          let key:string|null=loaded.pending_key??null;try{key=key??sessionStorage.getItem(marker(id));}catch{/* storage may be disabled */}
          if(key&&/^[A-Za-z0-9_-]{16,100}$/.test(key)){pending.current=key;await recover(id,key,controller.signal);return;}
        }
        setState('idle');
      }catch(e){if(!controller.signal.aborted){setState('idle');setNotice(errors[e instanceof Error?e.message:'']??'The conversation could not be loaded. Reload to try again.');}}
    })();
    return()=>{controller.abort();lifetime.current=null;};
    // All private state is owned by this keyed session instance. Identity/URL
    // changes unmount it, aborting requests before another owner can render it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  async function send(){
    const controller=lifetime.current;
    if(!history||!controller||controller.signal.aborted||state!=='idle'||pending.current||!question.trim())return;
    const key=crypto.randomUUID();pending.current=key;setState('sending');setPartial('');setNotice('');
    try{sessionStorage.setItem(marker(history.conversation.id),key);}catch{/* current-tab recovery uses pending ref */}
    try{
      const response=await fetch('/api/chat',{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,
        headers:{'content-type':'application/json'},body:JSON.stringify({conversation_id:history.conversation.id,key,question})});
      controller.signal.throwIfAborted();
      if(!response.ok){
        const data=await response.json();controller.signal.throwIfAborted();
        // Unknown/upstream failures can follow a committed admission.
        // Preserve the key and recover rather than permitting a new debit.
        if(!Object.hasOwn(errors,data?.error?.code??''))throw Error('RECOVERY_REQUIRED');
        pending.current=null;try{sessionStorage.removeItem(marker(history.conversation.id));}catch{}
        if(data?.error?.code==='TURN_PENDING'){
          pendingDiscovery.current=true;
          await discoverPending(history.conversation.id,controller.signal);return;
        }
        setState('idle');setNotice(errors[data?.error?.code]??'The question could not be sent. Try again.');return;
      }
      await readChatStream(response,event=>{controller.signal.throwIfAborted();if(event.type==='token')setPartial(text=>text+(event.text??''));});
      controller.signal.throwIfAborted();
      await load(history.conversation.id,controller.signal);pending.current=null;
      try{sessionStorage.removeItem(marker(history.conversation.id));}catch{}
      setQuestion('');setState('idle');setNotice('Answer saved.');void refresh();
    }catch{
      if(!controller.signal.aborted)await recover(history.conversation.id,key,controller.signal);
    }
  }
  return <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_220px]">
    <div className="min-w-0 max-w-[760px] space-y-6">
      {state==='loading'&&<p role="status" className="text-muted">Loading your conversations…</p>}
      {history?<ChatView title={history.conversation.title} messages={history.messages} partial={partial} state={state}/>:state!=='loading'&&<p className="text-muted">Choose a place on the <a href="/map" className="underline">map</a> or open a saved conversation.</p>}
      <p className="text-sm text-muted" role="status" aria-live="polite">{notice}</p>
      {state==='unresolved'&&history&&<button type="button" className={button} onClick={()=>{
        const controller=lifetime.current;if(!controller)return;
        if(pendingDiscovery.current)void discoverPending(history.conversation.id,controller.signal);
        else if(pending.current)void recover(history.conversation.id,pending.current,controller.signal);
      }}>Check operation status</button>}
      {history&&<form className="space-y-3 rounded-sm border border-rule p-5" onSubmit={event=>{event.preventDefault();void send();}}>
        <label htmlFor="chat-question" className="text-sm font-medium">Your question about this place</label>
        <textarea id="chat-question" className="block min-h-24 w-full resize-y bg-transparent text-[15px] outline-offset-4" value={question} maxLength={4000} rows={3}
          disabled={state!=='idle'} onChange={e=>setQuestion(e.target.value)} aria-describedby="chat-cost"/>
        <p id="chat-cost" className="text-xs leading-relaxed text-muted">1 credit per completed answer. Incomplete answers are refunded. Your question and relevant conversation context are sent to Amazon Bedrock when storytelling is enabled. Location is not included.</p>
        <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-muted">{balance} credits · {new TextEncoder().encode(question).length}/4000 input bytes</span>
          <button className={button} type="submit" disabled={!question.trim()||new TextEncoder().encode(question).length>4000||state!=='idle'||balance<1}>{state==='sending'?'Receiving…':'Send question'}</button></div>
      </form>}
    </div>
    <aside className="space-y-4 border-t border-rule pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0" aria-label="Recent conversations">
      <h2 className="text-sm font-medium">Recent conversations</h2>
      <ul className="space-y-2">{recent.map(c=><li key={c.id}><a href={'/chat?conversation='+encodeURIComponent(c.id)} className="block min-h-11 break-words py-2 text-sm underline underline-offset-4">{c.title}</a></li>)}</ul>
      <a className={`${button} inline-flex items-center`} href="/map">Explore places</a>
    </aside>
  </div>;
}
