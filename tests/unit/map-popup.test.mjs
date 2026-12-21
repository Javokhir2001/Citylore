import test from 'node:test';
import assert from 'node:assert/strict';
import { mountMap } from '../../src/lib/map-renderer.ts';

const poi = {id:'11111111-1111-4111-8111-111111111111', name:'<Unsafe title>', hook:'<img src=x onerror=alert(1)>', longitude:69.24, latitude:41.3};
test('marker selection immediately reports its projected anchor and selected state; close restores marker focus', async () => {
  const buttons=[], anchors=[], selected=[], events={}; let moved;
  let height=340;
  const library={setWorkerUrl(){}, NavigationControl:class{}, Map:class{
    addControl(){} on(name,fn){events[name]=fn;} remove(){}
    project(){return {x:150,y:300};} getContainer(){return {clientHeight:height};}
    jumpTo(options){moved=options;} setPadding(padding){this.padding=padding;moved={padding};}
  }, Marker:class{setLngLat(){return this;}addTo(){return this;}remove(){}}};
  const map=await mountMap({container:{},city:{longitude:0,latitude:0,default_zoom:13},pois:[poi],
    onSelect:id=>selected.push(id),onAnchor:value=>anchors.push(value),onError(){},loadLibrary:async()=>library,
    createButton:()=>{const attrs={}; const b={attrs,ownerDocument:{createElement:()=>({})},append(){},setAttribute(k,v){attrs[k]=v;},addEventListener(k,v){this[k]=v;},focus(){this.focused=true;}};buttons.push(b);return b;}});
  buttons[0].click();
  assert.deepEqual(selected,[poi.id]);
  assert.deepEqual(anchors.at(-1),{id:poi.id,x:150,y:300});
  assert.equal(buttons[0].attrs['aria-pressed'],'true');
  assert.deepEqual(moved.center,[poi.longitude,poi.latitude]);
  events.move(); assert.equal(anchors.at(-1).id,poi.id);
  height=480;events.resize();assert.equal(moved.padding.top,384,'resize must keep the selected marker visible below the popup');
  map.closePopup(true);
  assert.deepEqual(moved.padding,{top:0,bottom:0,left:0,right:0},'dismissal resets popup camera padding before Locate me');
  assert.equal(anchors.at(-1),null);
  assert.equal(buttons[0].attrs['aria-pressed'],'false');
  assert.equal(buttons[0].focused,true);
  map.remove();
});
