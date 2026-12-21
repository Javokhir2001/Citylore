import test from 'node:test';
import assert from 'node:assert/strict';
const feature=await import('../../src/lib/map-popup.ts').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e;});
test('popup clamps away from map edges and permanent attribution',()=>{
 assert.equal(typeof feature.popupPosition,'function');
 for(const width of [288,358,667,669,1000])for(const x of [-100,0,width/2,width+100]){
  const p=feature.popupPosition({x,y:410},width,480,200,132);
  assert.ok(p.left>=8 && p.left+Math.min(300,width-16)<=width-8);
  assert.ok(p.top>=140 && p.top+200<=480-8);
 }
});
test('popup leaves the entire selected 48px ground-anchored illustration visible',()=>{
 const p=feature.popupPosition({x:180,y:432},358,480,200,100);
 assert.ok(p.top+200<=432-54,'popup must clear the scaled artwork, not just a circular badge');
});
test('Read more focuses and reveals only the matching full story with reduced motion',()=>{
 assert.equal(typeof feature.revealMapStory,'function');
 const calls=[];const target={dataset:{poi:'correct'},focus:o=>calls.push(['focus',o]),scrollIntoView:o=>calls.push(['scroll',o])};
 const doc={getElementById:id=>id==='map-selected-story'?target:null};
 assert.equal(feature.revealMapStory(doc,'wrong',true),false);assert.deepEqual(calls,[]);
 assert.equal(feature.revealMapStory(doc,'correct',true),true);
 assert.deepEqual(calls,[['focus',{preventScroll:true}],['scroll',{behavior:'auto',block:'start'}]]);
});
