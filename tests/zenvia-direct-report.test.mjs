import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/audit-email-dispatch/zenvia-voice-report.ts',import.meta.url),'utf8'));
const {collectZenviaWindow}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const env=name=>({
 SUPABASE_URL:'https://project.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'service-fixture',
 ZENVIA_VOICE_ACCESS_TOKEN:'provider-fixture',ZENVIA_SUPPORT_EXTENSION_IDS:'2000',
 ZENVIA_VOICE_QUEUE_ID:'430'
}[name]||'');
const json=(body,status=200)=>({ok:status>=200&&status<300,status,json:async()=>body});

test('direct read-only report reconciles inbound, outbound, Support roster and queue wait metrics',async()=>{
 const calls=[];
 const http=async(input,options={})=>{
  const url=new URL(String(input));calls.push({url,options});
  if(url.hostname==='voice-api.zenvia.com'){
   assert.equal(options.method,'GET');assert.equal(options.headers['Access-Token'],'provider-fixture');
   if(url.pathname==='/chamada/relatorio')return json({sucesso:true,dados:{total:1,relatorio:[
    {id:1,data_criacao:'2026-11-10T10:00:00-03:00',ramal_id_origem:2000,
     destino:{status:'atendida',duracao_segundos:60,duracao_falada_segundos:45}}
   ]}});
   if(url.pathname==='/did/relatorio')return json({sucesso:true,dados:{total:1,relatorio:[
    {id:2,data_inicio:'2026-11-10T11:00:00-03:00',ramal_id:2000,status:'atendida',
     duracao_segundos:50,duracao_falada_segundos:35}
   ]}});
   if(url.pathname==='/fila/430/relatorio')return json({sucesso:true,dados:{total:1,relatorio:[
    {id:3,data_inicio:'2026-11-10T12:00:00-03:00',tempo_espera:60}
   ]}});
   if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[
    {id:2000,login:'bruno@example.invalid',nome:'Bruno Oliveira',webphone_key:'do-not-return'}
   ]}});
  }
  if(url.hostname==='project.supabase.co'&&url.pathname==='/rest/v1/audit_email_recipients')
   return json([{email:'bruno@example.invalid',name:'Bruno',collaborator_name:'Bruno Oliveira'}]);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',env,http);
 assert.equal(result.summary.total,2);assert.equal(result.summary.inbound,1);assert.equal(result.summary.outbound,1);
 assert.equal(result.summary.answered,2);assert.equal(result.summary.tmaSeconds,40);
 assert.equal(result.support.metrics.total,2);assert.equal(result.queue.calls,1);
 assert.equal(result.queue.waitSampleCount,1);assert.equal(result.summary.tmeSeconds,60);
 assert.equal(result.byExtension[0].name,'Bruno Oliveira');
 assert.ok(calls.some(x=>x.url.hostname==='voice-api.zenvia.com'&&x.url.pathname==='/did/relatorio'));
 assert.ok(calls.every(x=>x.url.hostname!=='centralauditoria.ddns.net'));
 const serialized=JSON.stringify(result);
 for(const secret of ['provider-fixture','service-fixture','webphone_key','do-not-return'])assert.equal(serialized.includes(secret),false);
});

test('invalid periods and missing server-side credentials fail before provider calls',async()=>{
 let calls=0;const http=async()=>{calls++;throw Error('should not be called');};
 await assert.rejects(()=>collectZenviaWindow('2026-11-11','2026-11-10',env,http));
 await assert.rejects(()=>collectZenviaWindow('2026-01-01','2026-02-01',env,http));
 await assert.rejects(()=>collectZenviaWindow('2026-11-10','2026-11-10',name=>name==='SUPABASE_URL'?'https://project.supabase.co':'',http));
 assert.equal(calls,0);
});

test('scheduled voice report no longer references the Vercel metrics route',()=>{
 const report=readFileSync(new URL('../supabase/functions/audit-email-dispatch/voice-chat-report.ts',import.meta.url),'utf8');
 const dispatcher=readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts',import.meta.url),'utf8');
 assert.ok(report.includes('collectZenviaWindow'));
 assert.ok(!report.includes('centralauditoria.ddns.net/api/audit-production-metrics'));
 assert.ok(dispatcher.includes('collectVoiceReport(from,to,E)'));
});
