import test from 'node:test';
import assert from 'node:assert/strict';
import {readTriageHistories} from './triage-live-reader.mjs';
test('uses only GET and checks the older-ticket endpoint for missing IDs',async()=>{
 const paths=[];
 const result=await readTriageHistories(['1','2'],'fixture-token',async(url,options)=>{
 assert.equal(options.method,'GET');assert.equal(options.redirect,'error');paths.push(url.pathname);
 return Response.json(paths.length===1?[{id:1}]:[{id:2}]);
 });
 assert.deepEqual(paths,['/public/v1/tickets','/public/v1/tickets/past']);
 assert.equal(result.tickets.length,2);assert.equal(result.requests,2);
});
test('one request when the current endpoint returns every selected ticket',async()=>{
 const result=await readTriageHistories(['1'],'fixture-token',async()=>Response.json([{id:1}]));
 assert.equal(result.requests,1);
});
test('does not retry rate limits',async()=>{
 let calls=0;
 await assert.rejects(readTriageHistories(['1'],'fixture-token',async()=>{calls++;return new Response('',{status:429});}),/rate limit/);
 assert.equal(calls,1);
});
test('rejects unexpected IDs rather than expanding the consultation scope',async()=>{
 await assert.rejects(readTriageHistories(['1'],'fixture-token',async()=>Response.json([{id:99}])),/Unexpected/);
});
test('rejects invalid selection before issuing requests',async()=>{
 let calls=0;await assert.rejects(readTriageHistories(["1 or id gt 0"],'fixture-token',async()=>{calls++;return Response.json([]);}));
 assert.equal(calls,0);
});

test('individual GET recovers a ticket absent from both lists',async()=>{
 let calls=0;
 const result=await readTriageHistories(['1'],'fixture-token',async(url,options)=>{
 assert.equal(options.method,'GET');calls++;
 if(calls<3)return Response.json([]);
 assert.equal(url.searchParams.get('id'),'1');assert.equal(url.searchParams.has('$filter'),false);
 return Response.json({id:1,status:'Em Análise'});
 });
 assert.equal(result.tickets.length,1);assert.equal(result.requests,3);assert.deepEqual(result.missingIds,[]);
});
test('first individual 404 stops subsequent calls and preserves review reasons',async()=>{
 let calls=0;
 const result=await readTriageHistories(['1','2'],'fixture-token',async()=>{
 calls++;return calls<=2?Response.json([]):new Response('',{status:404});
 });
 assert.equal(calls,3);assert.equal(result.missingReasons['1'],'not-found-by-api');assert.equal(result.missingReasons['2'],'not-returned-by-api');
});

test('paginates 51 to 100 IDs in 50-ID list batches within seven requests',async()=>{
 const ids=Array.from({length:75},(_,i)=>String(i+1));let calls=0;const requested=[];
 const result=await readTriageHistories(ids,'fixture-token',async(url,options)=>{
  calls++;requested.push(url.pathname);assert.equal(options.method,'GET');
  const filter=url.searchParams.get('$filter')||'';
  const batchIds=[...filter.matchAll(/id eq (\\d+)/g)].map(m=>Number(m[1]));
  if(url.pathname.endsWith('/tickets/past'))return Response.json(batchIds.map(id=>({id})));
  return Response.json(batchIds.slice(0,Math.max(0,batchIds.length-1)).map(id=>({id})));
 });
 assert.equal(result.tickets.length,75);assert.equal(result.requests,4);assert.equal(calls,4);
 assert.deepEqual(requested,['/public/v1/tickets','/public/v1/tickets/past','/public/v1/tickets','/public/v1/tickets/past']);
});
test('rejects more than 100 IDs before calling Movidesk',async()=>{
 let calls=0;
 await assert.rejects(readTriageHistories(Array.from({length:101},(_,i)=>String(i+1)),'fixture-token',async()=>{calls++;return Response.json([]);}),/Invalid ticket selection/);
 assert.equal(calls,0);
});
test('caps individual fallback reads globally across paginated batches',async()=>{
 const ids=Array.from({length:51},(_,i)=>String(i+1));let calls=0;
 const result=await readTriageHistories(ids,'fixture-token',async(url)=>{
  calls++;
  if(url.searchParams.has('$filter'))return Response.json([]);
  return Response.json({id:Number(url.searchParams.get('id'))});
 });
 assert.equal(result.requests,7);assert.equal(calls,7);assert.equal(result.tickets.length,3);
 assert.equal(result.missingIds.length,48);
});
