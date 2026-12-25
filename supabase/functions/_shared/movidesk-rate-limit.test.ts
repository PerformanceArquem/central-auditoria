import test from 'node:test';
import assert from 'node:assert/strict';
import {acquireMovideskRateLimit} from './movidesk-rate-limit.ts';

test('acquires one slot from the shared sliding-window RPC',async()=>{
 let request;
 await acquireMovideskRateLimit('https://example.supabase.co/','service-key',async(url,options)=>{
  request={url,options};return Response.json([{allowed:true,retry_after_seconds:0,remaining:7}]);
 });
 assert.equal(request.url,'https://example.supabase.co/rest/v1/rpc/audit_movidesk_rate_limit');
 assert.equal(request.options.method,'POST');
 assert.deepEqual(JSON.parse(request.options.body),{p_limit:8,p_window_seconds:60});
});
test('fails closed when the shared window is full',async()=>{
 await assert.rejects(acquireMovideskRateLimit('https://example.supabase.co','service-key',async()=>Response.json([{allowed:false,retry_after_seconds:17,remaining:0}])),error=>error.code==='rate-limit'&&error.retryAfterSeconds===17);
});
test('fails closed when the rate-limit RPC is unavailable',async()=>{
 await assert.rejects(acquireMovideskRateLimit('https://example.supabase.co','service-key',async()=>new Response('',{status:503})),/rate limiter unavailable/);
});
test('does not make a request without backend credentials',async()=>{
 let calls=0;
 await assert.rejects(acquireMovideskRateLimit('','',async()=>{calls++;return Response.json([]);}),/not configured/);
 assert.equal(calls,0);
});

test('uses Supabase secret API keys without treating them as bearer JWTs',async()=>{
 let headers;
 await acquireMovideskRateLimit('https://example.supabase.co','sb_secret_fixture',async(_url,options)=>{headers=options.headers;return Response.json([{allowed:true,retry_after_seconds:0,remaining:7}]);});
 assert.equal(headers.apikey,'sb_secret_fixture');
 assert.equal('Authorization' in headers,false);
});
