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
