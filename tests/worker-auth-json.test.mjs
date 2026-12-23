import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker.baseline.mjs';

const base = 'https://central-auditoria-homologacao.performance-6d5.workers.dev';
const configured = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test'
};

test('Worker returns valid JSON for the public login configuration', async () => {
  const response = await worker.fetch(new Request(base + '/api/public-config'), configured);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  const body = await response.json();
  assert.equal(body.supabaseUrl, configured.SUPABASE_URL);
  assert.equal(body.supabaseAnonKey, configured.SUPABASE_PUBLISHABLE_KEY);
});

test('Worker returns a JSON error, not an empty body, when login configuration is missing', async () => {
  const response = await worker.fetch(new Request(base + '/api/public-config'), {});
  assert.equal(response.status, 503);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  assert.match((await response.json()).error, /SUPABASE_URL/);
});

test('Worker keeps the legacy /api/auth endpoint JSON-compatible', async () => {
  const response = await worker.fetch(new Request(base + '/api/auth'), configured);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.url, configured.SUPABASE_URL);
  assert.equal(body.key, configured.SUPABASE_PUBLISHABLE_KEY);
});

test('Worker rejects unauthenticated POST /api/auth with a JSON 401 body', async () => {
  const response = await worker.fetch(new Request(base + '/api/auth', { method: 'POST' }), configured);
  assert.equal(response.status, 401);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  assert.equal((await response.json()).authenticated, false);
});

test('Worker answers unknown API paths with JSON instead of SPA HTML', async () => {
  const response = await worker.fetch(new Request(base + '/api/does-not-exist'), configured);
  assert.equal(response.status, 501);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  assert.ok((await response.json()).error);
});
