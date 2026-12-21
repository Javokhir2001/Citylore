import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
let MapPlacePopup;
try {
 const source=await readFile(new URL('../../src/components/map-place-popup.tsx',import.meta.url),'utf8');
 const output=new URL('../../artifacts/component-tests/place-popup.cjs',import.meta.url);
 await mkdir(new URL('.',output),{recursive:true});
 await writeFile(output,ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText);
 ({MapPlacePopup}=createRequire(import.meta.url)(output.pathname));
} catch(error){if(error.code!=='ENOENT')throw error;}
const poi={id:'11111111-1111-4111-8111-111111111111',name:'<img src=x onerror=alert(1)>',hook:'<script>unsafe</script>'};
test('anchored popup safely renders immediate catalog overview with full-story and contextual chat actions',()=>{
 assert.equal(typeof MapPlacePopup,'function','marker popup must exist');
 const html=renderToStaticMarkup(createElement(MapPlacePopup,{poi,onClose(){},onReadMore(){},style:{left:12,top:100},detailStatus:'loading'}));
 assert.match(html,/role="dialog"/);assert.match(html,/aria-modal="false"/);
 assert.match(html,/&lt;img/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|<img/);
 assert.match(html,/Read more/);assert.match(html,/Chat about building/);
 assert.match(html,new RegExp('href="/chat\\?poi='+poi.id+'"'));
 assert.match(html,/Close place preview/);assert.match(html,/Full story loading/);
});
