import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url);
const configure = new URL('scripts/ci/configure-preview-runtime.sh', root).pathname;
const smoke = new URL('scripts/ci/smoke-preview.mjs', root).pathname;
const tempRoot = new URL('artifacts/runtime-contract/', root).pathname;

function invocation(change = {}, args = []) {
  mkdirSync(tempRoot, { recursive: true });
  const dir = mkdtempSync(join(tempRoot, 'case-'));
  const calls = join(dir, 'calls');
  const aws = join(dir, 'aws');
  writeFileSync(aws, `#!/bin/bash
printf '%s\\n' "$*" >> "$RUNTIME_CALLS"
if [[ $1 == amplifygen3 && $2 == env && $3 == get ]]; then
  if [[ -n \${RUNTIME_BAD_SITE:-} ]]; then printf '%s\\n' "$RUNTIME_BAD_SITE"; else printf '%s\\n' 'https://preview-m4cm--citylore-ai-stockholm.amplify.app/'; fi
elif [[ $1 == amplifygen3 && $2 == backend && $3 == info ]]; then
  if [[ \${RUNTIME_BAD_BACKEND:-} == true ]]; then printf '%s\\n' false; else printf '%s\\n' true; fi
elif [[ $1 == amplifygen3 && $2 == var && $3 == set ]]; then
  printf '%s\\n' 'PRIVATE_DETAIL_SENTINEL'
else
  printf '%s\\n' 'unexpected aws call' >&2
  exit 99
fi
`, { mode: 0o700 });
  const result = spawnSync('/bin/bash', [configure, ...args], {
    encoding: 'utf8',
    env: { PATH: `${dir}:${process.env.PATH}`, TMPDIR: dir,
      RUNTIME_CALLS: calls, AWS_REGION: 'eu-north-1',
      AMPLIFY_APP_NAME: 'citylore-ai-stockholm', ...change },
  });
  return { result, calls: existsSync(calls) ? readFileSync(calls, 'utf8') : '', dir };
}

test('runtime configuration refuses bad targets and unknown modes before AWS access', () => {
  for (const change of [
    { AWS_REGION: undefined }, { AWS_REGION: 'us-east-2' },
    { AMPLIFY_APP_NAME: undefined }, { AMPLIFY_APP_NAME: 'citylore-ai' },
  ]) {
    const { result, calls } = invocation(change);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid preview runtime target/);
    assert.equal(calls, '');
  }
  const unknown = invocation({}, ['--unknown']);
  assert.equal(unknown.result.status, 1);
  assert.equal(unknown.calls, '');
});

test('runtime check verifies the deployment-injected backend without writing variables or exposing values', () => {
  const { result, calls } = invocation();
  assert.equal(result.status, 0, result.stderr);
  const commands = calls.trim().split('\n');
  assert.equal(commands.length, 2);
  assert.match(commands[0], /^amplifygen3 env get /);
  assert.match(commands[0], /--query Url/);
  assert.match(commands[1], /^amplifygen3 backend info /);
  assert.match(commands[1], /length\(PublishableKey\)/);
  assert.match(commands[1], /ends_with\(BackendUrl, '\.backend\.amplify\.app'\)/);
  assert.doesNotMatch(commands[1], /BackendUrlSource/);
  for (const command of commands) {
    assert.match(command, /--app citylore-ai-stockholm/);
    assert.match(command, /--region eu-north-1/);
    assert.match(command, /--env preview/);
  }
  assert.match(commands[1], /--env preview/);
  assert.doesNotMatch(calls, /var set|deployment get|var list|production/);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_DETAIL_SENTINEL|PublishableKey|hpk_|eyJ/);
});

test('runtime check fails closed on an unexpected site or missing injected backend values', () => {
  for (const change of [
    { RUNTIME_BAD_SITE: 'https://attacker.example/' },
    { RUNTIME_BAD_SITE: 'https://feature-evil--citylore-ai-stockholm.amplify.app/' },
    { RUNTIME_BAD_BACKEND: 'true' },
  ]) {
    const { result, calls } = invocation(change);
    assert.equal(result.status, 1);
    assert.doesNotMatch(calls, /var set/);
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_DETAIL_SENTINEL/);
  }
});

test('runtime apply writes only origin for the preview environment', () => {
  const { result, calls } = invocation({}, ['--apply']);
  assert.equal(result.status, 0, result.stderr);
  const commands = calls.trim().split('\n');
  assert.deepEqual(commands.filter(command => / var set /.test(command)), [
    'amplifygen3 var set CITYLORE_APP_ORIGIN https://preview-m4cm--citylore-ai-stockholm.amplify.app --env preview --app citylore-ai-stockholm --region eu-north-1',
  ]);
  assert.doesNotMatch(calls, /AMPLIFY_BACKEND|PUBLISHABLE|var set AWS_REGION|deploy|production|--secret/);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_DETAIL_SENTINEL/);
});

function runSmoke(origin) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [smoke, origin], { encoding: 'utf8' });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', status => resolve({ status, stdout, stderr }));
  });
}

function fixture(configured) {
  return createServer((request, response) => {
    const pages = {
      '/': 'CityLore AI',
      '/map': configured ? 'Loading published places…' : 'Map connection pending',
      '/chat': configured ? 'Checking your account…' : 'Storytelling is not connected',
      '/profile': configured ? 'Loading your account…' : 'No account connected',
      '/login': configured ? 'Checking your session…' : 'Sign-in is not connected',
    };
    if (request.url in pages) {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(pages[request.url]);
      return;
    }
    if (request.url === '/api/map' && configured) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ cities: [], pois: [] }));
      return;
    }
    if (request.url === '/api/session' || request.url === '/api/map') {
      response.writeHead(configured ? 401 : 503, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { code: configured ? 'UNAUTHENTICATED' : 'NOT_CONFIGURED' } }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
}

test('hosted smoke proves configured page states and same-origin auth gates without a session', async () => {
  const server = fixture(true);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const result = await runSmoke(`http://127.0.0.1:${port}`);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Runtime configuration is visible/);
    assert.doesNotMatch(result.stdout, /PRIVATE|eyJ|hpk_/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('hosted smoke fails when the deployment is still disconnected', async () => {
  const server = fixture(false);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const result = await runSmoke(`http://127.0.0.1:${port}`);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /hosted runtime is not configured/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('hosted smoke refuses untrusted remote origins', async () => {
  const result = await runSmoke('https://attacker.example/');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Preview URL must be https:\/\/preview-m4cm--citylore-ai-stockholm\.amplify\.app/);
});
