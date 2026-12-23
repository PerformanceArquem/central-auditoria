import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/production-proxy.mjs';

const origin = 'https://central-auditoria.performance-6d5.workers.dev';

function envFor(fetcher) {
  return { HOMOLOGATION: { fetch: fetcher } };
}

test('production proxy fails closed with JSON when its service binding is missing', async () => {
  const response = await worker.fetch(new Request(origin + '/api/public-config'), {});
  assert.equal(response.status, 503);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  assert.match((await response.json()).error, /não está conectado/i);
});

test('production proxy normalizes an HTML 404 into a JSON authentication error', async () => {
  const env = envFor(async () => new Response('<html>Not Found</html>', {
    status: 404,
    headers: { 'Content-Type': 'text/html' }
  }));
  const response = await worker.fetch(new Request(origin + '/api/public-config'), env);
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  assert.match((await response.json()).error, /configuração de autenticação/i);
});

test('production proxy validates the public Supabase configuration contract', async () => {
  const env = envFor(async () => Response.json({ supabaseUrl: 'https://project.supabase.co' }));
  const response = await worker.fetch(new Request(origin + '/api/public-config'), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /incompleta/i);
});

test('production proxy preserves valid authentication JSON without leaking upstream URLs', async () => {
  const env = envFor(async request => {
    assert.equal(new URL(request.url).pathname, '/api/public-config');
    return Response.json({
      supabaseUrl: 'https://project.supabase.co',
      supabaseAnonKey: 'sb_publishable_public'
    });
  });
  const response = await worker.fetch(new Request(origin + '/api/public-config'), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: 'sb_publishable_public'
  });
});

test('production proxy returns JSON when the homologation service throws', async () => {
  const env = envFor(async () => { throw new Error('binding disconnected'); });
  const response = await worker.fetch(new Request(origin + '/api/auth'), env);
  assert.equal(response.status, 502);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  assert.match((await response.json()).error, /serviço de autenticação/i);
});

test('production proxy rewrites internal homologation redirects to the single production URL', async () => {
  const env = envFor(async () => new Response(null, {
    status: 302,
    headers: { Location: 'https://central-auditoria-homologacao.performance-6d5.workers.dev/login/callback?next=%2F' }
  }));
  const response = await worker.fetch(new Request(origin + '/login'), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), origin + '/login/callback?next=%2F');
});

test('Wrangler source of truth deploys the proxy and its HOMOLOGATION binding, never an assets-only Worker', async () => {
  const config = JSON.parse(await (await import('node:fs/promises')).readFile(
    new URL('../wrangler.jsonc', import.meta.url), 'utf8'
  ));
  assert.equal(config.name, 'central-auditoria');
  assert.equal(config.main, './cloudflare/production-proxy.mjs');
  assert.equal(config.workers_dev, true);
  assert.deepEqual(config.services, [{
    binding: 'HOMOLOGATION',
    service: 'central-auditoria-homologacao',
    environment: 'production'
  }]);
  assert.ok(config.main);
});
