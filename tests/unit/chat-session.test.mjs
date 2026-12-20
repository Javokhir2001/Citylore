import test from 'node:test';
import assert from 'node:assert/strict';
import * as session from '../../src/lib/chat-session.ts';
import { recoverChatOperation } from '../../src/lib/chat-client.ts';

test('new conversation navigates canonically before loading or enabling its composer, and remount reuses its id',async()=>{
  const calls=[];
  let url;
  const history={conversation:{id:'created/id'},messages:[]};
  const create=async()=>{calls.push('create');return history.conversation.id;};
  const navigate=path=>{calls.push('navigate');url=path;};
  const load=async id=>{calls.push(['load',id]);return history;};
  assert.equal(typeof session.initializeChatSession,'function','session must control canonical creation navigation');
  const first=await session.initializeChatSession(undefined,create,navigate,load);
  assert.equal(first,null,'old server props must never enable the composer after creating');
  assert.equal(url,'/chat?conversation=created%2Fid');
  assert.deepEqual(calls,['create','navigate']);
  const canonicalId=new URL(url,'https://citylore.test').searchParams.get('conversation');
  for(let remount=0;remount<2;remount++){
    assert.equal(await session.initializeChatSession(canonicalId,create,navigate,load),history);
  }
  assert.equal(calls.filter(call=>call==='create').length,1,'account refresh/remount must not create an empty conversation');
});

test('bare chat reuses the newest guide among newer POI conversations without creating or loading',async()=>{
  const calls=[];
  const recent=[{id:'poi-newest',poi_id:'place'},{id:'guide-newest',poi_id:null},{id:'guide-older',poi_id:null}];
  const fetcher=async(path,options={})=>{
    calls.push([path,options.method??'GET']);
    if(options.method==='POST')return Response.json({id:'unwanted-new-guide'});
    return Response.json(recent);
  };
  const list=await (await fetcher('/api/conversations')).json();
  const navigations=[];
  const result=await session.initializeChatSession(undefined,
    async()=>(await (await fetcher('/api/conversations',{method:'POST'})).json()).id,
    url=>navigations.push(url),()=>assert.fail('canonical navigation must happen before history load'),
    {recent:list});
  assert.equal(result,null);
  assert.deepEqual(navigations,['/chat?conversation=guide-newest']);
  assert.deepEqual(calls,[['/api/conversations','GET']]);
});

test('explicit conversation wins over recent guide, POI and deliberate New',async()=>{
  const loaded=[];
  const history={conversation:{id:'explicit'}};
  const result=await session.initializeChatSession('explicit',()=>assert.fail('must not create'),
    ()=>assert.fail('must not redirect'),async id=>{loaded.push(id);return history;},
    {recent:[{id:'guide',poi_id:null}],poiId:'place',fresh:true});
  assert.equal(result,history);assert.deepEqual(loaded,['explicit']);
});

for(const [name,options] of [['POI deep link',{poiId:'place'}],['deliberate New',{fresh:true}]]){
  test(name+' creates once despite a recent guide, then canonical remount only loads',async()=>{
    let creates=0;const navigations=[];
    const create=async()=>{creates++;return 'fresh-guide';};
    const load=async id=>({conversation:{id}});
    assert.equal(await session.initializeChatSession(undefined,create,url=>navigations.push(url),load,
      {recent:[{id:'old-guide',poi_id:null}],...options}),null);
    assert.deepEqual(navigations,['/chat?conversation=fresh-guide']);
    await session.initializeChatSession('fresh-guide',create,()=>assert.fail('must not redirect'),load);
    assert.equal(creates,1);
  });
}

test('bare chat with only POI recent entries creates one guide and does not reorder history',async()=>{
  const recent=[{id:'place-b',poi_id:'b'},{id:'place-a',poi_id:'a'}];
  const before=structuredClone(recent);let creates=0;
  assert.equal(await session.initializeChatSession(undefined,async()=>{creates++;return 'first-guide';},
    url=>assert.equal(url,'/chat?conversation=first-guide'),()=>assert.fail('navigate first'),{recent}),null);
  assert.equal(creates,1);assert.deepEqual(recent,before);
});

for(const mode of ['reuse','create','explicit']){
  test('identity abort prevents late '+mode+' navigation or load',async()=>{
    const controller=new AbortController();controller.abort();
    await assert.rejects(session.initializeChatSession(mode==='explicit'?'explicit':undefined,
      ()=>assert.fail('aborted owner must not create'),()=>assert.fail('aborted owner must not navigate'),
      ()=>assert.fail('aborted owner must not load'),
      {recent:mode==='reuse'?[{id:'old-owner-guide',poi_id:null}]:[],signal:controller.signal}),{name:'AbortError'});
  });
}

test('identity abort during creation prevents late canonical navigation',async()=>{
  const controller=new AbortController();
  await assert.rejects(session.initializeChatSession(undefined,async()=>{controller.abort();return 'old-owner-guide';},
    ()=>assert.fail('aborted owner must not navigate'),()=>assert.fail('navigate first'),
    {signal:controller.signal}),{name:'AbortError'});
});

test('interleaved TURN_PENDING discovers the other tab key and recovers by status only',async()=>{
  const id='conversation-one';
  const otherKey='other-tab-turn-00000001';
  let saved={conversation:{id},messages:[],pending_key:null};
  const requests=[];
  let polls=0;
  const fetcher=async(path,options={})=>{
    requests.push([path,options.method??'GET']);
    if(path==='/api/chat'){
      // This tab loaded idle history, then the other tab admitted its turn.
      saved={...saved,pending_key:otherKey};
      return Response.json({error:{code:'TURN_PENDING'}},{status:409});
    }
    if(path.startsWith('/api/conversations/history?'))return Response.json(saved);
    assert.equal(path,'/api/operations?key='+otherKey);
    return Response.json({conversation_id:id,status:++polls===1?'pending':'succeeded',message:{id:'answer'}});
  };
  assert.equal(saved.pending_key,null);
  const response=await fetcher('/api/chat',{method:'POST'});
  assert.equal((await response.json()).error.code,'TURN_PENDING');
  let remembered='this-tab-rejected-key';
  assert.equal(typeof session.recoverPendingChatTurn,'function','TURN_PENDING must discover the admitted operation');
  const result=await session.recoverPendingChatTurn(id,
    async conversation=>(await fetcher('/api/conversations/history?conversation='+conversation)).json(),
    key=>{remembered=key;},
    async(conversation,key)=>{
      assert.equal(conversation,id);assert.equal(remembered,otherKey);
      return recoverChatOperation(key,new AbortController().signal,fetcher,async()=>{});
    });
  assert.equal(result,true);
  assert.equal(remembered,otherKey);
  assert.deepEqual(requests,[['/api/chat','POST'],['/api/conversations/history?conversation='+id,'GET'],['/api/operations?key='+otherKey,'GET'],['/api/operations?key='+otherKey,'GET']]);
});

test('pending discovery tolerates completion before history reload without polling a rejected key',async()=>{
  const found=await session.recoverPendingChatTurn('conversation-one',
    async()=>({conversation:{id:'conversation-one'},pending_key:null}),
    ()=>assert.fail('no pending key to remember'),()=>assert.fail('no pending operation to poll'));
  assert.equal(found,false);
});

test('failed status recovery retains the discovered key for an explicit status-only retry',async()=>{
  let remembered=null;
  const key='other-tab-turn-00000001';
  await assert.rejects(session.recoverPendingChatTurn('conversation-one',
    async()=>({conversation:{id:'conversation-one'},pending_key:key}),
    value=>{remembered=value;},async()=>{throw Error('STILL_PENDING');}),/STILL_PENDING/);
  assert.equal(remembered,key);
});

test('pending discovery fails closed on unavailable, mismatched or invalid owned history',async()=>{
  const remember=()=>assert.fail('must not remember an unverified key');
  const recover=()=>assert.fail('must not poll an unverified key');
  await assert.rejects(session.recoverPendingChatTurn('conversation-one',async()=>{throw Error('offline');},remember,recover),/offline/);
  for(const history of [
    {conversation:{id:'different-conversation'},pending_key:'other-tab-turn-00000001'},
    {conversation:{id:'conversation-one'},pending_key:'invalid'},
  ])await assert.rejects(session.recoverPendingChatTurn('conversation-one',async()=>history,remember,recover),/RECOVERY_REQUIRED/);
});
