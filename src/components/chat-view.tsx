export type ChatMessage = {id:string;role:'user'|'assistant';content:string;sources?:unknown};
function sources(value:unknown):{url:string;title:string}[]{
  if(!Array.isArray(value))return [];
  return value.slice(0,10).flatMap(source=>{
    if(!source||typeof source!=='object'||typeof source.url!=='string'||source.url.length>2048)return [];
    try{const url=new URL(source.url);if(url.protocol!=='https:'||url.username||url.password)return [];
      return [{url:url.href,title:typeof source.title==='string'?source.title.slice(0,160):url.hostname}];
    }catch{return [];}
  });
}
export function ChatView({title,messages,partial,state}:{title:string;messages:ChatMessage[];partial:string;state:string}){
  return <section aria-label="Conversation" className="min-w-0 space-y-6">
    <h2 className="text-xl font-medium">{title}</h2>
    {messages.length===0&&<p className="text-sm leading-relaxed text-muted">Ask about this place. Answers use its published story and curated facts, not live web searches.</p>}
    <ol className="space-y-6" aria-label="Saved messages">{messages.map(message=><li key={message.id} className="min-w-0 space-y-2 border-b border-rule pb-5">
      <p className="text-xs font-medium uppercase tracking-wider text-muted">{message.role==='user'?'You':'CityLore'}</p>
      <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{message.content}</p>
      {message.role==='assistant'&&sources(message.sources).length>0&&<div className="space-y-1 text-sm text-muted"><p>Curated references for this place</p><ul>{sources(message.sources).map((s,i)=><li key={i}><a className="underline underline-offset-4" href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a></li>)}</ul></div>}
    </li>)}</ol>
    {partial&&<div className="space-y-2 border-l-2 border-rule pl-4" aria-label="Provisional answer">
      <p className="text-xs text-muted">Not saved yet · {state==='sending'?'Receiving answer':'Checking operation'}</p>
      <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{partial}</p>
    </div>}
  </section>;
}
