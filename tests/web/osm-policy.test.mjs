import test from 'node:test';
import assert from 'node:assert/strict';

const base=process.env.APP_BASE_URL;
assert.ok(base,'APP_BASE_URL must identify a disposable preview');
const enabled=process.env.OSM_EXPECT_ENABLED==='true';
const vector=process.env.MAP_EXPECT_PROVIDER==='linen-vector';
for(const path of ['/','/map?private-test=must-not-be-referred','/chat']) {
  test(`tile policy follows runtime enum on ${path} (enabled=${enabled})`,async()=>{
    // HTTP document checks only: never request a live tile in automation.
    const response=await fetch(new URL(path,base));
    assert.equal(response.status,200);
    const csp=Object.fromEntries(response.headers.get('content-security-policy').split(';').filter(x=>x.trim()).map(x=>{const [k,...v]=x.trim().split(/\s+/);return [k,v];}));
    assert.deepEqual(csp['connect-src'],vector?["'self'",'https://tiles.openfreemap.org']:enabled?["'self'",'https://tile.openstreetmap.org']:["'self'"]);
    assert.deepEqual(csp['img-src'],["'self'"]);
    assert.deepEqual(csp['worker-src'],["'self'"]);
    assert.equal(response.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    assert.ok(csp['script-src'].some(x=>x.startsWith("'nonce-")));
  });
}
