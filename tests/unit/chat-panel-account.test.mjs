import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';

const root = new URL('../../artifacts/component-tests/chat-panel-account/', import.meta.url);
await mkdir(root, {recursive:true});
await writeFile(new URL('package.json',root), '{"type":"commonjs"}');
for (const path of ['lib/hooks/use-account.tsx', 'lib/sign-in-intent.ts', 'lib/chat-client.ts',
  'lib/chat-session.ts', 'lib/chat-pricing.ts', 'lib/source-url.ts', 'components/guest-chat.tsx',
  'components/chat-view.tsx', 'components/chat-panel.tsx']) {
  const output = new URL(path.replace(/\.tsx?$/, '.js'),root);
  await mkdir(new URL('.',output),{recursive:true});
  const source = (await readFile(new URL('../../src/'+path,import.meta.url),'utf8')).replace(/\.ts'/g,".js'");
  await writeFile(output, ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,
    target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText);
}
const require = createRequire(import.meta.url);
const {AccountContext} = require(new URL('lib/hooks/use-account.js',root).pathname);
const {ChatPanel} = require(new URL('components/chat-panel.js',root).pathname);
function render(status, account=null) {
  return renderToStaticMarkup(createElement(AccountContext.Provider,{value:{status,account}},
    createElement(ChatPanel,{poiId:'8a9db2e0-2001-4a01-8a01-000000000001'})));
}

test('unconfigured ChatPanel is disconnected without a sample, sign-in or starter-credit promise',()=>{
  const html=render('unconfigured');
  assert.match(html,/<h2[^>]*>Storytelling is not connected<\/h2>/);
  assert.match(html,/No messages are sent and no credits are charged/);
  assert.doesNotMatch(html,/Sample conversation|Sign in|20 starter credits|href="\/login|<form|<textarea/);
});
test('loading ChatPanel waits without showing the guest sample',()=>{
  assert.match(render('loading'),/Checking your account/);
  assert.doesNotMatch(render('loading'),/Sample conversation|20 starter credits/);
});
for(const status of ['signed-out','error']) {
  test(`configured ${status} ChatPanel retains sourced sample and canonical sign-in intent`,()=>{
    const html=render(status);
    assert.match(html,/Sample conversation/);
    assert.match(html,/20 starter credits/);
    assert.match(html,/returnTo=%2Fchat%3Fpoi%3D8a9db2e0/);
    assert.doesNotMatch(html,/Storytelling is not connected|<form|<textarea/);
  });
}
test('signed-in ChatPanel without profile retains account-setup gate',()=>{
  const html=render('signed-in',{user:{id:'fixture-a'},profile:null});
  assert.match(html,/account setup/);
  assert.doesNotMatch(html,/Sample conversation|20 starter credits|Opening your city guide/);
});
test('signed-in ChatPanel with profile opens the private session rather than guest sample',()=>{
  const html=render('signed-in',{user:{id:'fixture-a'},profile:{credit_balance:7}});
  assert.match(html,/Opening your city guide/);
  assert.match(html,/Your conversations/);
  assert.doesNotMatch(html,/Sample conversation|20 starter credits|Storytelling is not connected/);
});
