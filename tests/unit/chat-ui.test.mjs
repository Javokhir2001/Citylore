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
await writeFile(out,ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText);
const {ChatView}=createRequire(import.meta.url)(out.pathname);
test('chat renders persisted text safely and labels provisional output',()=>{
 const html=renderToStaticMarkup(createElement(ChatView,{title:'Place',messages:[{id:'m',role:'assistant',content:'<script>evil()</script>',sources:[{url:'javascript:alert(1)',title:'Bad'},{url:'https://example.org/fact',title:'Source'}]}],partial:'Still arriving',state:'sending'}));
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script|javascript:/);assert.match(html,/Not saved yet/);assert.match(html,/https:\/\/example.org\/fact/);
});
