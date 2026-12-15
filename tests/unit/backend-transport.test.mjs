import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { backendFetch } from '../../src/server/backend/transport.ts';

test('authenticated backend transport never follows redirects to another endpoint', async () => {
  let destinationCalls = 0;
  const server = createServer((request, response) => {
    if (request.url === '/redirect') {
      response.writeHead(302, { location: '/unapproved-destination' });
    } else { destinationCalls++; }
    response.end('{}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await assert.rejects(backendFetch(`http://127.0.0.1:${server.address().port}/redirect`));
    assert.equal(destinationCalls, 0);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('authenticated backend transport has a bounded response deadline', async () => {
  const server = createServer((_request, response) => { setTimeout(() => response.end('{}'), 100); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await assert.rejects(backendFetch(`http://127.0.0.1:${server.address().port}/slow`, {}, 5));
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
