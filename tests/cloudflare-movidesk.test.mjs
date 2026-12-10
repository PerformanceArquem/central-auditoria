import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const helperSource = read('../lib/cloudflare-supabase-config.js');
const helper = await import('data:text/javascript;base64,' + Buffer.from(helperSource).toString('base64'));
let source = read('../workers/routes/movidesk.js');
source = source.replace(
  "import { publicSupabaseConfig, jsonResponse } from '../../lib/cloudflare-supabase-config.js';",
  ''
);
source = source.replace('export async function onRequest(', 'async function onRequest(');
const onRequest = new Function('publicSupabaseConfig','jsonResponse',source+'\nreturn onRequest;')(
  helper.publicSupabaseConfig,helper.jsonResponse
);

const env = {
  SUPABASE_URL:'https://sample-project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_key',
  SUPABASE_ALLOWED_EMAILS:'performance@arquem.com.br',
  MOVIDESK_TOKEN:'synthetic-movidesk-token',
  MOVIDESK_RATE_LIMIT:{limit:async()=>({success:true})}
};
const authUser = {
  id:'synthetic-user-id',
  email:'performance@arquem.com.br',
  is_anonymous:false
};
const makeRequest = (path='/api/movidesk',method='GET',headers={}) =>
  new Request('https://preview.invalid'+path,{method,headers});
const context = (request, overrides={}) => ({request,env:{...env,...overrides}});
const installFetch = fn => {
  const original=globalThis.fetch;
  globalThis.fetch=fn;
  return ()=>{globalThis.fetch=original;};
};
const authResponse = () => Response.json(authUser);
const pageResponse = (data=[{id:101},{id:102}]) => Response.json(data);

test('rejects missing or malformed bearer token before external requests',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const missing=await onRequest(context(makeRequest()));
    const malformed=await onRequest(context(makeRequest('/api/movidesk','GET',{Authorization:'Bearer bad$token'})));
    assert.equal(missing.status,401);
    assert.equal(malformed.status,401);
    assert.equal(calls,0);
  }finally{restore();}
});

test('rejects invalid pagination and duplicate query keys before authentication',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    for(const path of [
      '/api/movidesk?%24top=101',
      '/api/movidesk?%24top=0',
      '/api/movidesk?%24skip=1000001',
      '/api/movidesk?%24top=1.5',
      '/api/movidesk?%24top=2&%24top=3',
      '/api/movidesk?%24filter='+('x'.repeat(3001))
    ]){
      const response=await onRequest(context(makeRequest(path)));
      assert.equal(response.status,400,path);
    }
    assert.equal(calls,0);
  }finally{restore();}
});

test('returns 503 when the Movidesk per-user rate-limit binding is absent',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;return authResponse();});
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk','GET',{Authorization:'Bearer synthetic.jwt.token'}),
      {MOVIDESK_RATE_LIMIT:undefined}
    ));
    assert.equal(response.status,503);
    assert.equal(calls,0,'a missing rate-limit binding must fail before any Supabase request');
  }finally{restore();}
});

test('validates the allowlisted Supabase identity and performs exactly two upstream requests',async()=>{
  let calls=0,providerUrl='',rateKey='';
  const restore=installFetch(async(url,init)=>{
    calls++;
    if(calls===1){
      assert.equal(url,env.SUPABASE_URL+'/auth/v1/user');
      assert.equal(init.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
      assert.equal(init.headers.Authorization,'Bearer synthetic.jwt.token');
      return authResponse();
    }
    providerUrl=String(url);
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    assert.equal(init.headers.Accept,'application/json');
    return pageResponse([{id:101},{id:102}]);
  });
  const rateLimit={limit:async({key})=>{rateKey=key;return {success:true};}};
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk?%24select=id%2Csubject&%24top=2&%24skip=100&ignored=should-not-forward','GET',
        {Authorization:'Bearer synthetic.jwt.token'}),
      {MOVIDESK_RATE_LIMIT:rateLimit}
    ));
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),[{id:101},{id:102}]);
    assert.equal(rateKey,'synthetic-user-id');
    assert.equal(calls,2,'one Supabase request plus one Movidesk page');
    const parsed=new URL(providerUrl);
    assert.equal(parsed.origin,'https://api.movidesk.com');
    assert.equal(parsed.pathname,'/public/v1/tickets');
    assert.equal(parsed.searchParams.get('$select'),'id,subject');
    assert.equal(parsed.searchParams.get('$top'),'2');
    assert.equal(parsed.searchParams.get('$skip'),'100');
    assert.equal(parsed.searchParams.get('token'),env.MOVIDESK_TOKEN);
    assert.equal(parsed.searchParams.has('ignored'),false);
    assert.equal(response.headers.get('x-page-size'),'2');
    assert.equal(response.headers.get('x-page-limit'),'2');
    assert.equal(response.headers.get('x-page-offset'),'100');
    assert.match(response.headers.get('cache-control'),/no-store/);
  }finally{restore();}
});

test('denies authenticated users outside the existing email allowlist before Movidesk',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;return Response.json({...authUser,email:'other@arquem.com.br'});});
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk','GET',{Authorization:'Bearer synthetic.jwt.token'})
    ));
    assert.equal(response.status,403);
    assert.equal(calls,1);
  }finally{restore();}
});

test('denies anonymous and malformed Supabase identities',async()=>{
  const restore=installFetch(async()=>Response.json({...authUser,is_anonymous:true}));
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk','GET',{Authorization:'Bearer synthetic.jwt.token'})
    ));
    assert.equal(response.status,401);
  }finally{restore();}
});

test('rate limiter denial blocks the Movidesk provider call',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;return authResponse();});
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk','GET',{Authorization:'Bearer synthetic.jwt.token'}),
      {MOVIDESK_RATE_LIMIT:{limit:async()=>({success:false})}}
    ));
    assert.equal(response.status,429);
    assert.equal(response.headers.get('retry-after'),'60');
    assert.equal(calls,1);
  }finally{restore();}
});

test('rate limiter errors fail closed without calling Movidesk',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;return authResponse();});
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk','GET',{Authorization:'Bearer synthetic.jwt.token'}),
      {MOVIDESK_RATE_LIMIT:{limit:async()=>{throw Error('binding error');}}}
    ));
    assert.equal(response.status,503);
    assert.equal(calls,1);
  }finally{restore();}
});

test('never retries a Movidesk 429 and never exposes the provider token',async()=>{
  let calls=0,providerUrl='';
  const restore=installFetch(async(url)=>{
    calls++;
    if(calls===1)return authResponse();
    providerUrl=String(url);
    return new Response('throttled',{status:429});
  });
  try{
    const response=await onRequest(context(makeRequest('/api/movidesk','GET',
      {Authorization:'Bearer synthetic.jwt.token'})));
    assert.equal(response.status,429);
    assert.equal(calls,2);
    assert.ok(providerUrl.includes('synthetic-movidesk-token'));
    const body=await response.text();
    assert.doesNotMatch(body,/synthetic-movidesk-token/);
  }finally{restore();}
});

test('does not leak upstream body or secrets on authorization and provider failures',async()=>{
  const original=globalThis.fetch;
  try{
    let calls=0;
    globalThis.fetch=async()=>{calls++;return calls===1?authResponse():new Response('private provider body',{status:403});};
    const upstream=await onRequest(context(makeRequest('/api/movidesk','GET',
      {Authorization:'Bearer synthetic.jwt.token'})));
    assert.equal(upstream.status,502);
    assert.doesNotMatch(await upstream.text(),/private provider body|synthetic-movidesk-token/);
  }finally{globalThis.fetch=original;}
});

test('bounds the Movidesk JSON response to 1.5 MB',async()=>{
  const original=globalThis.fetch;
  try{
    let calls=0;
    globalThis.fetch=async()=>calls++===0?authResponse():new Response('x'.repeat(1500001),{status:200});
    const response=await onRequest(context(makeRequest('/api/movidesk','GET',
      {Authorization:'Bearer synthetic.jwt.token'})));
    assert.equal(response.status,502);
    assert.match((await response.json()).error,/excede o limite/);
    assert.equal(calls,2);
  }finally{globalThis.fetch=original;}
});

test('rejects non-array and over-page-size Movidesk responses',async()=>{
  const original=globalThis.fetch;
  try{
    for(const data of [{id:1},Array.from({length:3},(_,id)=>({id}))]){
      let calls=0;
      globalThis.fetch=async()=>calls++===0?authResponse():Response.json(data);
      const response=await onRequest(context(makeRequest('/api/movidesk?%24top=2','GET',
        {Authorization:'Bearer synthetic.jwt.token'})));
      assert.equal(response.status,502);
      assert.equal(calls,2);
    }
  }finally{globalThis.fetch=original;}
});

test('requires a configured public Supabase key and valid server-side Movidesk token',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const noSupabase=await onRequest(context(makeRequest('/api/movidesk','GET',
      {Authorization:'Bearer synthetic.jwt.token'}),{SUPABASE_PUBLISHABLE_KEY:undefined,SUPABASE_ANON_KEY:undefined}));
    const noMovidesk=await onRequest(context(makeRequest('/api/movidesk','GET',
      {Authorization:'Bearer synthetic.jwt.token'}),{MOVIDESK_TOKEN:''}));
    assert.equal(noSupabase.status,503);
    assert.equal(noMovidesk.status,503);
    assert.equal(calls,0);
  }finally{restore();}
});

test('supports OPTIONS without triggering authentication or provider calls',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const response=await onRequest(context(makeRequest('/api/movidesk','OPTIONS')));
    assert.equal(response.status,204);
    assert.equal(response.headers.get('allow'),'GET, OPTIONS');
    assert.equal(calls,0);
  }finally{restore();}
});

test('rejects unsupported methods before external requests',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const response=await onRequest(context(makeRequest('/api/movidesk','POST')));
    assert.equal(response.status,405);
    assert.equal(calls,0);
  }finally{restore();}
});


test('documents the required Worker rate-limit binding and fail-closed daily quota behavior',()=>{
  const docs=readFileSync(new URL('../ops/CLOUDFLARE_WORKER_MIGRATION.md',import.meta.url),'utf8');
  assert.match(docs,/MOVIDESK_RATE_LIMIT/);
  const wrangler=read('../wrangler.worker.toml');
  assert.match(wrangler,/name = "MOVIDESK_RATE_LIMIT"[\s\S]*?limit = 250/);
  assert.match(wrangler,/name = "AUDIT_LOOKUP_RATE_LIMIT"[\s\S]*?limit = 10/);
  assert.match(docs,/limit = 250/);
  assert.match(docs,/period = 60/);
  assert.match(docs,/250 consultas por usuário/);
  assert.match(docs,/fail immediately with 503|falha imediatamente com 503/i);
  assert.match(docs,/duas chamadas HTTP externas/);
  assert.match(docs,/1,5 MB/);
});


test('missing Movidesk limiter is rejected before any auth or provider request',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected external request');});
  try{
    const response=await onRequest(context(
      makeRequest('/api/movidesk','GET',{Authorization:'Bearer synthetic.jwt.token'}),
      {MOVIDESK_RATE_LIMIT:undefined}
    ));
    assert.equal(response.status,503);
    assert.match((await response.json()).error,/Proteção de volume/);
    assert.equal(calls,0);
  }finally{restore();}
});

test('Worker route requires at most two external HTTP requests and performs no automatic retry',()=>{
  const source=read('../workers/routes/movidesk.js');
  const externalFetchCalls=source.split('await fetch(').length-1;
  assert.equal(externalFetchCalls,2);
  assert.doesNotMatch(source,/for\s*\(\s*let attempt/);
  assert.match(source,/MAX_PAGE_SIZE = 100/);
  assert.match(source,/MAX_RESPONSE_BYTES = 1500000/);
});
