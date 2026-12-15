import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/report-preview.js';

const env = {
  SUPABASE_URL: 'https://yrergpnmxxcuggiassem.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only'
};
const recipientId = '11111111-1111-4111-8111-111111111111';

function authenticatedUserResponse() {
  return new Response(JSON.stringify({
    id: 'test-user-id',
    email: 'performance@arquem.com.br',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    is_anonymous: false,
    identities: [{
      provider: 'google',
      identity_data: { email: 'performance@arquem.com.br', email_verified: true }
    }]
  }), { status: 200, headers: { 'content-type': 'application/json' } });
}
async function withMockedFetch(mock, run) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  try { await run(); } finally { globalThis.fetch = original; }
}

test('report preview requires a corporate authenticated session', async () => {
  let calls = 0;
  await withMockedFetch(async () => { calls++; throw new Error('unexpected network'); }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/report-preview', { method: 'POST' }),
      env
    });
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  });
});

test('report preview rejects invalid recipients and report kinds before calling the report function', async () => {
  const calls = [];
  await withMockedFetch(async (url) => {
    calls.push(String(url));
    return authenticatedUserResponse();
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/report-preview', {
        method: 'POST',
        headers: { Authorization: 'Bearer preview-test-session', 'content-type': 'application/json' },
        body: JSON.stringify({ recipientId: 'not-a-uuid', kind: 'annual' })
      }),
      env
    });
    assert.equal(response.status, 400);
    assert.equal(calls.length, 1);
  });
});

test('report preview forwards only the fixed no-send action and preserves the admin JWT', async () => {
  const calls = [];
  await withMockedFetch(async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/auth/v1/user')) return authenticatedUserResponse();
    assert.equal(String(url), env.SUPABASE_URL + '/functions/v1/audit-email-dispatch');
    assert.equal(options.headers.Authorization, 'Bearer preview-test-session');
    assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
    const forwarded = JSON.parse(options.body);
    assert.deepEqual(forwarded, {
      action: 'preview_audit',
      recipientId,
      kind: 'weekly',
      referenceDate: '2026-12-14',
      previewOnly: true,
      generateAttachments: false
    });
    return new Response(JSON.stringify({ ok: true, preview: true, sent: false, reportData: { schema: 'arquem-mail-v1' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  }, async () => {
    const response = await onRequest({
      request: new Request('https://preview.example/api/report-preview', {
        method: 'POST',
        headers: { Authorization: 'Bearer preview-test-session', 'content-type': 'application/json' },
        body: JSON.stringify({ recipientId, kind: 'weekly', referenceDate: '2026-12-14', action: 'dispatch', generateAttachments: true })
      }),
      env
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true, preview: true, sent: false, reportData: { schema: 'arquem-mail-v1' }
    });
    assert.equal(calls.length, 2);
  });
});

test('report preview rejects non-POST methods', async () => {
  const response = await onRequest({
    request: new Request('https://preview.example/api/report-preview', { method: 'GET' }),
    env
  });
  assert.equal(response.status, 405);
});
