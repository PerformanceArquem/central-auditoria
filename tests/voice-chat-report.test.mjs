import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import './audit-alert-pause-registry.test.mjs';

const source=readFileSync(new URL('../supabase/functions/audit-email-dispatch/voice-chat-report.ts',import.meta.url),'utf8');
const code=stripTypeScriptTypes(source);
const dispatcherSource=readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts',import.meta.url),'utf8');
const {collectVoiceReport,composeVoiceChat,voiceReportEligible,fetchZenviaPages}=await import(
 'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
);
const config={
 token:'synthetic-zenvia-token',
 supabaseUrl:'https://project.supabase.co',
 serviceKey:'synthetic-supabase-service-role',
 queueId:'123',
 supportExtensionIds:'101,102'
};
const response=(body,status=200)=>({ok:status>=200&&status<300,status,json:async()=>body});
const directory=[
 {id:'101',login:'bruno@arquem.example',nome:'Bruno Oliveira'},
 {id:'102',login:'cesar@arquem.example',nome:'Cesar Almeida'}
];
const recipients=[
 {email:'bruno@arquem.example',name:'Bruno Oliveira',collaborator_name:'Bruno O.'},
 {email:'cesar@arquem.example',name:'Cesar Almeida',collaborator_name:'Cesar A.'}
];

function makeHttp({partial=false,noQueueTimes=false}={}){
 const calls=[];
 const http=async(input,options={})=>{
  const url=new URL(input);calls.push({url,options});
  if(url.hostname==='voice-api.zenvia.com'){
   assert.equal(options.method,'GET');
   assert.equal(options.headers['Access-Token'],config.token);
   assert.equal(options.redirect,'error');
   assert.ok(options.signal);
   if(url.pathname==='/ramal/relatorio')return response({sucesso:true,dados:{relatorio:directory}});
   const from=url.searchParams.get('data_inicio');
   const date=from+'T10:00:00Z';
   let rows=[];
   if(url.pathname==='/chamada/relatorio'){
    const destination={status:'atendida',duracao_segundos:100};
    if(!partial)destination.duracao_falada_segundos=80;
    rows=[{id:'out-'+from,data_inicio:date,ramal_id_origem:'101',destino:destination}];
   }else if(url.pathname==='/did/relatorio'){
    rows=[
     {id:'in-ok-'+from,data_inicio:date,ramal_id:'102',status:'atendida',
      duracao_segundos:90,duracao_falada:'00:02:00'},
     {id:'in-missed-'+from,data_inicio:date,ramal_id:'102',status:'sem resposta',duracao_segundos:0}
    ];
   }else if(url.pathname==='/fila/123/relatorio'){
    rows=[
     {id:'queue-1-'+from,data_inicio:date,tempo_espera:noQueueTimes?null:partial?null:40},
     {id:'queue-2-'+from,data_inicio:date,tempo_espera:noQueueTimes?null:60}
    ];
   }else{
    throw new Error('Unexpected Zenvia route: '+url.pathname);
   }
   return response({sucesso:true,dados:{relatorio:rows,total:rows.length}});
  }
  if(url.hostname==='project.supabase.co'){
   assert.equal(options.method,'GET');
   assert.equal(options.headers.apikey,config.serviceKey);
   assert.equal(options.headers.Authorization,'Bearer '+config.serviceKey);
   assert.equal(options.redirect,'error');
   assert.equal(url.pathname,'/rest/v1/audit_email_recipients');
   return response(recipients);
  }
  throw new Error('Unexpected host: '+url.hostname);
 };
 return {http,calls};
}

test('team and management reports keep eligibility; individual and unauthorized reports stay excluded',()=>{
 const allow=record=>record.allowed===true;
 assert.equal(voiceReportEligible({allowed:true,scope:'sector',sectors:['Suporte'],collaborator_names:['Bruno','Cesar']},allow),true);
 assert.equal(voiceReportEligible({allowed:true,scope:'management',sectors:['Suporte'],collaborator_names:['Bruno']},allow),true);
 for(const record of [
  {scope:'sector',sectors:['Suporte'],collaborator_names:['Bruno'],allowed:true},
  {scope:'sector',sectors:['Produção'],allowed:true},
  {scope:'management',sectors:['Suporte'],allowed:false}
 ])assert.equal(voiceReportEligible(record,allow),false);
});

test('long periods use direct Zenvia API in windows of at most 31 days and weighted measured metrics',async()=>{
 const {http,calls}=makeHttp();
 const result=await collectVoiceReport('2026-10-01','2026-11-16',config,http);
 const providerCalls=calls.filter(call=>call.url.hostname==='voice-api.zenvia.com');
 const reportCalls=providerCalls.filter(call=>call.url.pathname!=='/ramal/relatorio');
 assert.equal(calls.some(call=>call.url.hostname==='centralauditoria.ddns.net'),false);
 assert.equal(providerCalls.filter(call=>call.url.pathname==='/ramal/relatorio').length,1);
 assert.equal(reportCalls.length,6);
 const firstWindow=reportCalls.filter(call=>call.url.searchParams.get('data_inicio')==='2026-10-01');
 const secondWindow=reportCalls.filter(call=>call.url.searchParams.get('data_inicio')==='2026-11-01');
 assert.equal(firstWindow.length,3);
 assert.equal(secondWindow.length,3);
 for(const call of reportCalls){
  const from=call.url.searchParams.get('data_inicio');
  const to=call.url.searchParams.get('data_fim');
  assert.ok(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z')<=30*86400000);
 }
 assert.equal(result.total,6);
 assert.equal(result.inbound,4);
 assert.equal(result.outbound,2);
 assert.equal(result.answered,4);
 assert.equal(result.unanswered,2);
 assert.equal(result.tmaSamples,4);
 assert.equal(result.tmaSeconds,100); // 400s / 4 attended calls with measured talk time
 assert.equal(result.tmeSeconds,50); // 200s / 4 observed queue waits
 assert.equal(result.queueCalls,4);
 assert.equal(result.queueWaitSamples,4);
 assert.equal(result.byExtension.find(person=>person.extension==='101').total,2);
 assert.equal(result.byExtension.find(person=>person.extension==='102').total,4);
 assert.equal(result.byExtension.find(person=>person.extension==='101').name,'Bruno Oliveira');
 assert.equal(result.supportMetrics.total,6);
});

test('provider credentials and Supabase service role are sent only to their intended hosts',async()=>{
 const {http,calls}=makeHttp();
 await collectVoiceReport('2026-11-13','2026-11-13',config,http);
 for(const {url,options} of calls){
  if(url.hostname==='voice-api.zenvia.com'){
   assert.equal(options.headers['Access-Token'],config.token);
   assert.equal(options.headers.Authorization,undefined);
   assert.equal(options.headers.apikey,undefined);
  }else if(url.hostname==='project.supabase.co'){
   assert.equal(options.headers['Access-Token'],undefined);
   assert.equal(options.headers.Authorization,'Bearer '+config.serviceKey);
  }else assert.fail('Unapproved destination host');
 }
});

test('missing Zenvia token blocks the combined report before any network call',async()=>{
 let calls=0;
 await assert.rejects(
  ()=>collectVoiceReport('2026-11-13','2026-11-13',{...config,token:''},async()=>{calls++;throw Error('network should not be reached');}),
  /Credencial Zenvia/
 );
 assert.equal(calls,0);
});

test('failed or incomplete provider pages block the report instead of producing partial totals',async()=>{
 await assert.rejects(
  ()=>collectVoiceReport('2026-11-13','2026-11-13',config,async()=>response({sucesso:false},502)),
  /Métricas de voz indisponíveis/
 );
 let page=0;
 await assert.rejects(()=>fetchZenviaPages('/did/relatorio','2026-11-13','2026-11-13',config.token,async()=>{
  page++;
  return response({sucesso:true,dados:{relatorio:[],total:201}});
 }),/Paginação incompleta/);
 assert.equal(page,1);
});

test('partial TMA and TME retain only measured values and never turn missing data into zero',async()=>{
 const {http}=makeHttp({partial:true});
 const result=await collectVoiceReport('2026-11-13','2026-11-13',config,http);
 assert.equal(result.answered,2);
 assert.equal(result.tmaSamples,1);
 assert.equal(result.tmaMissingSamples,1);
 assert.equal(result.talkSeconds,120);
 assert.equal(result.tmaSeconds,120);
 assert.equal(result.talkCoverageComplete,false);
 assert.equal(result.queueCalls,2);
 assert.equal(result.queueWaitSamples,1);
 assert.equal(result.queueWaitMissingSamples,1);
 assert.equal(result.tmeSeconds,60);
 assert.equal(result.queueWaitCoverageComplete,false);
 const report=composeVoiceChat(result,{metrics:{tickets:3},measuredChat:{},quality:[]});
 assert.ok(report.html.includes('parcial: 1/2 chamadas'));
 assert.ok(report.html.includes('parcial: 1/2 chamadas'));
 assert.ok(report.text.includes('subtotal'));
 assert.ok(report.text.includes('TME da fila é PARCIAL'));
});

test('no queue wait measurements remain unavailable and never become zero',async()=>{
 const {http}=makeHttp({noQueueTimes:true});
 const result=await collectVoiceReport('2026-11-17','2026-11-17',config,http);
 assert.equal(result.tmeSeconds,null);
 assert.equal(result.queueWaitSamples,0);
 assert.equal(result.queueCalls,2);
});

test('combined report keeps chat metrics, CSAT channels and escapes collaborator names',()=>{
 const voice={
  total:3,inbound:2,outbound:1,answered:2,unanswered:1,tmaSeconds:90,tmeSeconds:null,
  byExtension:[{extension:'123',name:'Bruno <Oliveira>',total:3,answered:2}]
 };
 const result=composeVoiceChat(voice,{
  metrics:{tickets:4},measuredChat:{tmaSeconds:30,tmeSeconds:5},
  quality:[{channel:'voz',total:2,csatPositive:1},{channel:'chat',total:3,csatPositive:2}]
 },['Bruno O.']);
 assert.equal(result.packet.chatMetrics.tickets,4);
 assert.equal(result.packet.quality.chat.positive,2);
 assert.ok(result.html.includes('Bruno &lt;Oliveira&gt;'));
 assert.ok(!result.html.includes('<Oliveira>'));
 assert.ok(result.text.includes('Indisponível'));
 assert.ok(result.text.includes('30s'));
});

test('authorized Support staff only are shown; manager and other departments are excluded',()=>{
 const people=[
  {extension:'1',name:'Rhyan Massayoshi',total:19,answered:15,unanswered:4},
  {extension:'2',name:'Bruno Oliveira',total:16,answered:13},
  {extension:'3',name:'Vitor Nascimento',total:10,answered:7},
  {extension:'4',name:'Guilherme Henrique',total:8,answered:3},
  {extension:'5',name:'Cleverson Teixeira',total:5,answered:5,unanswered:0},
  {extension:'6',name:'Kassio Rodrigues',total:4,answered:3},
  {extension:'7',name:'Alan Reis',total:9,answered:6},
  {extension:'8',name:'Davi Vinicius',total:6,answered:6},
  {extension:'9',name:'Guilherme Bonato',total:3,answered:3},
  {extension:'10',name:'Laís Lot',total:3,answered:0}
 ];
 const roster=['Bruno O.','Cesar A.','Cleverson T.','Guilherme H.','Rhyan M.','Venicio D.','Vitor N.','Kassio Nascimento'];
 const voice={total:83,inbound:83,outbound:0,answered:61,unanswered:22,tmaSeconds:120,tmeSeconds:null,byExtension:people};
 const result=composeVoiceChat(voice,{metrics:{tickets:1},measuredChat:{},quality:[]},roster);
 assert.deepEqual(result.packet.byExtension.map(person=>person.name),[
  'Rhyan Massayoshi','Bruno Oliveira','Vitor Nascimento','Guilherme Henrique','Cleverson Teixeira'
 ]);
 for(const other of ['Kassio Rodrigues','Alan Reis','Davi Vinicius','Guilherme Bonato','Laís Lot'])
  assert.ok(!result.html.includes(other),other+' incorrectly included');
 assert.ok(result.html.includes('Bruno Oliveira'));
 assert.ok(result.html.includes('<th>Não atendidas</th>'));
 assert.equal(result.packet.total,83);
 assert.equal(result.packet.personScope,'Somente colaboradores do Suporte, excluindo Kassio');
});

test('Support distribution fails closed when the approved roster is missing',()=>{
 const voice={total:2,inbound:2,outbound:0,answered:2,unanswered:0,tmaSeconds:60,
  byExtension:[{extension:'1',name:'Kassio Rodrigues',total:2,answered:2}]};
 const result=composeVoiceChat(voice,{metrics:{},measuredChat:{},quality:[]});
 assert.deepEqual(result.packet.byExtension,[]);
 assert.ok(!result.html.includes('Kassio Rodrigues'));
});

test('the reporting collector no longer calls the Vercel DDNS route',()=>{
 assert.doesNotMatch(source,/centralauditoria\.ddns\.net\/api\/audit-production-metrics/);
 assert.match(source,/https:\/\/voice-api\.zenvia\.com/);
 assert.match(dispatcherSource,/ZENVIA_VOICE_QUEUE_ID/);
});
