import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const helperSource = read('../lib/cloudflare-supabase-config.js');
const helper = await import('data:text/javascript;base64,' + Buffer.from(helperSource).toString('base64'));
let source = read('../workers/routes/audit-forecast-variances.js');
source = source.replace(
  "import { jsonResponse } from '../../lib/cloudflare-supabase-config.js';",
  ''
);
source = source.replace('export async function onRequest(', 'async function onRequest(');
const onRequest = new Function('jsonResponse', source + '\nreturn onRequest;')(helper.jsonResponse);

const userId = '68e9c0f0-a5a8-4a1d-91ea-2f5c4ce0e5d9';
const env = {
  SUPABASE_URL: 'https://sample-project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-secret',
  AUDIT_FORECAST_RATE_LIMIT: { limit: async () => ({ success: true }) }
};
const makeRequest = (method='GET', headers={}) =>
  new Request('https://preview.invalid/api/audit-forecast-variances', { method, headers });
const context = (request, overrides={}) => ({ request, env: { ...env, ...overrides } });
const installFetch = fn => {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  return () => { globalThis.fetch = original; };
};
const userResponse = () => Response.json({ id: userId, email: 'admin@example.invalid' });
const adminResponse = () => Response.json([{ role: 'admin', is_active: true }]);
const sampleRows = () => [{
  ticket_id: 12345,
  subject: 'Amostra de previsão',
  client_name: 'Empresa sintética',
  sector: 'Produção',
  status: 'Fechado',
  estimated_hours: 12,
  actual_minutes: 180,
  variance_percent: 75,
  evidence: 'Evidência sintética',
  evidence_origin: 'movidesk',
  confidence: 'alta',
  updated_at: '2026-12-08T10:00:00Z'
}];

test('rejects non-GET methods before limiter or upstream calls', async () => {
  let calls = 0, limiterCalls = 0;
  const restore = installFetch(async () => { calls++; throw Error('unexpected request'); });
  try {
    const response = await onRequest(context(makeRequest('POST'), {
      AUDIT_FORECAST_RATE_LIMIT: { limit: async () => { limiterCalls++; return { success: true }; } }
    }));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET');
    assert.equal(calls, 0);
    assert.equal(limiterCalls, 0);
  } finally { restore(); }
});

test('fails closed when Supabase credentials or the rate limiter are missing', async () => {
  let calls = 0;
  const restore = installFetch(async () => { calls++; throw Error('unexpected request'); });
  try {
    const missingSecret = await onRequest(context(makeRequest('GET', { 'CF-Connecting-IP': '192.0.2.10' }), {
      SUPABASE_SERVICE_ROLE_KEY: ''
    }));
    const missingLimiter = await onRequest(context(makeRequest('GET', { 'CF-Connecting-IP': '192.0.2.10' }), {
      AUDIT_FORECAST_RATE_LIMIT: undefined
    }));
    assert.equal(missingSecret.status, 503);
    assert.equal(missingLimiter.status, 503);
    assert.equal(calls, 0);
  } finally { restore(); }
});

test('requires trusted Cloudflare client IP and blocks rate-limited requests before Supabase', async () => {
  let calls = 0, limiterCalls = 0;
  const restore = installFetch(async () => { calls++; throw Error('unexpected request'); });
  try {
    const noIp = await onRequest(context(makeRequest('GET', { Authorization: 'Bearer synthetic.jwt.token' })));
    const blocked = await onRequest(context(makeRequest('GET', {
      Authorization: 'Bearer synthetic.jwt.token', 'CF-Connecting-IP': '192.0.2.10'
    }), {
      AUDIT_FORECAST_RATE_LIMIT: { limit: async ({ key }) => {
        limiterCalls++;
        assert.equal(key, '192.0.2.10');
        return { success: false };
      } }
    }));
    assert.equal(noIp.status, 503);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('retry-after'), '60');
    assert.equal(limiterCalls, 1);
    assert.equal(calls, 0);
  } finally { restore(); }
});

test('requires a valid bearer token before calling Supabase', async () => {
  let calls = 0;
  const restore = installFetch(async () => { calls++; throw Error('unexpected request'); });
  try {
    const response = await onRequest(context(makeRequest('GET', { 'CF-Connecting-IP': '192.0.2.10' })));
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  } finally { restore(); }
});

test('valid admin receives at most 500 projected snapshot rows with three read-only requests', async () => {
  let calls = 0, rateKey = '';
  let aclUrl = '', snapshotUrl = '';
  const restore = installFetch(async (url, init) => {
    calls++;
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    if (calls === 1) {
      assert.equal(String(url), env.SUPABASE_URL + '/auth/v1/user');
      assert.equal(init.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
      assert.equal(init.headers.Authorization, 'Bearer synthetic.user.jwt');
      return userResponse();
    }
    if (calls === 2) {
      aclUrl = String(url);
      assert.match(aclUrl, /\/rest\/v1\/audit_users\?/);
      assert.equal(init.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
      return adminResponse();
    }
    snapshotUrl = String(url);
    assert.match(snapshotUrl, /\/rest\/v1\/audit_forecast_variance_snapshots\?/);
    return Response.json(sampleRows());
  });
  try {
    const request = makeRequest('GET', {
      Authorization: 'Bearer synthetic.user.jwt',
      'CF-Connecting-IP': '192.0.2.10'
    });
    const response = await onRequest(context(request, {
      AUDIT_FORECAST_RATE_LIMIT: { limit: async ({ key }) => {
        rateKey = key; return { success: true };
      } }
    }));
    assert.equal(response.status, 200);
    assert.equal(rateKey, '192.0.2.10');
    assert.equal(calls, 3, 'one auth read, one ACL read, one bounded snapshot read');
    const acl = new URL(aclUrl);
    assert.equal(acl.searchParams.get('select'), 'role,is_active');
    assert.equal(acl.searchParams.get('user_id'), 'eq.' + userId);
    assert.equal(acl.searchParams.get('limit'), '1');
    const snapshot = new URL(snapshotUrl);
    assert.equal(snapshot.searchParams.get('limit'), '500');
    assert.equal(snapshot.searchParams.get('order'), 'variance_percent.desc,ticket_id.asc');
    assert.match(snapshot.searchParams.get('select'), /updated_at/);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.source, 'supabase-automatic');
    assert.equal(body.generatedAt, '2026-12-08T10:00:00Z');
    assert.deepEqual(body.items[0], {
      id: '12345',
      subject: 'Amostra de previsão',
      client: 'Empresa sintética',
      sector: 'Produção',
      status: 'Fechado',
      pl: 12,
      h: 3,
      percentage: 75,
      src: 'Histórico Movidesk: Evidência sintética',
      confidence: 'alta',
      evidence: 'Evidência sintética'
    });
    assert.equal(response.headers.get('x-result-limit'), '500');
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.doesNotMatch(JSON.stringify(body), /synthetic-service-role-secret|synthetic.user.jwt/);
  } finally { restore(); }
});

test('rejects non-admin and inactive users before reading forecast snapshots', async () => {
  const original = globalThis.fetch;
  try {
    for (const roles of [
      [],
      [{ role: 'quality', is_active: true }],
      [{ role: 'admin', is_active: false }]
    ]) {
      let calls = 0;
      globalThis.fetch = async () => {
        calls++;
        return calls === 1 ? userResponse() : Response.json(roles);
      };
      const response = await onRequest(context(makeRequest('GET', {
        Authorization: 'Bearer synthetic.user.jwt',
        'CF-Connecting-IP': '192.0.2.10'
      })));
      assert.equal(response.status, 403);
      assert.equal(calls, 2);
    }
  } finally { globalThis.fetch = original; }
});

test('rejects snapshot result sets above the 500-row contract', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      if (calls === 1) return userResponse();
      if (calls === 2) return adminResponse();
      return Response.json(Array.from({ length: 501 }, (_, i) => ({ ticket_id: i + 1 })));
    };
    const response = await onRequest(context(makeRequest('GET', {
      Authorization: 'Bearer synthetic.user.jwt',
      'CF-Connecting-IP': '192.0.2.10'
    })));
    assert.equal(response.status, 502);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = original; }
});

test('does not disclose Supabase provider errors or service-role key', async () => {
  const original = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      if (calls === 1) return userResponse();
      if (calls === 2) return adminResponse();
      return new Response('private database body ' + env.SUPABASE_SERVICE_ROLE_KEY, { status: 503 });
    };
    const response = await onRequest(context(makeRequest('GET', {
      Authorization: 'Bearer synthetic.user.jwt',
      'CF-Connecting-IP': '192.0.2.10'
    })));
    assert.equal(response.status, 502);
    const body = await response.text();
    assert.doesNotMatch(body, /private database body|synthetic-service-role-secret/);
  } finally { globalThis.fetch = original; }
});

test('Worker route uses bounded fields, three sequential fetches and no pagination loop', () => {
  const route = read('../workers/routes/audit-forecast-variances.js');
  assert.equal(route.split('await fetch(').length - 1, 3);
  assert.match(route, /MAX_ROWS = 500/);
  assert.match(route, /MAX_RESPONSE_BYTES = 1000000/);
  assert.match(route, /limit', String\(MAX_ROWS\)/);
  assert.doesNotMatch(route, /for\s*\(\s*let attempt/);
  assert.match(route, /AUDIT_FORECAST_RATE_LIMIT/);
  const wrangler = read('../wrangler.worker.toml');
  assert.match(wrangler,/AUDIT_FORECAST_RATE_LIMIT/);
  assert.match(wrangler,/MOVIDESK_RATE_LIMIT/);
  assert.match(wrangler,/cpu_ms = 10/);
  assert.match(wrangler,/subrequests = 20/);
});
