import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../lib/monitoria-reviews-handler.js';
const id='12345678-1234-4234-8234-123456789abc';
const pdf=Buffer.from('%PDF-1.4\nmock');
function response(){return {code:0,headers:{},setHeader(k,v){this.headers[k]=v},status(c){this.code=c;return this},json(v){this.body=v;return this},send(v){this.body=v;return this}}}
async function invoke({role='admin',method='POST',reviewChannel='chat',reviewId=id,body={sourceId:'12345',pdfBase64:pdf.toString('base64')},bucketPublic=false,duplicate=false}={}){
 const originalFetch=globalThis.fetch, oldUrl=process.env.SUPABASE_URL, oldKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
 process.env.SUPABASE_URL='https://test.example';process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service';
 const calls=[];globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input);calls.push({path:u.pathname,method:opts.method||'GET',headers:opts.headers});
  if(u.pathname==='/auth/v1/user')return Response.json({id});
  if(u.pathname==='/rest/v1/audit_users')return Response.json([{role,is_active:true}]);
  if(u.pathname==='/rest/v1/audit_monitoria_reviews')return Response.json([{id,channel:reviewChannel,source_id:'12345'}]);
  if(u.pathname==='/storage/v1/bucket/monitoria-chat-evidence')return Response.json({public:bucketPublic,file_size_limit:3145728,allowed_mime_types:['application/pdf']});
  if(u.pathname==='/storage/v1/object/monitoria-chat-evidence/'+id+'.pdf')return new Response(null,{status:duplicate?409:201});
  if(u.pathname==='/storage/v1/object/authenticated/monitoria-chat-evidence/'+id+'.pdf')return new Response(pdf,{headers:{'content-type':'application/pdf'}});
  throw Error('Unexpected request: '+u.pathname);
 };
 try{const res=response();await handler({method,query:{kind:'chatPdf',reviewId},headers:{authorization:'Bearer mock-user'},body},res);return {res,calls};}
 finally{globalThis.fetch=originalFetch;if(oldUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=oldKey;}
}
test('chat PDF upload is private and write-once',async()=>{const {res,calls}=await invoke();assert.equal(res.code,201);assert.equal(calls.at(-1).headers['x-upsert'],'false');});
test('manager cannot access private PDF',async()=>{const {res,calls}=await invoke({role:'manager',method:'GET'});assert.equal(res.code,403);assert.equal(calls.length,2);});
test('wrong review channel and invalid PDF are rejected',async()=>{assert.equal((await invoke({reviewChannel:'voice'})).res.code,404);assert.equal((await invoke({body:{sourceId:'12345',pdfBase64:'YWJj'}})).res.code,400);});
test('public bucket and duplicate are rejected',async()=>{assert.equal((await invoke({bucketPublic:true})).res.code,503);assert.equal((await invoke({duplicate:true})).res.code,409);});
test('private download returns PDF as attachment',async()=>{const {res}=await invoke({method:'GET'});assert.equal(res.code,200);assert.equal(res.headers['Content-Type'],'application/pdf');assert.match(res.headers['Content-Disposition'],/^attachment/);assert.deepEqual(res.body,pdf);});

test('rejects mismatched ticket before upload',async()=>{const {res,calls}=await invoke({body:{sourceId:'99999',pdfBase64:pdf.toString('base64')}});assert.equal(res.code,409);assert.equal(calls.some(x=>x.path.startsWith('/storage/')),false);});
