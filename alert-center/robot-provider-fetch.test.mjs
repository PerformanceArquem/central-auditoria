import test from 'node:test';
import assert from 'node:assert/strict';
import {robotProviderFetch,RobotRateLimit} from './robot-provider-fetch.mjs';
const response=(status,headers={})=>new Response('{}',{status,headers});
function fixture(statuses){
 let now=0;const calls=[];
 const request=robotProviderFetch({clock:()=>now,wait:async ms=>{now+=ms;},fetcher:async(_url,init)=>{calls.push({at:now,method:init?.method||'GET'});const next=statuses.shift();if(next instanceof Error)throw next;return next;}});
 return {request,calls};
}
test('serializes concurrent calls with minimum spacing',async()=>{
 const f=fixture([response(200),response(200),response(200)]);
 await Promise.all([f.request('x'),f.request('x'),f.request('x')]);
 assert.deepEqual(f.calls.map(c=>c.at),[0,1500,3000]);
});
test('GET honors Retry-After seconds and retries once',async()=>{
 const f=fixture([response(429,{'Retry-After':'3'}),response(200)]);
 assert.equal((await f.request('x')).status,200);
 assert.deepEqual(f.calls.map(c=>c.at),[0,3000]);
});
test('GET honors Retry-After date',async()=>{
 const f=fixture([response(429,{'Retry-After':'Thu, 01 Jan 1970 00:00:04 GMT'}),response(200)]);
 await f.request('x');assert.deepEqual(f.calls.map(c=>c.at),[0,4000]);
});
test('long cooldown exits without retry',async()=>{
 const f=fixture([response(429,{'Retry-After':'120'})]);
 await assert.rejects(f.request('x'),e=>e instanceof RobotRateLimit&&e.retryAfterMs===120000);
 assert.equal(f.calls.length,1);
});
test('repeated 429 is bounded and missing header uses fallback',async()=>{
 const f=fixture([response(429),response(429)]);
 await assert.rejects(f.request('x'),RobotRateLimit);
 assert.deepEqual(f.calls.map(c=>c.at),[0,5000]);
});
test('PATCH and network failures are never retried',async()=>{
 const f=fixture([response(429)]);
 await assert.rejects(f.request('x',{method:'PATCH'}),RobotRateLimit);assert.equal(f.calls.length,1);
 const g=fixture([new Error('network')]);await assert.rejects(g.request('x'),/network/);assert.equal(g.calls.length,1);
});
