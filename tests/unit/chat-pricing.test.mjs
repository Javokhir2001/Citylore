import test from 'node:test';
import assert from 'node:assert/strict';
test('usage quote counts Unicode scalars and combines question plus bounded answer',async()=>{
 const {unicodeLength,quoteChat}=await import('../../src/lib/chat-pricing.ts');
 assert.equal(unicodeLength('😀界я'),3);
 assert.deepEqual(quoteChat('x'.repeat(501),499),{questionCharacters:501,questionCredits:2,maxCredits:2,answerLimit:499});
 assert.equal(quoteChat('界'.repeat(250),250).maxCredits,1);
 assert.equal(quoteChat('😀'.repeat(250),251).maxCredits,2);
 assert.throws(()=>quoteChat('bad\ud800',500),/INVALID_INPUT/);
 for(const limit of [0,-1,1.5,4001,Infinity])assert.throws(()=>quoteChat('Why?',limit),/INVALID_INPUT/);
});
