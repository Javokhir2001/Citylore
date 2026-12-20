import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const out=new URL('../../artifacts/component-tests/chat-view.cjs',import.meta.url);
await mkdir(new URL('.',out),{recursive:true});
const source=await readFile(new URL('../../src/components/chat-view.tsx',import.meta.url),'utf8');
await writeFile(out,ts.transpileModule(source.replace("'../lib/source-url.ts'", "'../../src/lib/source-url.ts'"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText);
const {ChatView}=createRequire(import.meta.url)(out.pathname);
test('chat renders only the same public HTTPS sources accepted by the map',()=>{
 const blocked=['https://public.org:8443/fact','https://127.0.0.1/fact','https://[::1]/fact','https://2130706433/fact','https://intranet/fact','https://host.internal/fact','https://host.local/fact','https://site.onion/fact','https://user:pass@public.org/fact','http://public.org/fact'];
 for (const url of blocked) {
  const html=renderToStaticMarkup(createElement(ChatView,{title:'Place',messages:[{id:'m',role:'assistant',content:'Saved',sources:[{url,title:'Blocked source'},{url:'https://museum.org/fact',title:'Public source'}]}],partial:'',state:'idle'}));
  assert.doesNotMatch(html,/Blocked source/,url);
  assert.match(html,/href="https:\/\/museum.org\/fact"/);
 }
});
test('chat renders persisted text safely and labels provisional output',()=>{
 const html=renderToStaticMarkup(createElement(ChatView,{title:'Place',messages:[{id:'m',role:'assistant',content:'<script>evil()</script>',sources:[{url:'javascript:alert(1)',title:'Bad'},{url:'https://example.org/fact',title:'Source'}]}],partial:'Still arriving',state:'sending'}));
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script|javascript:/);assert.match(html,/Not saved yet/);assert.match(html,/https:\/\/example.org\/fact/);
});
test('empty conversation is a quiet city-guide welcome, not a POI instruction wall',()=>{
 const html=renderToStaticMarkup(createElement(ChatView,{title:'Tashkent city guide',messages:[],partial:'',state:'idle'}));
 assert.doesNotMatch(html,/Ask about this place|Answers use its published/);
 assert.match(html,/Where shall we go/);assert.match(html,/houses.svg/);
});
test('messages have distinct speaker alignment and conversation log semantics',()=>{
 const html=renderToStaticMarkup(createElement(ChatView,{title:'Tashkent city guide',messages:[{id:'u',role:'user',content:'A walk?'},{id:'a',role:'assistant',content:'What interests you?'}],partial:'',state:'idle'}));
 assert.match(html,/role="log"/);assert.match(html,/ml-auto/);assert.match(html,/rounded-2xl/);
});
test('composer placeholder uses full-opacity muted text instead of default half-ink contrast',async()=>{
 const panel=await readFile(new URL('../../src/components/chat-panel.tsx',import.meta.url),'utf8');
 assert.match(panel,/placeholder:text-muted/);assert.match(panel,/placeholder:opacity-100/);
});
