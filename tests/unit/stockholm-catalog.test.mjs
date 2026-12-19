import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = new URL('../../migrations/20261219180000_seed_stockholm_catalog.sql', import.meta.url);

test('Stockholm catalog migration is additive, published and source-backed', () => {
  const sql = readFileSync(migration, 'utf8');
  assert.match(sql, /INSERT INTO public\.cities \(id, name, center, default_zoom, status\)/);
  assert.doesNotMatch(sql, /country_code/);
  assert.match(sql, /INSERT INTO public\.pois/);
  assert.match(sql, /'stockholm'/);
  assert.doesNotMatch(sql, /\b(TRUNCATE|DELETE|UPDATE|ALTER|DROP)\b/i);
  assert.doesNotMatch(sql, /story_draft\s*[,)]|story_draft\s+VALUES/i);
  for (const name of ['Stockholm City Hall', 'Vasa Museum', 'The Royal Palace', 'Fotografiska', 'Monteliusvägen', 'Skansen']) {
    assert.ok(sql.includes(`'${name}'`), `missing ${name}`);
  }
  for (const source of [
    'https://stadshuset.stockholm/en/',
    'https://www.vasamuseet.se/en/explore/history-of-the-ship-vasa/vasas-timeline',
    'https://www.kungligaslotten.se/english/royal-palaces-and-sites/the-royal-palace.html',
    'https://stockholm.fotografiska.com/sv',
    'https://www.fotografiska.com/about',
    'https://www.visitstockholm.com/o/monteliusvagen/',
    'https://www.skansen.se/en/about-skansen/our-history/',
    'https://www.openstreetmap.org/copyright',
  ]) assert.ok(sql.includes(source), `missing source ${source}`);
  assert.equal((sql.match(/'published'/g) ?? []).length, 6);
  assert.match(sql, /Data © OpenStreetMap contributors|© OpenStreetMap contributors/);
  assert.match(sql, /first exhibited to the public in 1962/);
  assert.doesNotMatch(sql, /exhibited since 1961/);
});
