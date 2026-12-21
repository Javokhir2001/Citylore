import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const variants = [
  ['amir-temur-square.svg', 'ce1b27fdc1f66b9b00c0bab4e949d846f9f89d082e5a8f18e52298f78c95df99'],
  ['amir-temur-square-small.svg', 'a4ef7e29db40a9a0cdc9497e6f4b7e05a9723c379f82fa0b2996a93a2e50c134'],
];
for (const [name, approvedDigest] of variants) {
  test(`${name} preserves the approved whole-reference geometry and safe standalone SVG`, async () => {
    const bytes = await readFile(new URL(`../../public/landmarks/${name}`, import.meta.url));
    const svg = bytes.toString('utf8');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), approvedDigest,
      'canonical artwork must be the exact owner-approved master, not an earlier interpretation');
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="96" height="96" viewBox="0 0 96 96">/);
    assert.match(svg, /<\/svg>\s*$/);
    assert.deepEqual([...svg.matchAll(/<\/?([A-Za-z][\w:-]*)\b/g)].map(m => m[1]), ['svg', 'title', 'title', 'path', 'svg']);
    assert.doesNotMatch(svg, /\b(?:href|src|style|on\w+)\s*=|url\s*\(|<!|<\?|(?:https?:\/\/)(?!www\.w3\.org\/2000\/svg)/i);
    const path = /<path fill="#181B19" fill-rule="evenodd" d="([\s\S]*?)"\s*\/>/.exec(svg)?.[1];
    assert.ok(path, 'single ink even-odd path, no embedded photo or external resource');
    assert.match(path, /^[\sMLZ\d.,-]+$/);
    const contours = [...path.matchAll(/M([^Z]+)Z/g)].map(m =>
      [...m[1].matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(p => [Number(p[1]), Number(p[2])]));
    assert.equal(contours.length, 3, 'outer outline and both actual reference openings');
    const points = contours.flat();
    assert.ok(points.every(p => p.every(Number.isFinite)));
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
    assert.equal(Math.min(...ys), 8);
    assert.equal(Math.max(...ys), 88, 'ground anchor retained without invented pedestal');
    assert.ok(Math.abs(width / height - 493 / 513) < 0.0002, 'reference aspect preserved');
    const opening = contours[1];
    const area = Math.abs(opening.reduce((a, p, i) => {
      const q = opening[(i + 1) % opening.length]; return a + p[0] * q[1] - q[0] * p[1];
    }, 0)) / 2;
    assert.ok(area / 4 > 4, 'raised-foreleg opening has visible area at 48 CSS pixels');
    assert.ok((Math.max(...opening.map(p => p[0])) - Math.min(...opening.map(p => p[0]))) / 2 > 2,
      'foreleg opening is not collapsed into a hairline at map size');
  });
}
