import { publicSourceUrl } from '../lib/source-url.ts';

export type ChatMessage = {id:string;role:'user'|'assistant';content:string;sources?:unknown};
function sources(value:unknown):{url:string;title:string}[]{
  if(!Array.isArray(value))return [];
  return value.slice(0,10).flatMap(source=>{
    if(!source||typeof source!=='object'||typeof source.url!=='string'||source.url.length>2048)return [];
    const url=publicSourceUrl(source.url);
    if(!url)return [];
    return [{url,title:typeof source.title==='string'?source.title.slice(0,160):new URL(url).hostname}];
  });
}
export function ChatView({title,messages,partial,state}:{title:string;messages:ChatMessage[];partial:string;state:string}){
  return <section aria-label="Conversation" className="min-w-0 space-y-6">
    <h2 className="sr-only">{title}</h2>
    {messages.length===0&&!partial&&<div className="mx-auto flex max-w-md flex-col items-center px-4 py-12 text-center compact:py-8">
      <img src="/illustrations/houses.svg" width="134" height="76" alt="" className="mb-6"/>
      <h3 className="text-3xl font-medium tracking-tight">Where shall we go?</h3>
      <p className="mt-3 text-sm leading-relaxed text-muted">A little history, a new perspective, or help planning your day. Make yourself at home.</p>
    </div>}
    <ol role="log" aria-live="polite" aria-relevant="additions" className="space-y-5" aria-label="Saved messages">{messages.map(message=><li key={message.id} className={`min-w-0 max-w-[88%] space-y-2 rounded-2xl px-5 py-4 compact:max-w-[94%] compact:px-4 ${message.role==='user'?'ml-auto bg-surface':'mr-auto'}`}>
      <p className="text-xs font-medium text-muted">{message.role==='user'?'You':'CityLore'}</p>
      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[15px] leading-relaxed">{message.content}</p>
      {message.role==='assistant'&&sources(message.sources).length>0&&<details className="text-sm text-muted"><summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">Sources</summary><ul>{sources(message.sources).map((source,i)=><li key={i}><a className="inline-flex min-h-11 items-center break-words underline underline-offset-4" href={source.url} target="_blank" rel="noreferrer noopener">{source.title}</a></li>)}</ul></details>}
    </li>)}</ol>
    {partial&&<div className="mr-auto max-w-[94%] space-y-2 rounded-2xl px-5 py-4" aria-label="Provisional answer">
      <p className="text-xs text-muted">Not saved yet · {state==='sending'?'Receiving answer':'Checking operation'}</p>
      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[15px] leading-relaxed">{partial}</p>
    </div>}
  </section>;
}
