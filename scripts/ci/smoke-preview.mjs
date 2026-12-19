#!/usr/bin/env node
// Read-only hosted smoke: proves runtime configuration reaches server pages and
// that same-origin API routes reject an unauthenticated request. It does not
// create users, send email, exercise managed auth, read private data, or use AI.

const failures = [];

function fail(message) {
  failures.push(message);
}

const previewOrigin = 'https://preview-m4cm--citylore-ai-stockholm.amplify.app';

function baseUrl(value) {
  if (!value || process.argv.length !== 3) {
    throw new Error(`Usage: smoke-preview.mjs ${previewOrigin}`);
  }
  const url = new URL(value);
  const localHttp = url.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((url.origin !== previewOrigin && !localHttp) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`Preview URL must be ${previewOrigin} (or loopback for the local contract test).`);
  }
  return url.origin;
}

async function get(origin, path) {
  const response = await fetch(`${origin}${path}`, {
    headers: { accept: path.startsWith('/api/') ? 'application/json' : 'text/html' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > 2_000_000) throw new Error(`${path}: response exceeded 2 MB`);
    chunks.push(Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return { response, text };
}

function requirePage(path, text, response, expected) {
  if (response.status !== 200) {
    fail(`${path}: expected 200, received ${response.status}`);
    return;
  }
  if (text.includes('Map connection pending') || text.includes('Storytelling is not connected') ||
      text.includes('No account connected') || text.includes('Sign-in is not connected') ||
      text.includes('The place catalog is not connected yet')) {
    fail(`${path}: hosted runtime is not configured`);
    return;
  }
  if (!text.includes(expected)) fail(`${path}: configured state was not rendered`);
}

let origin;
try {
  origin = baseUrl(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

try {
  const pages = [
    ['/', 'CityLore AI'],
    ['/map', 'Checking access to places…'],
    ['/chat', 'Checking your account…'],
    ['/profile', 'Loading your account…'],
    ['/login', 'Checking your session…'],
  ];
  for (const [path, expected] of pages) {
    const { response, text } = await get(origin, path);
    requirePage(path, text, response, expected);
  }

  for (const path of ['/api/session', '/api/map']) {
    const { response, text } = await get(origin, path);
    let code;
    try {
      code = JSON.parse(text)?.error?.code;
    } catch {
      fail(`${path}: response was not JSON`);
      continue;
    }
    if (response.status !== 401 || code !== 'UNAUTHENTICATED') {
      fail(`${path}: expected unauthenticated gate (401 UNAUTHENTICATED), received ${response.status} ${code ?? 'unknown'}`);
    }
  }
} catch {
  fail('Hosted preview request failed or timed out');
}

if (failures.length) {
  for (const message of failures) console.error(message);
  process.exit(1);
}

console.log('Runtime configuration is visible on map, chat, profile and sign-in pages.');
console.log('Same-origin session and map API routes reject requests without authentication.');
console.log('Hosted smoke is read-only; managed sign-in and catalog reads still require a real preview session.');
