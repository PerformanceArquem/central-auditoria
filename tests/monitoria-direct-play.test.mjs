import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../lib/monitoria-zenvia-handler.js';
const uri='https://voice-app.zenvia.com/rec/?id=123&x=simulated';
const original=globalThis.fetch;
const old={SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_SERVICE_ROLE_KEY,ZENVIA_VOICE_ACCESS_TOKEN:process.env.ZENVIA_VOICE_ACCESS_TOKEN};
test.afterEach(()=>{globalThis.fetch=original;for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
function setup({recordUrl=uri,role='admin',mime='audio/mpeg'}={}){
 process.env.SUPABASE_URL='https://unit.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='mock';process.env.ZENVIA_VOICE_ACCESS_TOKEN='mock';
 const requests=[];globalThis.fetch=async(input,opts={})=>{const u=new URL(input);requests.push({url:u,opts});
 if(u.pathname==='/auth/v1/user')return Response.json({id:'mock'});
 if(u.pathname.endsWith('/audit_users'))return Response.json([{role,is_active:true}]);
 if(u.pathname==='/did/chamada/123'||u.pathname==='/chamada/123')return Response.json({sucesso:true,dados:{id:123,url_gravacao:recordUrl}});
 if(u.hostname==='voice-app.zenvia.com')return new Response(new Uint8Array([73,68,51,0]),{status:206,headers:{'content-type':mime}});
 return Response.json({error:'mock fallback'},{status:404});
 };return requests;
}
async function call(kind='inbound',auth=true){const res={code:0,headers:{},setHeader(k,v){this.headers[k]=v},status(c){this.code=c;return this},json(v){this.body=v;return this}};await handler({method:'GET',headers:auth?{authorization:'Bearer mock-user'}:{},query:{action:'audio',playback:'direct',kind,id:'123'}},res);return res;}
for(const kind of ['inbound','outbound'])test('direct MP3 resolution '+kind,async()=>{const req=setup(),r=await call(kind);assert.equal(r.code,200);assert.equal(r.body.mode,'provider_audio');assert.equal(r.body.audioUrl,uri);const probe=req.find(x=>x.url.hostname==='voice-app.zenvia.com');assert.equal(probe.opts.headers.Range,'bytes=0-63');assert.equal(probe.opts.headers['Access-Token'],undefined);assert.equal(r.headers['Cache-Control'],'private, no-store');});
test('unauthenticated user cannot resolve media',async()=>{const requests=setup();const r=await call('inbound',false);assert.equal(r.code,401);assert.equal(requests.length,0);});
test('unapproved host is rejected before requesting media',async()=>{const requests=setup({recordUrl:'https://unknown.example/rec/?id=123'});const r=await call();assert.equal(r.code,409);assert.equal(requests.some(x=>x.url.hostname==='unknown.example'),false);});
