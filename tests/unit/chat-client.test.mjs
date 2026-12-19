import test from 'node:test';
import assert from 'node:assert/strict';
import { readChatStream, recoverChatOperation } from '../../src/lib/chat-client.ts';
test('client incrementally decodes split UTF-8 NDJSON and requires durable done',async()=>{
 const bytes=new TextEncoder().encode('{"type":"token","text":"界"}\n{"type":"done","messageId":"m"}\n');
 const events=[];const stream=new ReadableStream({start(c){for(const b of bytes)c.enqueue(new Uint8Array([b]));c.close();}});
 await readChatStream(new Response(stream),e=>events.push(e));
 assert.equal(events[0].text,'界');assert.equal(events[1].type,'done');
 await assert.rejects(readChatStream(new Response('{"type":"token","text":"partial"}\n'),()=>{}),/RECOVERY_REQUIRED/);
});
test('client accepts bounded content even when NDJSON token envelopes exceed 150k',async()=>{
 const frame=JSON.stringify({type:'token',text:'\\'})+'\n';
 const body=frame.repeat(32000)+JSON.stringify({type:'done',messageId:'saved'})+'\n';
 let length=0;
 await readChatStream(new Response(body),event=>{if(event.type==='token')length+=event.text.length;});
 assert.equal(length,32000);
});
test('recovery polls only operation state and never posts the original message',async()=>{
 let calls=0;const paths=[];
 const result=await recoverChatOperation('turn-one-00000001',new AbortController().signal,async(path,options)=>{paths.push([path,options.method]);return Response.json({status:++calls===1?'pending':'succeeded',message:{id:'m'}});},async()=>{});
 assert.equal(result.status,'succeeded');assert.ok(paths.every(([path,method])=>path.startsWith('/api/operations?key=')&&method==='GET'));
});
