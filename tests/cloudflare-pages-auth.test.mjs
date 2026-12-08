import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const asModule = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const helperSource = read('../lib/cloudflare-supabase-config.js');
const helper = await asModule(helperSource);

async function loadFunction(path) {
  let source = read(path);
  source = source.replace(
    "import { publicSupabaseConfig, jsonResponse } from '../../lib/cloudflare-supabase-config.js';",
    ''
  );
  source = source.replace('export async function onRequest(', 'async function onRequest(');
  const factory = new Function(
    'publicSupabaseConfig',
    'jsonResponse',
    source + '\nreturn onRequest;'
  );
  return factory(helper.publicSupabaseConfig, helper.jsonResponse);
}

const auth = await loadFunction('../workers/routes/auth.js');
const publicConfig = await loadFunction('../workers/routes/public-config.js');

const publicKey = 'sb_publishable_testKey_123456789';
const baseEnv = {
  SUPABASE_URL: 'https://sample-project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: publicKey
};
const request = (path, method='GET', headers={}) =>
  new Request('https://preview.invalid' + path, {method, headers});
const context = (req, env=baseEnv) => ({request:req,env,params:{}});

test('Cloudflare public config emits only the public Supabase URL and key', async () => {
  const response = await publicConfig(context(request('/api/public-config')));
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store, private');
  assert.deepEqual(await response.json(),{
    supabaseUrl:baseEnv.SUPABASE_URL,
    supabaseAnonKey:publicKey
  });
});

test('Cloudflare public config rejects service-role JWTs and invalid Supabase URLs', async () => {
  const payload = btoa(JSON.stringify({role:'service_role'})).replace(/=/g,'');
  const forbiddenKey = 'eyJhbGciOiJub25lIn0.' + payload + '.signature';
  const wrongKey = await publicConfig(context(request('/api/public-config'),{
    SUPABASE_URL:baseEnv.SUPABASE_URL,SUPABASE_ANON_KEY:forbiddenKey
  }));
  assert.equal(wrongKey.status,503);
  const wrongUrl = await publicConfig(context(request('/api/public-config'),{
    SUPABASE_URL:'https://attacker.example',SUPABASE_ANON_KEY:publicKey
  }));
  assert.equal(wrongUrl.status,503);
});

test('legacy anon JWT is accepted while service-role JWT is rejected by shared config', () => {
  const encode = value => btoa(JSON.stringify(value)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
  const anon = 'eyJhbGciOiJub25lIn0.' + encode({role:'anon'}) + '.signature';
  const service = 'eyJhbGciOiJub25lIn0.' + encode({role:'service_role'}) + '.signature';
  assert.equal(helper.publicSupabaseConfig({
    SUPABASE_URL:baseEnv.SUPABASE_URL,SUPABASE_ANON_KEY:anon
  }).key,anon);
  assert.throws(()=>helper.publicSupabaseConfig({
    SUPABASE_URL:baseEnv.SUPABASE_URL,SUPABASE_ANON_KEY:service
  }));
});

test('Cloudflare auth GET remains compatible with the existing frontend config response', async () => {
  const response = await auth(context(request('/api/auth')));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{url:baseEnv.SUPABASE_URL,key:publicKey});
});

test('Cloudflare auth rejects missing or malformed bearer tokens without a network call', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {calls++;throw new Error('unexpected fetch');};
  try {
    const missing = await auth(context(request('/api/auth','POST')));
    assert.equal(missing.status,401);
    const malformed = await auth(context(request('/api/auth','POST',{Authorization:'Bearer abc$bad'})));
    assert.equal(malformed.status,401);
    assert.equal(calls,0);
  } finally {
    globalThis.fetch = original;
  }
});

test('Cloudflare auth validates verified Google identity with one read-only Supabase request', async () => {
  const original = globalThis.fetch;
  const token = 'synthetic.jwt.token';
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(url,baseEnv.SUPABASE_URL+'/auth/v1/user');
    assert.equal(init.method,'GET');
    assert.equal(init.headers.apikey,publicKey);
    assert.equal(init.headers.Authorization,'Bearer '+token);
    assert.equal(init.redirect,'error');
    return Response.json({
      id:'synthetic-user',
      email:'performance@arquem.com.br',
      email_confirmed_at:'2026-12-01T10:00:00Z',
      is_anonymous:false,
      identities:[{provider:'google',identity_data:{
        email:'performance@arquem.com.br',email_verified:true
      }}]
    });
  };
  try {
    const response = await auth(context(request('/api/auth','POST',{Authorization:'Bearer '+token})));
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{authenticated:true,email:'performance@arquem.com.br'});
    assert.equal(calls,1);
  } finally {
    globalThis.fetch = original;
  }
});

test('Cloudflare auth denies wrong, unverified, anonymous and non-Google identities', async () => {
  const original = globalThis.fetch;
  const deniedUsers = [
    {id:'u',email:'other@arquem.com.br',email_confirmed_at:'yes',identities:[{provider:'google',identity_data:{email:'other@arquem.com.br',email_verified:true}}]},
    {id:'u',email:'performance@arquem.com.br',email_confirmed_at:'yes',identities:[{provider:'google',identity_data:{email:'performance@arquem.com.br',email_verified:false}}]},
    {id:'u',email:'performance@arquem.com.br',email_confirmed_at:'yes',is_anonymous:true,identities:[{provider:'google',identity_data:{email:'performance@arquem.com.br',email_verified:true}}]},
    {id:'u',email:'performance@arquem.com.br',email_confirmed_at:'yes',identities:[{provider:'email',identity_data:{email:'performance@arquem.com.br',email_verified:true}}]}
  ];
  try {
    for(const user of deniedUsers){
      globalThis.fetch = async () => Response.json(user);
      const response = await auth(context(request('/api/auth','POST',{Authorization:'Bearer synthetic.jwt.token'})));
      assert.equal(response.status,403);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('Cloudflare auth maps Supabase failures safely and does not retry or expose provider details', async () => {
  const original = globalThis.fetch;
  let calls=0;
  try {
    globalThis.fetch = async () => {calls++;return new Response('sensitive provider response',{status:503});};
    const upstream = await auth(context(request('/api/auth','POST',{Authorization:'Bearer synthetic.jwt.token'})));
    assert.equal(upstream.status,503);
    assert.doesNotMatch(await upstream.text(),/sensitive provider response/);
    assert.equal(calls,1);
    globalThis.fetch = async () => {calls++;return new Response('{}',{status:401});};
    const expired = await auth(context(request('/api/auth','POST',{Authorization:'Bearer synthetic.jwt.token'})));
    assert.equal(expired.status,401);
    assert.equal(calls,2);
  } finally {
    globalThis.fetch = original;
  }
});

test('Cloudflare API handlers reject unsupported methods explicitly', async () => {
  const authResponse = await auth(context(request('/api/auth','PUT')));
  assert.equal(authResponse.status,405);
  assert.equal(authResponse.headers.get('allow'),'GET, POST');
  const configResponse = await publicConfig(context(request('/api/public-config','POST')));
  assert.equal(configResponse.status,405);
  assert.equal(configResponse.headers.get('allow'),'GET');
});

test('Worker Static Assets invokes the API router only for API paths and uses an explicit route allowlist', () => {
  const config = read('../wrangler.worker.toml');
  const worker = read('../workers/index.js');
  const docs = read('../ops/CLOUDFLARE_WORKER_MIGRATION.md');
  const migrationAudit = read('../ops/CLOUDFLARE_FREE_MIGRATION_AUDIT.md');
  const productionFlowPlan = read('../ops/CLOUDFLARE_PRODUCTION_FLOW_REDESIGN.md');
  assert.match(config,/directory = "\.\/cloudflare-preview"/);
  assert.match(config,/cpu_ms = 10/);
  assert.match(config,/subrequests = 20/);
  assert.match(config,/run_worker_first = \["\/api\/\*"\]/);
  assert.match(worker,/\['\/api\/auth', authRoute\]/);
  assert.match(worker,/\['\/api\/public-config', publicConfigRoute\]/);
  assert.match(worker,/\['\/api\/movidesk', movideskRoute\]/);
  assert.match(worker,/\['\/api\/audit-forecast-variances', forecastVariancesRoute\]/);
  assert.match(worker,/\['\/api\/audit-ticket-lookup', ticketLookupRoute\]/);
  assert.match(worker,/\['\/api\/audit-ticket-lookup', ticketLookupRoute\]/);
  assert.match(worker,/if \(!handler\)/);
  assert.match(worker,/return env\.ASSETS\.fetch\(request\)/);
  assert.match(docs,/Pages: somente prévia visual/);
  assert.match(docs,/não são encaminhadas para a Vercel/);
  assert.doesNotMatch(worker,/production-flow/);
  assert.match(migrationAudit,/production-flow.*Bloqueada até redesenho/s);
  assert.match(productionFlowPlan,/aproximadamente \*\*134 chamadas externas\*\*/);
  assert.doesNotMatch(config,/SUPABASE_SERVICE_ROLE_KEY|MOVIDESK_TOKEN\s*=/);
});
