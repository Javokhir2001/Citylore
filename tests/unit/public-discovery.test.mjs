import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('public explorer does not wait for account readiness before loading its catalog',async()=>{
 const explorer=await readFile(new URL('../../src/components/map-explorer.tsx',import.meta.url),'utf8');
 const hook=await readFile(new URL('../../src/lib/hooks/use-map.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(explorer,/if \(status ===|if \(!identity\)/);
 assert.doesNotMatch(hook,/if \(identity\)/);
 assert.match(hook,/store.clear\(\)/);
});
test('sign-in keeps a compact heading and reserves fixed-navigation focus clearance',async()=>{
 const page=await readFile(new URL('../../src/app/login/page.tsx',import.meta.url),'utf8');
 const form=await readFile(new URL('../../src/components/login-form.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(page,/<PageHeading/);
 assert.match(form,/scroll-mb-24/);
});
