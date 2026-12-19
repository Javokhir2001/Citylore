import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root=new URL('../..',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');

test('package and lock root require patched supported Node releases',()=>{
  const expected='>=24.24.0 <25 || >=26.15.1 <27';
  assert.equal(JSON.parse(read('package.json')).engines.node,expected);
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].engines.node,expected);
});

test('CI validation pins the patched Node 26 runtime',()=>{
  const workflow=read('.github/workflows/preview.yml');
  const validate=workflow.split('\n  validate:\n')[1].split('\n  deploy:\n')[0];
  assert.match(validate,/node-version: '26\.15\.1'/);
  assert.doesNotMatch(validate,/node-version: '26\.12\.1'/);
});
