import test from 'node:test';
import assert from 'node:assert/strict';
import {readTriageHistories,directTicketUpserts,splitDirectRefreshIds,isDirectRefreshDue} from './triage-live-reader.mjs';
test('uses only GET and checks the older-ticket endpoint for missing IDs',async()=>{
 const paths=[];
 const result=await readTriageHistories(['1','2'],'fixture-token',async(url,options)=>{
 assert.equal(options.method,'GET');
  assert.match(url.searchParams.get('$select'),/createdDate,lastUpdate,slaSolutionDate,slaSolutionDateIsPaused,closedIn,canceledIn,isDeleted,clients/);assert.match(url.searchParams.get('$expand'),/owner,clients,ownerHistories,statusHistories/);assert.equal(options.redirect,'error');paths.push(url.pathname);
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

test('paginates 101 to 200 IDs in 100-ID list batches within seven requests',async()=>{
 const ids=Array.from({length:175},(_,i)=>String(i+1));let calls=0;const requested=[];
 const result=await readTriageHistories(ids,'fixture-token',async(url,options)=>{
  calls++;requested.push(url.pathname);assert.equal(options.method,'GET');
  const filter=url.searchParams.get('$filter')||'';
  const batchIds=[...filter.matchAll(/id eq (\d+)/g)].map(m=>Number(m[1]));
  if(url.pathname.endsWith('/tickets/past'))return Response.json(batchIds.map(id=>({id})));
  return Response.json(batchIds.slice(0,Math.max(0,batchIds.length-1)).map(id=>({id})));
 });
 assert.equal(result.tickets.length,175);assert.equal(result.requests,4);assert.equal(calls,4);
 assert.deepEqual(requested,['/public/v1/tickets','/public/v1/tickets/past','/public/v1/tickets','/public/v1/tickets/past']);
});
test('rejects more than 200 IDs before calling Movidesk',async()=>{
 let calls=0;
 await assert.rejects(readTriageHistories(Array.from({length:201},(_,i)=>String(i+1)),'fixture-token',async()=>{calls++;return Response.json([]);}),/Invalid ticket selection/);
 assert.equal(calls,0);
});
test('caps individual fallback reads globally across two 100-ID batches',async()=>{
 const ids=Array.from({length:101},(_,i)=>String(i+1));let calls=0;
 const result=await readTriageHistories(ids,'fixture-token',async(url)=>{
  calls++;
  if(url.searchParams.has('$filter'))return Response.json([]);
  return Response.json({id:Number(url.searchParams.get('id'))});
 });
 assert.equal(result.requests,7);assert.equal(calls,7);assert.equal(result.tickets.length,3);
 assert.equal(result.missingIds.length,98);
});

test('builds idempotent direct-ticket upserts with source timestamps',()=>{
 const syncedAt='2026-12-23T12:00:00.000Z';
 const rows=directTicketUpserts([{id:123,createdDate:'2026-01-01T00:00:00Z',lastUpdate:'2026-12-23T11:00:00Z',closedIn:null,status:'Em análise'}],syncedAt);
 assert.deepEqual(rows,[{ticket_id:'123',payload:{id:123,createdDate:'2026-01-01T00:00:00Z',lastUpdate:'2026-12-23T11:00:00Z',closedIn:null,status:'Em análise'},created_at_source:'2026-01-01T00:00:00Z',last_update_source:'2026-12-23T11:00:00Z',closed_at_source:null,source_synced_at:syncedAt}]);
});
test('rejects invalid or duplicate IDs before persistence',()=>{
 assert.throws(()=>directTicketUpserts([{id:'1'},{id:'1'}],'2026-12-23T12:00:00Z'),/duplicate/);
 assert.throws(()=>directTicketUpserts([{id:'1 or id gt 0'}],'2026-12-23T12:00:00Z'),/ID/);
});

test('splits large stale selections into a resumable 200-ID first batch',()=>{
 const ids=Array.from({length:437},(_,i)=>String(i+1));
 const result=splitDirectRefreshIds(ids);
 assert.equal(result.batch.length,200);assert.equal(result.remaining.length,237);
 assert.equal(result.batch[0],'1');assert.equal(result.batch[199],'200');assert.equal(result.remaining[0],'201');
});
test('rejects duplicate IDs and batch limits above the request budget',()=>{
 assert.throws(()=>splitDirectRefreshIds(['1','1']),/selection/);
 assert.throws(()=>splitDirectRefreshIds(['1'],201),/limit/);
});

test('does not let unresolved lookup reviews starve later refresh batches',()=>{
 const now='2026-12-23T12:00:00.000Z';
 assert.equal(isDirectRefreshDue('2026-12-01T00:00:00Z',now,true,now),false);
 assert.equal(isDirectRefreshDue('2026-12-01T00:00:00Z','2026-12-22T11:59:59Z',true,now),true);
 assert.equal(isDirectRefreshDue('2026-12-22T11:59:59Z',null,false,now),true);
 assert.equal(isDirectRefreshDue(now,null,false,now),false);
});
