import test from 'node:test';
import assert from 'node:assert/strict';
const feature=await import('../../src/lib/sign-in-intent.ts').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e;});
const poi='8a9db2e0-2001-4a01-8a01-000000000001';
test('sign-in preserves canonical local chat intent and rejects arbitrary redirects',()=>{
 assert.equal(typeof feature.safeReturnPath,'function');
 for(const path of ['/chat','/chat?poi='+poi,'/chat?conversation='+poi,'/chat?new=1','/map'])assert.equal(feature.safeReturnPath(path),path);
 for(const path of ['https://evil.test','//evil.test','/\\evil.test','javascript:alert(1)','/chat%0a','/chat?poi='+poi+'&next=https://evil.test','/chat?poi='+poi+'&poi='+poi,'/chat?poi=invalid','/chat#https://evil.test',' /chat','/login','/chat?new=2','/chat?poi='+poi+'\n'])assert.equal(feature.safeReturnPath(path),'/map',path);
 assert.equal(feature.signInHref('/chat?poi='+poi),'/login?returnTo='+encodeURIComponent('/chat?poi='+poi));
});
