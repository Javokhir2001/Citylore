import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

// Hook fixture for lifecycle/OS preference changes; real media playback is a browser gate.
async function fixture(reduced = false, rejectAutoplay = false) {
  const slots = [], effects = [], listeners = new Set();
  let index = 0, tree, plays = 0, pauses = 0;
  const media = { matches: reduced, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  const video = { paused: true, play() { plays++; if (rejectAutoplay) return Promise.reject(new Error('autoplay blocked')); this.paused = false; return Promise.resolve(); }, pause() { pauses++; this.paused = true; }, removeAttribute(name) { if (name === 'src') this.src = ''; }, load() {} };
  const react = {
    useState(initial) { const i=index++; if (!(i in slots)) slots[i]=initial; return [slots[i], v => { slots[i]=typeof v==='function'?v(slots[i]):v; }]; },
    useRef(initial) { const i=index++; return slots[i] ??= { current: initial }; },
    useEffect(fn,deps) { const i=index++; const old=slots[i]; if (!old || deps.some((v,j)=>v!==old.deps[j])) effects.push(()=>{old?.cleanup?.(); slots[i]={deps,cleanup:fn()};}); },
  };
  const jsx=(type,props)=>({type,props});
  const module={exports:{}};
  const output=ts.transpileModule(await readFile(new URL('../../src/components/walking-guide.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(output,{module,exports:module.exports,require:id=>id==='react'?react:{jsx,jsxs:jsx},window:{matchMedia:()=>media},document:{visibilityState:'visible'},console});
  const nodes=(node)=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat().flatMap(nodes)];
  const render=()=>{ index=0; tree=module.exports.WalkingGuide(); for(const n of nodes(tree)) if(n.type==='video'&&n.props.ref)n.props.ref.current=video; while(effects.length)effects.shift()(); return tree; };
  const find=type=>nodes(tree).find(n=>n.type===type);
  render();render();
  return {render,find,video,media,listeners,get plays(){return plays;},get pauses(){return pauses;},change(value){media.matches=value;for(const fn of listeners)fn({matches:value});render();},unmount(){for(const s of slots)s?.cleanup?.();}};
}

test('explicit play starts media within the tap before rendering or canplay',async()=>{
 const f=await fixture(true);
 let tapped=false;
 f.video.play=()=>{
   assert.equal(tapped,true,'WebKit playback must retain the user gesture');
   assert.equal(f.video.src,'/illustrations/walking-guide.mp4','cold-start source must be assigned before play');
   assert.equal(f.video.muted,true);
   f.video.paused=false;
   return Promise.resolve();
 };
 tapped=true;
 f.find('button').props.onClick();
 tapped=false;
 assert.equal(f.video.paused,false,'play must not wait for canplay or a React effect');
 await Promise.resolve();f.render();
 assert.equal(f.find('button').props.children,'Pause animation');
 f.unmount();
});

test('ordinary preference starts same-origin muted looping video behind the poster until canplay',async()=>{
 const f=await fixture();
 const v=f.find('video');
 assert.ok(v,'homepage motion should mount after preference detection');
 assert.equal(f.video.src,'/illustrations/walking-guide.mp4');
 assert.equal(v.props.muted,true);assert.equal(v.props.loop,true);assert.equal(v.props.playsInline,true);
 assert.equal(f.plays,1,'autoplay must request playback before waiting for canplay');
 assert.ok(f.find('img'));
 v.props.onCanPlay();f.render();
 assert.equal(f.plays,1);
 assert.equal(f.find('button').props.children,'Pause animation');
 f.find('button').props.onClick();f.render();
 assert.equal(f.video.paused,true);
 assert.equal(f.find('button').props.children,'Play animation');
 f.unmount();
});

test('reduced motion makes no media request or hidden play before explicit consent and reacts to preference changes',async()=>{
 const f=await fixture(true);
 assert.equal(f.find('video').props.src,undefined);
 assert.equal(f.video.src,undefined);
 assert.equal(f.plays,0);
 assert.equal(f.find('button').props.children,'Play animation');
 f.find('button').props.onClick();f.render();
 assert.equal(f.video.src,'/illustrations/walking-guide.mp4');
 f.find('video').props.onCanPlay();f.render();
 assert.equal(f.plays,1);
 f.change(true);
 assert.equal(f.video.paused,true);
 assert.equal(f.find('video').props.src,undefined);
 assert.equal(f.video.src,'');
 assert.equal(f.find('button').props.children,'Play animation');
 assert.equal(f.listeners.size,1);
 f.unmount();
 assert.equal(f.listeners.size,0);
});

test('failed decoding keeps the poster and a truthful stopped control',async()=>{
 const f=await fixture();
 assert.equal(typeof f.find('video').props.onError,'function');
 f.find('video').props.onError();f.render();
 assert.equal(f.video.paused,true);
 assert.equal(f.find('button').props.children,'Play animation');
 assert.ok(f.find('video').props.className.includes('opacity-0'));
 f.unmount();
});

test('pause before canplay prevents a late autoplay and unmount stops media',async()=>{
 const f=await fixture();
 const initialPlays=f.plays;
 f.find('button').props.onClick();f.render();
 f.find('video').props.onCanPlay();f.render();
 assert.equal(f.plays,initialPlays,'late canplay must not restart paused media');
 assert.equal(f.video.paused,true);
 f.find('button').props.onClick();f.render();
 assert.equal(f.plays,initialPlays+1);
 f.unmount();
 assert.equal(f.video.paused,true);
});

test('browser autoplay rejection leaves the control ready for explicit play',async()=>{
 const f=await fixture(false,true);
 await Promise.resolve();f.render();
 assert.equal(f.find('button').props.children,'Play animation');
 assert.equal(f.video.paused,true);
 let tapped=false;
 f.video.play=()=>{assert.equal(tapped,true);f.video.paused=false;return Promise.resolve();};
 tapped=true;f.find('button').props.onClick();tapped=false;
 f.render();
 assert.equal(f.video.paused,false);
 assert.equal(f.find('button').props.children,'Pause animation');
 f.unmount();
});
