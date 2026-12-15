import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/ticket-manager.js';

const env = {
  SUPABASE_URL: 'https://yrergpnmxxcuggiassem.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only'
};

function authenticatedUserResponse() {
  return new Response(JSON.stringify({
    id: 'test-user-id',
    email: 'performance@arquem.com.br',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    is_anonymous: false,
    identities: [{
      provider: 'google',
      identity_data: {
        email: 'performance@arquem.com.br',
        email_verified: true
      }
    }]
  }), { status: 200, headers: { 'content-type': 'application/json' } });
}

async function withMockedFetch(mock, run) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  try { await run(); } finally { globalThis.fetch = original; }
}

test('rejects requests without a bearer session', async () => {
  let calls = 0;
  await withMockedFetch(async () => { calls++; throw new Error('unexpected network'); }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/ticket-manager?action=loadTickets'),
      env
    });
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  });
});

test('returns 503 without querying the database when the admin secret is absent', async () => {
  const calls = [];
  await withMockedFetch(async (url) => {
    calls.push(String(url));
    assert.match(String(url), /\/auth\/v1\/user$/);
    return authenticatedUserResponse();
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/ticket-manager?action=loadTickets', {
        headers: { Authorization: 'Bearer preview-test-session' }
      }),
      env
    });
    assert.equal(response.status, 503);
    assert.equal(calls.length, 1);
  });
});

test('keeps monitoria endpoints explicitly disabled in this homologation stage', async () => {
  const calls = [];
  await withMockedFetch(async (url) => {
    calls.push(String(url));
    assert.match(String(url), /\/auth\/v1\/user$/);
    return authenticatedUserResponse();
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/ticket-manager?monitoria=reviews', {
        headers: { Authorization: 'Bearer preview-test-session' }
      }),
      env
    });
    assert.equal(response.status, 503);
    assert.equal(calls.length, 1);
    const payload = await response.json();
    assert.match(payload.error, /Monitoria está desativada/);
  });
});

test('rejects unsupported actions without touching the database', async () => {
  const calls = [];
  await withMockedFetch(async (url) => {
    calls.push(String(url));
    assert.match(String(url), /\/auth\/v1\/user$/);
    return authenticatedUserResponse();
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/ticket-manager?action=not-a-real-action', {
        headers: { Authorization: 'Bearer preview-test-session' }
      }),
      env
    });
    assert.equal(response.status, 400);
    assert.equal(calls.length, 1);
  });
});
