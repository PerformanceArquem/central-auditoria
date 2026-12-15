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


test('loads tickets only after corporate authentication and with the homologation admin secret', async () => {
  const calls = [];
  const testEnv = { ...env, SUPABASE_SERVICE_ROLE_KEY: 'test-only-admin-secret' };
  await withMockedFetch(async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/auth/v1/user')) return authenticatedUserResponse();
    assert.match(String(url), /\/rest\/v1\/tm_tickets\?/);
    assert.equal(options.headers.Authorization, 'Bearer test-only-admin-secret');
    return new Response(JSON.stringify([{ data: { id: 'HML-TEST-1', status: 'Em andamento' } }]), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/ticket-manager?action=loadTickets', {
        headers: { Authorization: 'Bearer preview-test-session' }
      }),
      env: testEnv
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { tickets: [{ id: 'HML-TEST-1', status: 'Em andamento' }] });
    assert.equal(calls.length, 2);
  });
});

test('rejects oversized upsert batches before calling the database', async () => {
  const calls = [];
  const testEnv = { ...env, SUPABASE_SERVICE_ROLE_KEY: 'test-only-admin-secret' };
  await withMockedFetch(async (url) => {
    calls.push(String(url));
    return authenticatedUserResponse();
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/ticket-manager?action=upsertTickets', {
        method: 'POST',
        headers: { Authorization: 'Bearer preview-test-session', 'content-type': 'application/json' },
        body: JSON.stringify({ tickets: Array.from({ length: 6 }, (_, i) => ({ id: 'HML-' + i })) })
      }),
      env: testEnv
    });
    assert.equal(response.status, 400);
    assert.equal(calls.length, 1);
  });
});
