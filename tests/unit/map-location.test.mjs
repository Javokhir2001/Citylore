import test from 'node:test';
import assert from 'node:assert/strict';
const feature = await import('../../src/lib/map-location.ts').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});

for(const prior of ['loading','ready'])test(`map replacement resets ${prior} location without requesting again`,()=>{
 const calls=[],states=[],fixes=[];
 const geo={getCurrentPosition(...args){calls.push(args);}};
 const location=feature.createMapLocation(geo,(...fix)=>fixes.push(fix),state=>states.push(state));
 location.locate();
 if(prior==='ready')calls[0][0]({coords:{longitude:69.24,latitude:41.3}});
 assert.equal(states.at(-1),prior);
 location.cancel();assert.equal(states.at(-1),'idle');
 calls[0][0]({coords:{longitude:1,latitude:2}});assert.equal(states.at(-1),'idle');
 const replacement=feature.createMapLocation(geo,()=>{},state=>states.push(state));
 assert.equal(calls.length,1,'replacement must wait for another explicit click');
 replacement.locate();assert.equal(calls.length,2);
});

test('location is one explicit bounded request, never automatic and cancellation ignores a late fix', () => {
  assert.equal(typeof feature.createMapLocation, 'function', 'explicit location controller must exist');
  const calls = [], fixes = [], states = [];
  const location = feature.createMapLocation({ getCurrentPosition(...args) { calls.push(args); } },
    (longitude, latitude) => fixes.push([longitude, latitude]), state => states.push(state));
  assert.equal(calls.length, 0);
  location.locate();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][2], { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  location.cancel();
  calls[0][0]({ coords: { longitude: 69.24, latitude: 41.3 } });
  assert.deepEqual(fixes, []);
  location.locate();
  calls[1][0]({ coords: { longitude: 69.24, latitude: 41.3 } });
  assert.deepEqual(fixes, [[69.24,41.3]]);
  assert.equal(states.at(-1), 'ready');
  location.locate();
  calls[2][1]({ code: 1 });
  assert.equal(states.at(-1), 'error');
});
