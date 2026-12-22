import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import ts from 'typescript';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../../src/components/chat-panel.tsx',import.meta.url),'utf8');
const compile=text=>ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
// Use the real shared pricing module, never a fixture price calculation.
const pricingModule={exports:{}};
vm.runInNewContext(compile(await readFile(new URL('../../src/lib/chat-pricing.ts',import.meta.url),'utf8')),{module:pricingModule,exports:pricingModule.exports,require});
const pricing=pricingModule.exports;

async function fixture(balance=7,{recover=false,errorCode=null}={}) {
  const slots=[],effects=[],posts=[],storage=new Map();
  let index=0,tree;
  const history={conversation:{id:'conversation-a',title:'City guide',poi_id:null},messages:[]};
  const react={
    useState(initial){const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
    useRef(initial){const i=index++;return slots[i]??={current:initial};},
    useEffect(fn,deps){const i=index++;if(!slots[i]){slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}},
  };
  const jsx=(type,props)=>({type,props});
  const module={exports:{}};
  vm.runInNewContext(compile(source),{module,exports:module.exports,AbortController,TextEncoder,crypto,console,
    sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    window:{location:{replace(){}}},
    fetch:async(path,options)=>{
      if(path==='/api/chat'){posts.push(JSON.parse(options.body));return errorCode?{ok:false,json:async()=>({error:{code:errorCode}})}:{ok:true};}
      return {ok:true,json:async()=>path==='/api/conversations'?[]:history};
    },
    require:id=>{
      if(id==='react')return react;
      if(id==='react/jsx-runtime')return {jsx,jsxs:jsx};
      if(id.includes('use-account'))return {useAccount:()=>({status:'signed-in',account:{user:{id:'owner'},profile:{credit_balance:balance}},refresh:async()=>true})};
      if(id.includes('chat-pricing')){assert.ok(pricing,'shared pricing module must exist');return pricing;}
      if(id.includes('chat-session'))return {initializeChatSession:async(_id,_create,_navigate,load)=>load('conversation-a'),recoverPendingChatTurn:async()=>false};
      if(id.includes('chat-client'))return {readChatStream:async()=>{if(recover)throw Error('interrupted');},recoverChatOperation:async()=>({conversation_id:'conversation-a',status:'failed'})};
      if(id.includes('guest-chat'))return {GuestChat:()=>null};
      if(id.includes('chat-view'))return {ChatView:()=>null};
      throw Error('Unexpected import '+id);
    },
  });
  const session=module.exports.ChatPanel({conversationId:'conversation-a'});
  const nodes=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];
  const render=()=>{index=0;tree=session.type(session.props);while(effects.length)effects.shift()();return tree;};
  const flush=async()=>{for(let i=0;i<4;i++){await new Promise(resolve=>setImmediate(resolve));render();}};
  const find=(type)=>nodes(tree).find(node=>node.type===type);
  const text=(node)=>node==null||typeof node==='boolean'?'':typeof node==='object'?[node.props?.children].flat(Infinity).map(text).join(''):String(node);
  render();await flush();
  return {render,flush,find,text:(node=tree)=>text(node),posts,storage,change(question){find('textarea').props.onChange({target:{value:question}});render();},select(value){find('select').props.onChange({target:{value:String(value)}});render();},async submit(){find('form').props.onSubmit({preventDefault(){}});await flush();}};
}

test('known pre-admission validation rejection does not claim a generation refund',async()=>{
 const f=await fixture(7,{errorCode:'INVALID_INPUT'});f.change('Where?');await f.submit();
 assert.match(f.text(),/Review your question and credit limit/);assert.doesNotMatch(f.text(),/reserved credits have been refunded/);
 assert.equal(f.storage.size,0);assert.equal(f.posts.length,1);
});

test('composer exposes an answer limit and visible question/max reservation pricing',async()=>{
  const f=await fixture();
  f.change('Where?');
  assert.ok(f.find('select'),'answer length must be selectable before sending');
  assert.equal(f.find('select').props.value,500);
  assert.match(f.text(),/Question: 6 characters · 1 credit/);
  assert.match(f.text(),/Maximum total: 2 credits/);
  assert.match(f.text(),/1 credit per started 500 question \+ answer characters/);
  assert.match(f.text(),/Unused reservation is released/);
  assert.match(f.text(),/Incomplete answers are refunded/);
  assert.doesNotMatch(f.text(f.find('details')),/Incomplete answers|reservation|Privacy & credits/,'pricing must not be inside collapsed details');
  assert.doesNotMatch(f.text(),/1 per completed answer/);
});

test('send reserves the displayed quote with the selected answer character limit',async()=>{
  const f=await fixture();
  f.change('😀'.repeat(501));
  f.select(1000);
  assert.match(f.text(),/Question: 501 characters · 2 credits/);
  assert.match(f.text(),/Maximum total: 4 credits/);
  await f.submit();
  assert.equal(f.posts.length,1);
  assert.equal(f.posts[0].max_answer_chars,1000);
  assert.equal(f.posts[0].max_credits,4);
  assert.equal(f.posts[0].question,'😀'.repeat(501));
  assert.match(f.posts[0].key,/^[A-Za-z0-9_-]{16,100}$/);
  assert.equal(f.storage.size,0);
});

test('unaffordable reservations are blocked in both submit button and submit handler',async()=>{
  const f=await fixture(1);
  f.change('q'.repeat(500));
  assert.equal(f.find('select').props.value,1);
  assert.match(f.text(),/Maximum total: 2 credits/);
  assert.equal(f.find('button').props.disabled,true);
  await f.submit();
  assert.equal(f.posts.length,0);
});

test('UTF-8 byte limit is enforced even when submitting the form directly',async()=>{
  const f=await fixture(20);
  f.change('😀'.repeat(1001));
  assert.equal(f.find('button').props.disabled,true);
  assert.match(f.text(),/4004\/4000 input bytes/);
  await f.submit();
  assert.equal(f.posts.length,0);
});

test('interrupted answers recover without resending and describe a multi-credit refund',async()=>{
  const f=await fixture(7,{recover:true});
  f.change('Where?');
  f.select(1000);
  await f.submit();
  assert.equal(f.posts.length,1,'recovery must never resend the question');
  assert.equal(f.storage.size,0);
  assert.match(f.text(),/reserved credits have been refunded/);
  assert.doesNotMatch(f.text(),/Its credit has been refunded/);
});

test('one-credit balance derives an affordable scalar-aware answer allowance',async()=>{
  const f=await fixture(1);
  f.change('😀');
  assert.equal(f.find('select').props.value,499);
  assert.match(f.text(),/Question: 1 characters · 1 credit/);
  assert.match(f.text(),/Maximum total: 1 credit\./);
  assert.equal(f.find('button').props.disabled,false);
  await f.submit();
  assert.equal(f.posts[0].max_answer_chars,499);
  assert.equal(f.posts[0].max_credits,1);
});

test('4000 input bytes are accepted while invalid Unicode and empty balances cannot send',async()=>{
  const f=await fixture(20);
  f.change('😀'.repeat(1000));
  assert.equal(f.find('button').props.disabled,false);
  await f.submit();
  assert.equal(f.posts.length,1);
  f.change('\ud800');
  assert.match(f.text(),/Remove invalid Unicode/);
  assert.equal(f.find('button').props.disabled,true);
  await f.submit();
  assert.equal(f.posts.length,1);
  const empty=await fixture(0);
  empty.change('Where?');
  assert.equal(empty.find('button').props.disabled,true);
  await empty.submit();
  assert.equal(empty.posts.length,0);
});

test('answer selector retains the five adjustable length choices',async()=>{
  const f=await fixture(20);
  assert.deepEqual(Array.from(f.find('select').props.children,option=>option.props.value),[250,500,1000,2000,4000]);
  f.change('Where?');
  f.select(4000);
  assert.equal(f.find('select').props.value,4000);
  await f.submit();
  assert.equal(f.posts[0].max_answer_chars,4000);
  assert.equal(f.posts[0].max_credits,9);
});
