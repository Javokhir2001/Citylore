import test from 'node:test';
import assert from 'node:assert/strict';
import { mountMap } from '../../src/lib/map-renderer.ts';

const square='8a9db2e0-2001-4a01-8a01-000000000001';
const tower='8a9db2e0-2001-4a01-8a01-000000000002';
function element(tag='button') {
 return {tag,children:[],attrs:{},ownerDocument:{createElement:element},setAttribute(k,v){this.attrs[k]=v;},append(child){this.children.push(child);},addEventListener(k,v){this[k]=v;},focus(){this.focused=true;}};
}
test('approved landmark assets are selected by catalog ID, never by untrusted name; unknown cities retain generic artwork',async()=>{
 const buttons=[],markers=[],selected=[];
 const pois=[{id:square,name:'Amir Temur Square'},{id:tower,name:'Tashkent TV Tower'},{id:'stockholm-fixture',name:'Amir Temur Square'},{id:'unknown',name:'<img src=x onerror=alert(1)>'}].map(p=>({...p,longitude:69,latitude:41}));
 const library={setWorkerUrl(){},Map:class{addControl(){}on(){}remove(){}},NavigationControl:class{},Marker:class{constructor(o){markers.push(o);}setLngLat(){return this;}addTo(){return this;}remove(){}}};
 await mountMap({container:{},city:{longitude:69,latitude:41,default_zoom:13},pois,onSelect:id=>selected.push(id),onError(){},loadLibrary:async()=>library,createButton:()=>{const b=element();buttons.push(b);return b;}});
 assert.deepEqual(buttons.map(b=>b.children[0]?.src),['/landmarks/amir-temur-square-small.svg','/landmarks/tashkent-tv-tower-small.svg','/landmarks/landmark-generic.svg','/landmarks/landmark-generic.svg']);
 buttons.forEach((b,i)=>{assert.equal(b.children[0].alt,'');assert.equal(b.children[0].width,48);assert.equal(b.attrs['aria-label'],`Select ${pois[i].name}`);assert.equal(b.textContent,undefined);assert.equal(markers[i].anchor,'bottom');assert.deepEqual(markers[i].offset,[0,4]);});
 buttons[1].click();assert.deepEqual(selected,[tower]);assert.equal(buttons[1].attrs['aria-pressed'],'true');
});
