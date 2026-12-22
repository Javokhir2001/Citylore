'use client';

import { useEffect, useRef, useState } from 'react';
import { useAccount } from '../lib/hooks/use-account';
import { GuestChat } from './guest-chat';
import { readChatStream, recoverChatOperation } from '../lib/chat-client';
import { initializeChatSession, recoverPendingChatTurn } from '../lib/chat-session';
import { ChatView, type ChatMessage } from './chat-view';
import { quoteChat, unicodeLength } from '../lib/chat-pricing';
const button='min-h-11 rounded-sm border border-rule px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50';
type Conversation={id:string;title:string;poi_id:string|null};
type History={conversation:Conversation;messages:ChatMessage[];pending_key?:string|null};
const errors:Record<string,string>={INVALID_INPUT:'Review your question and credit limit, then send again. Your credits have not been charged.',AI_DISABLED:'AI storytelling is not enabled yet. Your credits have not been charged.',INSUFFICIENT_CREDITS:'You do not have enough credits for another answer.',RATE_LIMITED:'Please wait before asking another question.',PROVIDER_BUDGET_EXHAUSTED:'Today’s storytelling allowance is used up. Your credits have not been charged.',POI_NOT_FOUND:'This place is no longer published.',CONVERSATION_NOT_FOUND:'This conversation is unavailable.',UNAUTHENTICATED:'Your session ended. Sign in again.',ACCOUNT_DELETING:'This account is being deleted.',TURN_PENDING:'Another answer is still being processed. Check its status before sending again.'};
export function ChatPanel({poiId,conversationId,fresh=false}:{poiId?:string;conversationId?:string;fresh?:boolean}){
  const account=useAccount();
  if(account.status==='loading')return <p role="status" className="text-muted">Checking your account…</p>;
  if(account.status==='unconfigured')return <section className="space-y-3"><h2 className="text-xl font-medium">Storytelling is not connected</h2><p className="text-muted">No messages are sent and no credits are charged.</p></section>;
  if(account.status!=='signed-in')return <GuestChat intent={conversationId?'/chat?conversation='+conversationId:poiId?'/chat?poi='+poiId:fresh?'/chat?new=1':'/chat'}/>;
  if(!account.account?.profile)return <p className="text-muted">Complete <a href="/profile" className="underline">account setup</a> before starting a conversation.</p>;
  return <SessionChat key={`${account.account.user.id}:${conversationId??''}:${poiId??''}:${fresh}`} owner={account.account.user.id} balance={account.account.profile.credit_balance} refresh={account.refresh} fresh={fresh} {...(poiId?{poiId}:{})} {...(conversationId?{initialConversation:conversationId}:{})}/>;
}
function SessionChat({owner,balance,refresh,poiId,initialConversation,fresh}:{owner:string;balance:number;refresh:()=>Promise<boolean>;poiId?:string;initialConversation?:string;fresh:boolean}){
  const [history,setHistory]=useState<History|null>(null);
  const [recent,setRecent]=useState<Conversation[]>([]);
  const [question,setQuestion]=useState('');
  const [preferredAnswerLimit,setPreferredAnswerLimit]=useState(500);
  let questionCharacters=0;
  let validQuestion=true;
  try{questionCharacters=unicodeLength(question);}catch{validQuestion=false;}
  const inputBytes=new TextEncoder().encode(question).length;
  const answerLimit=Math.min(preferredAnswerLimit,Math.max(1,Math.min(4000,balance*500-questionCharacters)));
  const quote=validQuestion?quoteChat(question,answerLimit):null;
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
      setState('idle');setNotice(operation.status==='succeeded'?'Answer saved.':'The answer did not complete. Its reserved credits have been refunded; you may explicitly send a new question.');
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
        {
          const loaded=await initializeChatSession(initialConversation,async()=>{
            newId.current??=crypto.randomUUID();
            const created=await json('/api/conversations',controller.signal,{id:newId.current,poi_id:poiId});
            return created.id;
          },url=>window.location.replace(url),id=>load(id,controller.signal),{
            recent:Array.isArray(list)?list:[],fresh,signal:controller.signal,...(poiId?{poiId}:{}),
          });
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
    if(!history||!controller||controller.signal.aborted||state!=='idle'||pending.current||!question.trim()||inputBytes>4000||!quote||balance<quote.maxCredits)return;
    const key=crypto.randomUUID();pending.current=key;setState('sending');setPartial('');setNotice('');
    try{sessionStorage.setItem(marker(history.conversation.id),key);}catch{/* current-tab recovery uses pending ref */}
    try{
      const response=await fetch('/api/chat',{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,
        headers:{'content-type':'application/json'},body:JSON.stringify({conversation_id:history.conversation.id,key,question,max_answer_chars:answerLimit,max_credits:quote.maxCredits})});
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
  return <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_240px] gap-5 compact:grid-cols-1 compact:grid-rows-[minmax(0,1fr)_auto]">
    <div className="flex min-h-0 min-w-0 flex-col rounded-2xl border border-rule bg-paper">
      <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-rule px-5 compact:px-4">
        <h2 className="truncate text-sm font-medium">{history?.conversation.title??'Tashkent city guide'}</h2>
        <a href="/map" className="inline-flex min-h-11 shrink-0 items-center text-xs underline underline-offset-4">Open map</a>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 compact:px-2" tabIndex={0} aria-label="Conversation messages">
        {state==='loading'&&<p role="status" className="text-sm text-muted">Opening your city guide…</p>}
        {history&&<ChatView title={history.conversation.title} messages={history.messages} partial={partial} state={state}/>}
      </div>
      <div className="shrink-0 px-5 pb-4 compact:px-3">
        {notice&&<p className="pb-3 text-sm text-muted" role="status" aria-live="polite">{notice}</p>}
        {state==='unresolved'&&history&&<button type="button" className={`${button} mb-3`} onClick={()=>{
          const controller=lifetime.current;if(!controller)return;
          if(pendingDiscovery.current)void discoverPending(history.conversation.id,controller.signal);
          else if(pending.current)void recover(history.conversation.id,pending.current,controller.signal);
        }}>Check operation status</button>}
        {history&&<form className="space-y-2" onSubmit={event=>{event.preventDefault();void send();}}>
          <div className="flex items-end gap-2 rounded-2xl border border-rule bg-surface p-2 focus-within:border-ink">
            <label htmlFor="chat-question" className="sr-only">Message your city guide</label>
            <textarea id="chat-question" className="block max-h-40 min-h-12 w-full min-w-0 resize-y rounded-sm bg-transparent px-3 py-3 text-[15px] leading-6 outline-offset-0 placeholder:text-muted placeholder:opacity-100" placeholder="What would you like to discover?" value={question} maxLength={4000} rows={2}
              disabled={state!=='idle'} onChange={event=>setQuestion(event.target.value)} aria-describedby="chat-cost"/>
            <button className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full bg-ink px-4 text-sm font-medium text-paper disabled:cursor-not-allowed disabled:opacity-50" type="submit" disabled={!question.trim()||inputBytes>4000||state!=='idle'||!quote||balance<quote.maxCredits}>{state==='sending'?'Receiving…':'Send'}</button>
          </div>
          <div className="space-y-2 text-xs text-muted">
            <label htmlFor="chat-answer-limit" className="flex flex-wrap items-center gap-2">Maximum answer length
              <select id="chat-answer-limit" className="min-h-11 rounded-sm border border-rule bg-paper px-2" value={answerLimit} disabled={state!=='idle'} onChange={event=>setPreferredAnswerLimit(Number(event.target.value))} aria-describedby="chat-cost">
                {[...new Set([250,500,1000,2000,4000,answerLimit])].sort((a,b)=>a-b).map(limit=><option key={limit} value={limit}>{limit} characters</option>)}
              </select>
            </label>
            <p>{balance} credits available. {quote&&<>Question: {quote.questionCharacters} characters · {quote.questionCredits} {quote.questionCredits===1?'credit':'credits'}. Maximum total: {quote.maxCredits} {quote.maxCredits===1?'credit':'credits'}.</>}</p>
            <p id="chat-cost" className="leading-relaxed">1 credit per started 500 question + answer characters, minimum 1 credit. The maximum total is reserved before sending. Unused reservation is released. Incomplete answers are refunded. Your question and relevant conversation context are sent to Amazon Bedrock when storytelling is enabled. No location is included. {inputBytes}/4000 input bytes.</p>
            {!validQuestion&&<p role="alert">Remove invalid Unicode characters before sending.</p>}
          </div>
        </form>}
      </div>
    </div>
    <aside className="min-h-0 min-w-0 overflow-y-auto py-2 compact:hidden" aria-label="Recent conversations">
      <a href="/chat?new=1" className={`${button} mb-5 inline-flex items-center`}>New conversation</a>
      <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">Your conversations</h2>
      {recent.length===0&&<p className="text-sm text-muted">Your next discovery starts with a question.</p>}
      <ul className="space-y-1">{recent.map(conversation=><li key={conversation.id}><a href={'/chat?conversation='+encodeURIComponent(conversation.id)} aria-current={history?.conversation.id===conversation.id?'page':undefined} className="block min-h-11 break-words rounded-sm px-3 py-3 text-sm hover:bg-surface aria-[current=page]:bg-surface aria-[current=page]:font-medium">{conversation.title}</a></li>)}</ul>
    </aside>
    <details className="hidden compact:block"><summary className="inline-flex min-h-11 cursor-pointer items-center text-sm">Your conversations</summary><a className={`${button} inline-flex items-center`} href="/chat?new=1">New conversation</a><ul>{recent.map(conversation=><li key={conversation.id}><a className="inline-flex min-h-11 items-center break-words py-2 text-sm underline" href={'/chat?conversation='+encodeURIComponent(conversation.id)}>{conversation.title}</a></li>)}</ul></details>
  </div>;
}
