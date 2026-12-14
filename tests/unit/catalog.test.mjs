import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNearbyQuery } from '../../src/server/core/catalog.ts';

test('nearby query parses valid coordinates and applies bounded defaults', () => {
  assert.deepEqual(parseNearbyQuery({ latitude: '41.3', longitude: '69.24' }), {
    latitude: 41.3, longitude: 69.24, radiusMeters: 1000, limit: 20,
  });
});

for (const [field, value] of [
  ['latitude', undefined], ['latitude', ''], ['latitude', ' '],
  ['latitude', 'NaN'], ['latitude', 'Infinity'], ['latitude', '91'],
  ['latitude', '-91'], ['latitude', '0x10'], ['latitude', ['41.3']],
  ['longitude', undefined], ['longitude', '181'], ['longitude', '-181'],
  ['radiusMeters', '0'], ['radiusMeters', '5001'], ['radiusMeters', '1.5'],
  ['limit', '0'], ['limit', '51'], ['limit', '1.5'],
]) {
  test(`nearby query rejects invalid ${field}: ${JSON.stringify(value)}`, () => {
    assert.throws(
      () => parseNearbyQuery({ latitude: '41.3', longitude: '69.24', [field]: value }),
      (error) => error.name === 'QueryValidationError' && error.field === field,
    );
  });
}

test('nearby query rejects trailing line terminators', () => {
  for (const suffix of ['\n', '\r', '\u2028', '\u2029']) {
    assert.throws(
      () => parseNearbyQuery({ latitude: `41.3${suffix}`, longitude: '69.24' }),
      (error) => error.name === 'QueryValidationError' && error.field === 'latitude',
    );
  }
});

test('nearby query accepts geographic boundaries and explicit limits', () => {
  assert.deepEqual(parseNearbyQuery({
    latitude: '-90', longitude: '180', radiusMeters: '5000', limit: '50',
  }), { latitude: -90, longitude: 180, radiusMeters: 5000, limit: 50 });
});

test('nearby query rejects unknown fields instead of silently ignoring typos', () => {
  assert.throws(
    () => parseNearbyQuery({ latitude: '41.3', longitude: '69.24', radius: '5' }),
    (error) => error.name === 'QueryValidationError' && error.field === 'radius',
  );
});
