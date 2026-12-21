import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const root=new URL('../../artifacts/component-tests/guest/',import.meta.url);
await mkdir(root,{recursive:true});
const path=new URL('../../src/components/guest-chat.tsx',import.meta.url);
let GuestChat;
try {
 const source=await readFile(path,'utf8');
 await writeFile(new URL('guest-chat.cjs',root),ts.transpileModule(source.replace("'../lib/sign-in-intent'","'../../../src/lib/sign-in-intent.ts'"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText);
 GuestChat=createRequire(import.meta.url)(new URL('guest-chat.cjs',root).pathname).GuestChat;
}catch(e){if(e.code!=='ENOENT')throw e;}
test('guest chat is a sourced labeled sample without composer, fake balance or live promise',()=>{
 assert.equal(typeof GuestChat,'function');
 const html=renderToStaticMarkup(createElement(GuestChat,{intent:'/chat?poi=8a9db2e0-2001-4a01-8a01-000000000001'}));
 assert.match(html,/Sample conversation/);assert.match(html,/not an AI response/);assert.match(html,/uzbekistan.travel/);
 assert.match(html,/20 starter credits/);assert.match(html,/No credit card/);assert.match(html,/not enabled/);
 assert.match(html,/returnTo=%2Fchat%3Fpoi%3D8a9db2e0/);
 assert.doesNotMatch(html,/<textarea|<form|20 credits remaining|Send message/);
});
