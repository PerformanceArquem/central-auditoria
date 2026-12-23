// Read-only Movidesk requests. Results stay in memory; no database writes.
// One invocation is capped at 200 IDs, four list reads (tickets + tickets/past
// for two 100-ID batches), and at most three individual recovery reads: 7 total.
export async function readTriageHistories(ids,token,fetcher=fetch){
 if(!Array.isArray(ids)||ids.length>200||ids.some(id=>!/^[0-9]+$/.test(id))||new Set(ids).size!==ids.length)throw Error('Invalid ticket selection');
 if(!token)throw Error('Movidesk integration unavailable');
 const found=new Map();let requests=0;
 for(let offset=0;offset<ids.length;offset+=100){
  const batch=ids.slice(offset,offset+100);
  for(const path of ['tickets','tickets/past']){
   const missing=batch.filter(id=>!found.has(id));if(!missing.length)break;
   const url=new URL('https://api.movidesk.com/public/v1/'+path);
   url.searchParams.set('token',token);url.searchParams.set('$filter',missing.map(id=>'id eq '+id).join(' or '));
   url.searchParams.set('$select','id,subject,ownerTeam,owner,status,baseStatus,createdDate,lastUpdate,slaSolutionDate,slaSolutionDateIsPaused,closedIn,canceledIn,isDeleted,clients,ownerHistories,statusHistories');
   url.searchParams.set('$expand','owner,clients,ownerHistories,statusHistories');
   url.searchParams.set('$top','100');
   requests++;
   const response=await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(25000)});
   if(response.status===429){const error=new Error('Movidesk rate limit');error.code='rate-limit';throw error;}
   if(!response.ok)throw Error('Movidesk read unavailable');
   const rows=await response.json();if(!Array.isArray(rows)||rows.length>100)throw Error('Invalid Movidesk response');
   for(const row of rows){
    const id=String(row?.id??'');if(!missing.includes(id)||found.has(id))throw Error('Unexpected or duplicate ticket');
    found.set(id,row);
   }
  }
 }
 // Across the entire selection, not per batch: at most three fallback GETs.
 const pending=ids.filter(id=>!found.has(id)),missingReasons={};
 for(const id of pending.slice(0,3)){
  const url=new URL('https://api.movidesk.com/public/v1/tickets');
  url.searchParams.set('token',token);url.searchParams.set('id',id);
  requests++;
  const response=await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(25000)});
  if(response.status===429){const error=new Error('Movidesk rate limit');error.code='rate-limit';throw error;}
  if(response.status===404){missingReasons[id]='not-found-by-api';break;}
  if(!response.ok)throw Error('Movidesk individual read unavailable');
  const ticket=await response.json();
  if(!ticket||Array.isArray(ticket)||String(ticket.id)!==id)throw Error('Unexpected individual ticket');
  found.set(id,ticket);
 }
 for(const id of ids.filter(id=>!found.has(id)))missingReasons[id]??='not-returned-by-api';
 if(requests>7)throw Error('Movidesk request budget exceeded');
 return {tickets:[...found.values()],missingIds:ids.filter(id=>!found.has(id)),missingReasons,requests};
}

export function directTicketUpserts(tickets,syncedAt){
 if(!Array.isArray(tickets)||!Number.isFinite(Date.parse(syncedAt)))throw Error('Invalid direct ticket persistence batch');
 const seen=new Set();
 return tickets.map(ticket=>{
  const id=String(ticket?.id??'');
  if(!/^\d+$/.test(id)||seen.has(id))throw Error('Invalid or duplicate direct ticket ID');
  seen.add(id);
  return {
   ticket_id:id,payload:ticket,
   created_at_source:ticket.createdDate??null,
   last_update_source:ticket.lastUpdate??null,
   closed_at_source:ticket.closedIn??ticket.closedAt??ticket.closedDate??null,
   source_synced_at:syncedAt
  };
 });
}

export function splitDirectRefreshIds(ids,limit=200){
 if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!/^\d+$/.test(id))||new Set(ids).size!==ids.length)throw Error('Invalid direct refresh selection');
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('Invalid direct refresh limit');
 return {batch:ids.slice(0,limit),remaining:ids.slice(limit)};
}

export function isDirectRefreshDue(sourceSyncedAt,reviewLastCheckedAt,hasReview,now){
 const current=Date.parse(now);
 if(!Number.isFinite(current))throw Error('Invalid refresh clock');
 if(hasReview){
  const checked=Date.parse(reviewLastCheckedAt||'');
  return !Number.isFinite(checked)||current-checked>=86400000;
 }
 const synced=Date.parse(sourceSyncedAt||'');
 return !Number.isFinite(synced)||synced>current||current-synced>86400000;
}
