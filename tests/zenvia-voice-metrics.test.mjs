import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync('lib/zenvia-voice.js','utf8')
 .replace('export default async function handler(req,res,runtimeEnv={}){','async function handler(req,res,runtimeEnv={}){');
const outbound=[
 {id:1,data_criacao:'2026-11-10T10:00:00-03:00',ramal_id_origem:2000,
  destino:{status:'atendida',duracao_segundos:120,duracao_falada_segundos:115}},
 {id:2,data_criacao:'2026-11-10T11:00:00-03:00',ramal_id_origem:2001,
  destino:{status:'ocupado',duracao_segundos:0}}
];
const inbound=[
 {id:5,data_inicio:'2026-11-10T12:00:00-03:00',ramal_id:2000,status:'atendida',duracao_segundos:60,duracao_falada_segundos:55},
 {id:6,data_inicio:'2026-11-11T12:00:00-03:00',ramal_id:2001,status:'nao_atendida',duracao_segundos:0},
 {id:7,data_inicio:'2026-11-11T12:15:00-03:00',ramal_id:2001,status:'chamando',ativa:true,duracao_segundos:0},
 {id:8,data_inicio:'2026-11-11T13:00:00-03:00',ramal_id:2001,status:'estado_novo',ativa:false,duracao_segundos:0}
];
let didRows=[{id:501,numero:'+554130135878'}];
let calls=[];
let internalServiceAccepted=true;
const json=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
let allowed=true,token=true,broken=false,waitMissing=false,shortPages=false,missingSecondPage=false;
let uraFormat='array';
let extensionRows=[{login:'private@company.com',ramal:'7777'}];
const queueCalls=[
 {id:41,data_inicio:'2026-11-10T14:00:00-03:00',tempo_espera:40},
 {id:42,data_inicio:'2026-11-11T15:00:00-03:00',tempo_espera:80}
];
const fetch=async(input,opts={})=>{
 const url=new URL(String(input));
 calls.push({url,opts});
 if(url.pathname.endsWith('/auth/v1/user'))return json({id:'user-123'});
 if(url.pathname.endsWith('/rest/v1/audit_users'))return url.searchParams.get('limit')==='0'?json([],internalServiceAccepted?200:401):json([{role:allowed?'admin':'operator',is_active:true}]);
 if(url.pathname.endsWith('/rest/v1/audit_email_recipients'))return json([{email:'bruno@example.invalid',collaborator_name:'Bruno Oliveira'}]);
 if(url.hostname==='voice-api.zenvia.com'){
  assert.equal(opts.method,'GET');
  assert.equal(opts.headers['Access-Token'],'fixture-token');
  if(url.pathname==='/did')return json({sucesso:true,dados:{dids:didRows}});
  if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[{id:2000,login:'bruno@example.invalid',webphone_key:'never-return-key',bina:'+55111111111'},{id:2001,nome:'Cesar',login:'private@example.invalid'}]}});
  if(/^\/fila\/\d+$/.test(url.pathname)){
    const id=url.pathname.split('/').pop();
    return json({sucesso:true,dados:{id:Number(id),nome:id==='430'?'Suporte':'Comercial',
      ramais:extensionRows}});
  }
  if(url.pathname==='/ura/relatorio'){
   const support=[{acao:'fila',acao_dados:{fila_id:'430'}},{acao:'tts',acao_dados:{mensagem:'privado'}}];
   const data=uraFormat==='malformed'?'[invalid':
     uraFormat==='json'?JSON.stringify(support):support;
   return json({sucesso:true,dados:{relatorio:[
    {id:12,nome:'Atendimento Suporte',dados:data},
    {id:13,nome:'Atendimento Comercial',dados:[{acao:'fila',acao_dados:{fila_id:'431'}},{acao:'fila',acao_dados:{fila_id:'../../bad'}}]}
   ]}});
  }
  if(broken)return json({message:'rejected'},502);
  assert.equal(url.searchParams.get('data_inicio'),'2026-11-10');
  assert.equal(url.searchParams.get('data_fim'),'2026-11-11');
  const rows=url.pathname==='/chamada/relatorio'?outbound:url.pathname==='/fila/430/relatorio'?
   queueCalls.map((x,i)=>i===1&&waitMissing?{...x,tempo_espera:null}:x):inbound;
  const offset=Number(url.searchParams.get('posicao')||0);
  if(shortPages&&url.pathname==='/chamada/relatorio'){
    const batch=offset===0?rows.slice(0,1):missingSecondPage?[]:rows.slice(1,2);
    return json({sucesso:true,dados:{relatorio:batch,total:rows.length}});
  }
  return json({sucesso:true,dados:{relatorio:rows,total:rows.length}});
 }
 throw Error('Unexpected request '+url);
};
const scope=vm.createContext({
 fetch,URL,AbortController,setTimeout,clearTimeout,Date,Number,String,Array,Math,Error,Buffer,
 process:{env:{SUPABASE_URL:'https://fake.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',ZENVIA_VOICE_ACCESS_TOKEN:'fixture-token',ZENVIA_URA_DID_NUMBERS:'4130135878',ZENVIA_SUPPORT_EXTENSION_IDS:'2000,2001'}}
});
vm.runInContext(source+'\nthis.handler=handler;',scope);
async function invoke(query={start:'2026-11-10',end:'2026-11-11'},authorization='Bearer fixture-user',runtimeEnv=undefined){
 calls=[];
 const res={code:200,status(code){this.code=code;return this},setHeader(){},json(body){this.body=body;return this}};
 await scope.handler({method:'GET',headers:{authorization},query},res,runtimeEnv);
 return res;
}
test('requires session and admin role before requesting voice data',async()=>{
 assert.equal((await invoke({},'')).code,401);
 assert.equal(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'),false);
 allowed=false;
 try{assert.equal((await invoke()).code,403);
 assert.equal(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'),false);}
 finally{allowed=true;}
});
test('rejects date errors before any Zenvia request',async()=>{
 for(const query of [{start:'2026-11-30',end:'2026-11-01'},{start:'bad',end:'2026-11-10'},{start:'2026-02-30',end:'2026-11-10'},
 {start:'2026-01-01',end:'2026-11-11'}]){
  const r=await invoke(query);assert.equal(r.code,400);
  assert.equal(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'),false);
 }
});
test('reports inbound/outbound KPIs and never exposes personal information or credentials',async()=>{
 const r=await invoke();
 assert.equal(r.code,200,r.body.error);
 assert.equal(r.body.summary.total,6);
 assert.equal(r.body.summary.inbound,4);
 assert.equal(r.body.summary.outbound,2);
 assert.equal(r.body.summary.answered,2);
 assert.equal(r.body.summary.unanswered,2);
 assert.equal(r.body.summary.inProgress,1);
 assert.equal(r.body.summary.unclassified,1);
 assert.equal(r.body.summary.answered+r.body.summary.unanswered+r.body.summary.inProgress+r.body.summary.unclassified,r.body.summary.total);
 assert.equal(r.body.summary.tmaSeconds,85);
 assert.equal(r.body.summary.durationSeconds,180);
 assert.equal(r.body.summary.talkSeconds,170);
 assert.equal(r.body.summary.tmeSeconds,null);
 assert.equal(r.body.queue.configured,false);
 assert.equal(calls.some(x=>x.url.pathname==='/fila/430/relatorio'),false);
 assert.equal(r.body.byDay.length,2);
 assert.equal(r.body.byExtension.length,2);
 assert.equal(r.body.byExtension.some(x=>x.extension==='9999'),false);
 const serial=JSON.stringify(r.body);
 for(const prohibited of ['numero','gravacao','fixture-token','fixture-service','+551'])assert.equal(serial.includes(prohibited),false,prohibited);
 assert.ok(calls.some(x=>x.url.pathname==='/did/501/relatorio'));
 assert.equal(calls.some(x=>x.url.pathname==='/did/relatorio'),false);
 assert.ok(calls.some(x=>x.url.pathname==='/chamada/relatorio'));
});
test('fails closed on external provider failure without fabricated counts',async()=>{
 broken=true;
 try{const r=await invoke();assert.equal(r.code,502);assert.equal(r.body.ok,false);
 assert.equal(r.body.summary,undefined);}
 finally{broken=false;}
});
test('unknown DID fails closed and does not fetch inbound call records',async()=>{
 scope.process.env.ZENVIA_URA_DID_NUMBERS='41999999999';
 try{
  const r=await invoke();assert.equal(r.code,503);
  assert.equal(calls.some(x=>x.url.pathname.startsWith('/did/')&&x.url.pathname.endsWith('/relatorio')),false);
 }finally{scope.process.env.ZENVIA_URA_DID_NUMBERS='4130135878';}
});
test('duplicate DID directory matches fail closed before fetching inbound calls',async()=>{
 const saved=didRows;
 didRows=[{id:501,numero:'+554130135878'},{id:502,numero:'4130135878'}];
 try{
  const r=await invoke();assert.equal(r.code,503);
  assert.equal(calls.some(x=>x.url.pathname.startsWith('/did/')&&x.url.pathname.endsWith('/relatorio')),false);
 }finally{didRows=saved;}
});
test('ZENVIA_ACCESS_TOKEN is accepted as the server binding fallback',async()=>{
 scope.process.env.ZENVIA_VOICE_ACCESS_TOKEN='';
 scope.process.env.ZENVIA_ACCESS_TOKEN='fixture-token';
 try{const r=await invoke();assert.equal(r.code,200);}
 finally{scope.process.env.ZENVIA_VOICE_ACCESS_TOKEN='fixture-token';delete scope.process.env.ZENVIA_ACCESS_TOKEN;}
});
test('Cloudflare runtime bindings override empty process environment in the metrics route',async()=>{
 const saved={...scope.process.env};
 for(const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','ZENVIA_VOICE_ACCESS_TOKEN','ZENVIA_ACCESS_TOKEN','ZENVIA_URA_DID_NUMBERS','ZENVIA_SUPPORT_EXTENSION_IDS'])delete scope.process.env[key];
 const runtimeEnv={
  SUPABASE_URL:'https://fake.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
  ZENVIA_VOICE_ACCESS_TOKEN:'',
  ZENVIA_ACCESS_TOKEN:'fixture-token',
  ZENVIA_URA_DID_NUMBERS:'4130135878',
  ZENVIA_SUPPORT_EXTENSION_IDS:'2000,2001'
 };
 try{
  const r=await invoke(undefined,'Bearer fixture-user',runtimeEnv);
  assert.equal(r.code,200,r.body.error);
  assert.equal(r.body.support.configured,true);
 }finally{
  scope.process.env=saved;
 }
});
test('missing Zenvia token reports configuration pending and does not call external API',async()=>{
 scope.process.env.ZENVIA_VOICE_ACCESS_TOKEN='';
 try{const r=await invoke();assert.equal(r.code,503);assert.equal(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'),false);}
 finally{scope.process.env.ZENVIA_VOICE_ACCESS_TOKEN='fixture-token';}
});
test('voice UI shows TME unavailable, uses authenticated request, and has no secret in HTML',()=>{
 const html=readFileSync('index.html','utf8');
 assert.ok(html.includes('data-t="zenvia-voice"'));
 assert.ok(html.includes('id="t-zenvia-voice"'));
 assert.ok(html.includes("window.tmAuth?.getSession?.()"));
 assert.ok(html.includes("fetch('/api/audit-production-metrics?mode=zenvia&'"));
 assert.ok(html.includes("fmtSeconds(x.tmeSeconds)"));
 assert.ok(html.includes("['Em andamento',x.inProgress]"));
 assert.ok(html.includes("['Não classificadas',x.unclassified]"));
 assert.ok(!html.includes('ZENVIA_VOICE_ACCESS_TOKEN'));
});

test('queue TME stays unavailable until the queue is independently homologated to the Support URA',async()=>{
 scope.process.env.ZENVIA_VOICE_QUEUE_ID='430';
 try{
   const r=await invoke();
   assert.equal(r.code,200);
   assert.equal(r.body.queue.configured,false);
   assert.equal(r.body.queue.calls,null);
   assert.equal(r.body.queue.tmeSeconds,null);
   assert.equal(r.body.summary.tmeSeconds,null);
   assert.equal(calls.some(x=>x.url.pathname==='/fila/430/relatorio'),false);
 }finally{delete scope.process.env.ZENVIA_VOICE_QUEUE_ID;}
});
test('queue wait samples are not read before the Support queue is homologated',async()=>{
 scope.process.env.ZENVIA_VOICE_QUEUE_ID='430';waitMissing=true;
 try{
   const r=await invoke();
   assert.equal(r.code,200);
   assert.equal(r.body.queue.configured,false);
   assert.equal(r.body.queue.calls,null);
   assert.equal(r.body.queue.waitSampleCount,0);
   assert.equal(r.body.queue.tmeSeconds,null);
   assert.equal(r.body.summary.tmeSeconds,null);
   assert.equal(calls.some(x=>x.url.pathname==='/fila/430/relatorio'),false);
 }finally{waitMissing=false;delete scope.process.env.ZENVIA_VOICE_QUEUE_ID;}
});
test('invalid queue ID is not sent to Zenvia external API',async()=>{
 scope.process.env.ZENVIA_VOICE_QUEUE_ID='../private';
 try{
   const r=await invoke();
   assert.equal(r.code,200);
   assert.equal(r.body.queue.configured,false);
   assert.equal(calls.some(x=>x.url.pathname.startsWith('/fila/')),false);
 }finally{delete scope.process.env.ZENVIA_VOICE_QUEUE_ID;}
});

test('Zenvia pagination continues after short first page when reported total is larger',async()=>{
 shortPages=true;
 try{
  const r=await invoke();
  assert.equal(r.code,200);
  assert.equal(r.body.summary.outbound,2);
  const offsets=calls.filter(x=>x.url.pathname==='/chamada/relatorio')
   .map(x=>x.url.searchParams.get('posicao'));
  assert.deepEqual(offsets,['0','1']);
 }finally{shortPages=false;}
});
test('Zenvia incomplete pagination fails closed without returning misleading totals',async()=>{
 shortPages=true;missingSecondPage=true;
 try{
  const r=await invoke();
  assert.equal(r.code,502);
  assert.equal(r.body.summary,undefined);
 }finally{shortPages=false;missingSecondPage=false;}
});
test('numeric active flag is counted as in-progress rather than missed',async()=>{
 const old=inbound[2].ativa;
 inbound[2].ativa=1;
 try{
  const r=await invoke();
  assert.equal(r.code,200);
  assert.equal(r.body.summary.inProgress,1);
  assert.equal(r.body.summary.unanswered,2);
 }finally{inbound[2].ativa=old;}
});

test('admin connection diagnostic tests Zenvia endpoints without exposing calls',async()=>{
 const response=await invoke({start:'2026-11-10',end:'2026-11-11',check:'1'});
 assert.equal(response.code,200);
 assert.equal(response.body.diagnostic,true);
 assert.equal(response.body.voiceReady,true);
 assert.equal(response.body.queueReady,false);
 assert.equal(response.body.ready,false);
 assert.equal(response.body.checks.length,2);
 assert.equal(response.body.queueConfigured,false);
 assert.equal(response.body.summary,undefined);
 const serialized=JSON.stringify(response.body);
 for(const secret of ['fixture-token','fixture-service','numero_origem','url_gravacao','data_inicio'])
   assert.equal(serialized.includes(secret),false);
 const probes=calls.filter(x=>x.url.hostname==='voice-api.zenvia.com');
 assert.equal(probes.length,3); // diretório DID + dois endpoints de relatório
 const reportProbes=probes.filter(x=>x.url.pathname.endsWith('/relatorio'));
 assert.equal(reportProbes.length,2);
 assert.ok(reportProbes.every(x=>x.url.searchParams.get('limite')==='1'));
});
test('diagnostic rejects missing Zenvia authorization and returns a safe status',async()=>{
 broken=true;
 try{
  const response=await invoke({start:'2026-11-10',end:'2026-11-11',check:'1'});
  assert.equal(response.code,200);
  assert.equal(response.body.ready,false);
  assert.ok(response.body.checks.every(x=>x.status==='provider_error'));
  assert.equal(response.body.summary,undefined);
 }finally{broken=false;}
});
test('connection test UI requires login and only presents endpoint statuses',()=>{
 const html=readFileSync('index.html','utf8');
 assert.ok(html.includes('id="zvCheck"'));
 assert.ok(html.includes("el('zvCheck').addEventListener('click',diagnose)"));
 assert.ok(html.includes("new URLSearchParams({mode:'zenvia',check:'1',start,end})"));
});

test('missing talk duration must never be reported as 0s TMA',async()=>{
 const saved=outbound[0].destino.duracao_falada_segundos;
 delete outbound[0].destino.duracao_falada_segundos;
 try{
  const r=await invoke();
  assert.equal(r.code,200);
  assert.equal(r.body.summary.answered,2);
  assert.equal(r.body.summary.tmaSeconds,55); // TMA of valid calls only
  assert.equal(r.body.summary.talkSeconds,55); // observed subtotal, not full total
  assert.equal(r.body.summary.talkCoverageComplete,false);
  assert.equal(r.body.summary.tmaMissingSamples,1);
  assert.equal(r.body.summary.tmaSamples,1);
 }finally{outbound[0].destino.duracao_falada_segundos=saved;}
});
test('formatted Zenvia HH:MM:SS talk duration recovers valid TMA without guessing',async()=>{
 const saved=outbound[0].destino.duracao_falada_segundos;
 const oldText=outbound[0].destino.duracao_falada;
 delete outbound[0].destino.duracao_falada_segundos;
 outbound[0].destino.duracao_falada='00:01:55';
 try{
  const r=await invoke();
  assert.equal(r.code,200);
  assert.equal(r.body.summary.tmaMissingSamples,0);
  assert.equal(r.body.summary.tmaSamples,2);
  assert.equal(r.body.summary.tmaSeconds,85);
  assert.equal(r.body.summary.talkSeconds,170);
  assert.equal(r.body.summary.talkCoverageComplete,true);
 }finally{
  outbound[0].destino.duracao_falada_segundos=saved;
  if(oldText===undefined)delete outbound[0].destino.duracao_falada;
  else outbound[0].destino.duracao_falada=oldText;
 }
});

test('real zero-duration answered call remains a valid measured sample',async()=>{
 const saved=outbound[0].destino.duracao_falada_segundos;
 outbound[0].destino.duracao_falada_segundos=0;
 try{
  const r=await invoke();
  assert.equal(r.code,200);
  assert.equal(r.body.summary.tmaSeconds,28);
  assert.equal(r.body.summary.tmaMissingSamples,0);
  assert.equal(r.body.summary.tmaSamples,2);
 }finally{outbound[0].destino.duracao_falada_segundos=saved;}
});

test('voice readiness does not imply queue readiness before Support queue homologation',async()=>{
 scope.process.env.ZENVIA_VOICE_QUEUE_ID='430';
 try{
  const response=await invoke({start:'2026-11-10',end:'2026-11-11',check:'1'});
  assert.equal(response.code,200);
  assert.equal(response.body.voiceReady,true);
  assert.equal(response.body.queueReady,false);
  assert.equal(response.body.ready,false);
  assert.equal(response.body.checks.length,2);
  assert.equal(response.body.summary,undefined);
  assert.equal(calls.some(x=>x.url.pathname==='/fila/430/relatorio'),false);
 }finally{delete scope.process.env.ZENVIA_VOICE_QUEUE_ID;}
});

test('queue discovery uses read-only URA reports without sensitive data or auto-configuration',async()=>{
 const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
 assert.equal(r.code,200);
 assert.equal(r.body.discovery,true);
 assert.equal(r.body.requiresConfirmation,true);
 assert.deepEqual(JSON.parse(JSON.stringify(r.body.queues)),[
  {id:'430',name:'Suporte',verified:true,uras:['Atendimento Suporte']},
  {id:'431',name:'Comercial',verified:true,uras:['Atendimento Comercial']}
 ]);
 assert.equal(r.body.queueConfigured,undefined);
 assert.equal(r.body.summary,undefined);
 const source=JSON.stringify(r.body);
 assert.equal(source.includes('privado'),false);
 assert.equal(source.includes('private@company.com'),false);
 assert.equal(source.includes('7777'),false);
 assert.equal(source.includes('fixture-token'),false);
 assert.equal(calls.filter(x=>x.url.hostname==='voice-api.zenvia.com').length,3);
 assert.equal(calls.some(x=>x.url.pathname==='/ura/relatorio'),true);
});
test('queue discovery requires admin and does not access Zenvia for unauthorized users',async()=>{
 allowed=false;
 try{
  const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
  assert.equal(r.code,403);
  assert.equal(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'),false);
 }finally{allowed=true;}
});
test('admin UI only displays candidate queue IDs and URA labels as text',()=>{
 const html=readFileSync('index.html','utf8');
 assert.ok(html.includes('id="zvFindQueues"'));
 assert.ok(html.includes("new URLSearchParams({mode:'zenvia',check:'queues'"));
 assert.ok(html.includes("li.textContent='Fila '"));
});

test('queue discovery handles official URA actions encoded as JSON string',async()=>{
 uraFormat='json';
 try{
  const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
  assert.equal(r.code,200);
  assert.equal(r.body.queues.length,2);
  assert.equal(r.body.queues[0].id,'430');
 }finally{uraFormat='array';}
});
test('queue discovery fails closed for malformed URA instead of falsely reporting no queues',async()=>{
 uraFormat='malformed';
 try{
  const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
  assert.equal(r.code,502);
  assert.equal(r.body.queues,undefined);
 }finally{uraFormat='array';}
});

test('queue discovery never returns extensions or other private queue metadata',async()=>{
 const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
 assert.equal(r.code,200);
 assert.equal(r.body.queues[0].name,'Suporte');
 assert.equal(r.body.queues[0].verified,true);
 assert.equal(JSON.stringify(r.body).includes('private@company.com'),false);
 assert.equal(JSON.stringify(r.body).includes('7777'),false);
});

test('candidate queue report can only be copied after a successful authenticated search',()=>{
 const html=readFileSync('index.html','utf8');
 assert.ok(html.includes('id="zvCopyQueues"'));
 assert.match(html,/id="zvCopyQueues"[^>]*disabled/);
 assert.ok(html.includes("el('zvCopyQueues').disabled=!data.queues.length"));
 assert.ok(html.includes("el('zvCopyQueues').addEventListener('click',async()=>"));
 assert.ok(html.includes("await navigator.clipboard.writeText(value)"));
 assert.ok(!html.includes('Access-Token:'));
});

test('support metrics fail closed when approved extension mapping is absent',async()=>{
 const saved=scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS;
 delete scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS;
 try{const r=await invoke();assert.equal(r.code,503);}
 finally{scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS=saved;}
});
test('validated support extensions are scoped to the approved Support DID and ramals',async()=>{
 const saved=scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS;
 scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS='2000';
 try{
  const r=await invoke();
  assert.equal(r.code,200);
  assert.equal(r.body.support.configured,true);
  assert.equal(r.body.support.metrics.total,5);
  assert.equal(r.body.support.metrics.answered,2);
  assert.equal(r.body.support.metrics.tmaSeconds,85);
  assert.equal(r.body.summary.total,5);
  assert.equal(r.body.summary.outbound,1);
  assert.equal(r.body.summary.tmaSeconds,85);
  assert.equal(r.body.byExtension.length,1);
  assert.equal(r.body.byExtension[0].extension,'2000');
  assert.equal(JSON.stringify(r.body).includes('ZENVIA_SUPPORT_EXTENSION_IDS'),false);
 }finally{scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS=saved;}
});
test('invalid or duplicate extension configuration cannot mark support metrics as ready',async()=>{
 const saved=scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS;
 try{
  for(const id of ['2000,2000','2000,not-a-ramal','']){
   scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS=id;
   const r=await invoke();
   assert.equal(r.code,503);
  }
 }finally{scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS=saved;}
});
test('support missing call duration must not fabricate TMA',async()=>{
 const saved=scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS;
 scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS='2000';
 const old=inbound[0].duracao_falada_segundos;
 delete inbound[0].duracao_falada_segundos;
 try{
  const r=await invoke();
  assert.equal(r.body.support.metrics.tmaSeconds,115);
  assert.equal(r.body.support.metrics.talkSeconds,115);
  assert.equal(r.body.support.metrics.talkCoverageComplete,false);
  assert.equal(r.body.support.metrics.tmaMissingSamples,1);
 }finally{inbound[0].duracao_falada_segundos=old;scope.process.env.ZENVIA_SUPPORT_EXTENSION_IDS=saved;}
});

test('approved support numbers resolve to IDs in the configured queue without leaking private metadata',async()=>{
 scope.process.env.ZENVIA_SUPPORT_EXTENSION_NUMBERS='7614,7701';
 scope.process.env.ZENVIA_VOICE_QUEUE_ID='430';
 const old=extensionRows;
 extensionRows=[{id:2000,ramal:'7614',login:'private@company.com',webphone_key:'private-key'},
  {id:2001,ramal:'7701',bina:'+5511999999999'},{id:2002,ramal:'7777'}];
 try{
  const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
  assert.equal(r.body.supportDiscovery.complete,true);
  assert.deepEqual(JSON.parse(JSON.stringify(r.body.supportDiscovery.matches)),[
   {number:'7614',id:'2000',ambiguous:false},{number:'7701',id:'2001',ambiguous:false}]);
  const output=JSON.stringify(r.body);
  for(const privateValue of ['private@company.com','private-key','+5511999999999','7777'])
   assert.equal(output.includes(privateValue),false);
 }finally{extensionRows=old;delete scope.process.env.ZENVIA_SUPPORT_EXTENSION_NUMBERS;delete scope.process.env.ZENVIA_VOICE_QUEUE_ID;}
});

test('missing or ambiguous support numbers cannot complete discovery',async()=>{
 scope.process.env.ZENVIA_SUPPORT_EXTENSION_NUMBERS='7614,7701';
 scope.process.env.ZENVIA_VOICE_QUEUE_ID='430';
 const old=extensionRows;
 try{
  for(const rows of [[{id:2000,ramal:'7614'}],[{id:2000,ramal:'7614'},{id:2001,ramal:'7614'}]]){
   extensionRows=rows;
   const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
   assert.equal(r.body.supportDiscovery.complete,false);
   assert.equal(r.body.supportDiscovery.matches[1].id,null);
  }
  scope.process.env.ZENVIA_SUPPORT_EXTENSION_NUMBERS='7614,7614';
  const r=await invoke({start:'2026-11-10',end:'2026-11-11',check:'queues'});
  assert.equal(r.body.supportDiscovery,null);
 }finally{extensionRows=old;delete scope.process.env.ZENVIA_SUPPORT_EXTENSION_NUMBERS;delete scope.process.env.ZENVIA_VOICE_QUEUE_ID;}
});

test('person names replace raw extension IDs without exposing logins or phone credentials',async()=>{const r=await invoke();assert.equal(r.body.byExtension.find(p=>p.extension==='2000').name,'Bruno Oliveira');const output=JSON.stringify(r.body);for(const secret of ['bruno@example.invalid','private@example.invalid','never-return-key','+55111111111'])assert.equal(output.includes(secret),false);});
test('internal service authentication is read only and does not require a user session',async()=>{const r=await invoke(undefined,'Bearer fixture-service');assert.equal(r.code,200);assert.equal(calls.some(x=>x.url.pathname.endsWith('/auth/v1/user')),false);});

test('internal JWT must be confirmed by the project before voice reads',async()=>{const token='header.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.signature';const r=await invoke(undefined,'Bearer '+token);assert.equal(r.code,200);assert.equal(calls.some(x=>x.url.pathname.endsWith('/rest/v1/audit_users')&&x.url.searchParams.get('limit')==='0'),true);});
test('unverified internal claims cannot access voice data',async()=>{const token='header.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.forged';internalServiceAccepted=false;try{const r=await invoke(undefined,'Bearer '+token);assert.equal(r.code,401);assert.equal(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'),false);}finally{internalServiceAccepted=true;}});
