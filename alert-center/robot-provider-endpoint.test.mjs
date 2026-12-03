import test from 'node:test';
import assert from 'node:assert/strict';
let handler;
globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'role',MOVIDESK_TOKEN:'token'}[k])},serve:fn=>{handler=fn;}};
const {readFile}=await import('node:fs/promises');
const {stripTypeScriptTypes}=await import('node:module');
const source=await readFile(new URL('../supabase/functions/alert-center-robot-executor/index.ts',import.meta.url),'utf8');
const javascript=stripTypeScriptTypes(source).replaceAll("'../../../alert-center/","'"+new URL('./',import.meta.url).href);
await import('data:text/javascript;base64,'+Buffer.from(javascript).toString('base64'));
test('partial 429 preserves cursor; initial 429 does not claim progress; readonly never writes',async()=>{
 const originalFetch=globalThis.fetch,originalTimeout=globalThis.setTimeout;
 globalThis.setTimeout=(fn)=>{queueMicrotask(fn);return 0;};
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
 try{
 for(const failAt of ['101','100','list',null]){
  let writes=0;
  globalThis.fetch=async(input,init={})=>{
   const url=new URL(input);
   if(url.hostname==='db.invalid'){
    if(url.pathname.endsWith('audit_robot_verify_cron_secret'))return json(true);
    if(url.pathname.endsWith('audit_movidesk_note_profiles'))return json([{movidesk_person_id:'1'}]);
    if(url.pathname.endsWith('audit_email_holidays')||url.pathname.endsWith('audit_triage_lookup_review'))return json([]);
    throw Error('Unexpected database mutation');
   }
   if(init.method!=='GET'){writes++;throw Error('Unexpected write');}
   const id=url.searchParams.get('id');
   if((id&&id===failAt)||(!id&&failAt==='list'))return json({},429);
   if(id)return json({id,ownerTeam:'Suporte',owner:null,status:'Fechado',closedIn:'2026-11-30'});
   return json([{id:100},{id:101},{id:102},{id:103},{id:104},{id:105}]);
  };
  const response=await handler(new Request('https://executor.invalid',{method:'POST',headers:{Authorization:'Bearer role','x-robot-cron-secret':'a'.repeat(64)},body:JSON.stringify({mode:'read-only',action:'batch',allPages:true})}));
  const body=await response.json();
  assert.equal(writes,0);
  if(failAt==='100'||failAt==='list'){assert.equal(response.status,429);assert.equal(body.ok,undefined);}
  else if(failAt==='101'){assert.equal(response.status,200);assert.equal(body.deliveryEnabled,false);assert.equal(body.paused,true);assert.equal(body.nextCursor,'100');assert.equal(body.rows.length,1);assert.equal(body.complete,false);}
  else{assert.equal(response.status,200);assert.equal(body.pages,1);assert.equal(body.rows.length,5);assert.equal(body.nextCursor,'104');assert.equal(body.complete,false);}
 }
 }finally{globalThis.fetch=originalFetch;globalThis.setTimeout=originalTimeout;delete globalThis.Deno;}
});
