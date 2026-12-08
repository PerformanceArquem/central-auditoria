import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
let source = read('../workers/routes/audit-ticket-lookup.js');
source = source.replace(
  "import { jsonResponse } from '../../lib/cloudflare-supabase-config.js';",
  ''
);
source = source.replace('export async function onRequest(', 'async function onRequest(');
const jsonResponse = (data,status=200,headers={}) => new Response(JSON.stringify(data),{
  status,headers:{'Content-Type':'application/json','Cache-Control':'no-store, private',...headers}
});
const onRequest = new Function('jsonResponse',source+'\nreturn onRequest;')(jsonResponse);

const userId='68e9c0f0-a5a8-4a1d-91ea-2f5c4ce0e5d9';
const env={
  SUPABASE_URL:'https://sample-project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-role-secret',
  AUDIT_LOOKUP_RATE_LIMIT:{limit:async()=>({success:true})}
};
const makeRequest=(id='12345',method='GET',headers={})=>
  new Request('https://preview.invalid/api/audit-ticket-lookup'+(id===null?'':'?id='+encodeURIComponent(id)),{method,headers});
const context=(request,overrides={})=>({request,env:{...env,...overrides}});
const installFetch=fn=>{
  const original=globalThis.fetch;
  globalThis.fetch=fn;
  return ()=>{globalThis.fetch=original;};
};
const userResponse=()=>Response.json({id:userId});
const aclResponse=()=>Response.json([{role:'admin',is_active:true}]);

test('rejects invalid, missing, duplicated and oversized ticket IDs without Supabase calls',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    for(const req of [
      makeRequest(null),
      makeRequest(''),
      makeRequest('1&x=2'),
      new Request('https://preview.invalid/api/audit-ticket-lookup?id=1&id=2'),
      makeRequest('1234567890123')
    ]){
      const response=await onRequest(context(req));
      assert.equal(response.status,400);
    }
    assert.equal(calls,0);
  }finally{restore();}
});

test('fails closed without secrets, rate binding or trusted IP',async()=>{
  let calls=0,limiterCalls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const missingSecret=await onRequest(context(makeRequest('123'),{SUPABASE_SERVICE_ROLE_KEY:''}));
    const missingLimiter=await onRequest(context(makeRequest('123','GET',{'CF-Connecting-IP':'192.0.2.10'}),{AUDIT_LOOKUP_RATE_LIMIT:undefined}));
    const noIp=await onRequest(context(makeRequest('123','GET',{Authorization:'Bearer synthetic.user.jwt'})));
    assert.equal(missingSecret.status,503);
    assert.equal(missingLimiter.status,503);
    assert.equal(noIp.status,503);
    assert.equal(calls,0);
    assert.equal(limiterCalls,0);
  }finally{restore();}
});

test('rate-limit rejection blocks Supabase and returns Retry-After',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const response=await onRequest(context(makeRequest('123','GET',{'CF-Connecting-IP':'192.0.2.10'}),{
      AUDIT_LOOKUP_RATE_LIMIT:{limit:async({key})=>{assert.equal(key,'192.0.2.10');return {success:false};}}
    }));
    assert.equal(response.status,429);
    assert.equal(response.headers.get('retry-after'),'60');
    assert.equal(calls,0);
  }finally{restore();}
});

test('requires bearer authentication before Supabase reads',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{calls++;throw Error('unexpected fetch');});
  try{
    const response=await onRequest(context(makeRequest('123','GET',{'CF-Connecting-IP':'192.0.2.10'})));
    assert.equal(response.status,401);
    assert.equal(calls,0);
  }finally{restore();}
});

test('active admin can retrieve one bounded ticket with three read-only upstream requests',async()=>{
  let calls=0,aclUrl='',ticketUrl='';
  const restore=installFetch(async(url,init)=>{
    calls++;
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    if(calls===1){
      assert.equal(String(url),env.SUPABASE_URL+'/auth/v1/user');
      assert.equal(init.headers.Authorization,'Bearer synthetic.user.jwt');
      return userResponse();
    }
    if(calls===2){aclUrl=String(url);return aclResponse();}
    ticketUrl=String(url);
    return Response.json([{
      ticket_id:12345,
      payload:{
        subject:'Chamado sintético',
        status:'Fechado',
        clients:[{organization:{businessName:'Empresa de Teste'}}]
      }
    }]);
  });
  try{
    const response=await onRequest(context(makeRequest('12345','GET',{
      Authorization:'Bearer synthetic.user.jwt','CF-Connecting-IP':'192.0.2.10'
    })));
    assert.equal(response.status,200);
    assert.equal(calls,3);
    assert.equal(new URL(aclUrl).searchParams.get('limit'),'1');
    const query=new URL(ticketUrl);
    assert.equal(query.searchParams.get('ticket_id'),'eq.12345');
    assert.equal(query.searchParams.get('select'),'ticket_id,payload');
    assert.equal(query.searchParams.get('limit'),'1');
    assert.deepEqual(await response.json(),{
      found:true,
      ticket:{
        id:'12345',
        subject:'Chamado sintético',
        client:'Empresa de Teste',
        status:'Fechado'
      }
    });
  }finally{restore();}
});

test('valid admin receives not-found shape for ticket absent from the synchronized table',async()=>{
  let calls=0;
  const restore=installFetch(async()=>{
    calls++;
    if(calls===1)return userResponse();
    if(calls===2)return aclResponse();
    return Response.json([]);
  });
  try{
    const response=await onRequest(context(makeRequest('99999','GET',{
      Authorization:'Bearer synthetic.user.jwt','CF-Connecting-IP':'192.0.2.10'
    })));
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{found:false,id:'99999'});
    assert.equal(calls,3);
  }finally{restore();}
});

test('denies non-admin and inactive profiles before ticket lookup',async()=>{
  const original=globalThis.fetch;
  try{
    for(const acl of [[],[{role:'quality',is_active:true}],[{role:'admin',is_active:false}]]){
      let calls=0;
      globalThis.fetch=async()=>{
        calls++;
        return calls===1?userResponse():Response.json(acl);
      };
      const response=await onRequest(context(makeRequest('123','GET',{
        Authorization:'Bearer synthetic.user.jwt','CF-Connecting-IP':'192.0.2.10'
      })));
      assert.equal(response.status,403);
      assert.equal(calls,2);
    }
  }finally{globalThis.fetch=original;}
});

test('rejects malformed or oversized database response and does not expose provider data',async()=>{
  const original=globalThis.fetch;
  try{
    let calls=0;
    globalThis.fetch=async()=>{
      calls++;
      if(calls===1)return userResponse();
      if(calls===2)return aclResponse();
      return Response.json([{ticket_id:1,payload:{subject:'private'}} ,{ticket_id:2,payload:{subject:'private'}}]);
    };
    const multiple=await onRequest(context(makeRequest('123','GET',{
      Authorization:'Bearer synthetic.user.jwt','CF-Connecting-IP':'192.0.2.10'
    })));
    assert.equal(multiple.status,502);
    assert.equal(calls,3);

    calls=0;
    globalThis.fetch=async()=>{
      calls++;
      if(calls===1)return userResponse();
      if(calls===2)return aclResponse();
      return new Response('x'.repeat(1000001),{status:200});
    };
    const oversized=await onRequest(context(makeRequest('123','GET',{
      Authorization:'Bearer synthetic.user.jwt','CF-Connecting-IP':'192.0.2.10'
    })));
    assert.equal(oversized.status,502);
    assert.doesNotMatch(await oversized.text(),/private|synthetic-service-role-secret/);
  }finally{globalThis.fetch=original;}
});

test('Worker ticket lookup is read-only, bounded and rate limited',()=>{
  const route=read('../workers/routes/audit-ticket-lookup.js');
  assert.equal(route.split('await fetch(').length-1,3);
  assert.match(route,/MAX_PAYLOAD_BYTES = 1000000/);
  assert.match(route,/limit', '1'/);
  assert.match(route,/AUDIT_LOOKUP_RATE_LIMIT/);
  assert.doesNotMatch(route,/method:\s*'POST'/);
});
