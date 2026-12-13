import test from 'node:test';
import assert from 'node:assert/strict';
import { testConnectionString } from '../../scripts/testing/config.mjs';

test('test database configuration accepts an explicit PostgreSQL test URL', () => {
  const url = 'postgresql://test_user:example@localhost:5432/project_test';
  assert.equal(testConnectionString({ TEST_DATABASE_URL: url }), url);
});

for (const value of [undefined, '', 'not-a-url', 'https://localhost/project_test',
  'postgresql://localhost/production', 'postgresql://localhost/']) {
  test(`test database configuration rejects unsafe or missing input: ${JSON.stringify(value)}`, () => {
    assert.throws(() => testConnectionString({ TEST_DATABASE_URL: value }),
      (error) => error.message === 'Set TEST_DATABASE_URL to a PostgreSQL database whose name ends in _test');
  });
}

test('invalid database configuration never includes the connection string in its error', () => {
  const url = 'postgresql://user:private-placeholder@localhost/production';
  assert.throws(() => testConnectionString({ TEST_DATABASE_URL: url }),
    (error) => !error.message.includes(url) && !error.message.includes('private-placeholder'));
});
