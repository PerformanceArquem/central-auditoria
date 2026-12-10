import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/audit-email-dispatch/zenvia-voice-report.ts',import.meta.url),'utf8'));
const {collectZenviaWindow,createZenviaWindowCollector}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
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
   return json([{email:'bruno@example.invalid',name:'Bruno',collaborator_name:'Bruno Oliveira',sector:'Suporte',active:true}]);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',env,http);
 assert.equal(result.summary.total,2);assert.equal(result.summary.inbound,1);assert.equal(result.summary.outbound,1);
 assert.equal(result.summary.answered,2);assert.equal(result.summary.tmaSeconds,40);
 assert.equal(result.support.metrics.total,2);assert.equal(result.queue.calls,1);
 assert.equal(result.queue.waitSampleCount,1);assert.equal(result.summary.tmeSeconds,60);
 assert.equal(result.byExtension[0].name,'Bruno Oliveira');
 const directoryCall=calls.find(x=>x.url.pathname==='/ramal/relatorio');
 assert.ok(directoryCall);
 assert.equal(directoryCall.url.searchParams.get('data_inicio'),'2000-01-01');
 assert.match(directoryCall.url.searchParams.get('data_fim')||'',/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(directoryCall.url.searchParams.get('posicao'),'0');
 assert.equal(directoryCall.url.searchParams.get('limite'),'200');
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
 assert.ok(report.includes('createZenviaWindowCollector'));
 assert.ok(!report.includes('centralauditoria.ddns.net/api/audit-production-metrics'));
 assert.ok(dispatcher.includes('collectVoiceReport(from,to,E)'));
});


test('pagination is complete, bounded and requests the next offset when the provider reports more rows',async()=>{
 const offsets=[];
 const http=async(input,options={})=>{
  const url=new URL(String(input));
  assert.equal(options.method,'GET');
  if(url.hostname!=='voice-api.zenvia.com') {
   if(url.pathname==='/rest/v1/audit_email_recipients')return json([]);
   throw Error('Unexpected host '+url.hostname);
  }
  if(url.pathname==='/chamada/relatorio'){
   const offset=Number(url.searchParams.get('posicao'));offsets.push(offset);
   const rows=offset===0?Array.from({length:200},(_,i)=>({
    id:i+1,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:2000,
    destino:{status:'atendida',duracao_falada_segundos:10}
   })):[{id:201,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:2000,
    destino:{status:'atendida',duracao_falada_segundos:20}}];
   return json({sucesso:true,dados:{total:201,relatorio:rows}});
  }
  if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
   return json({sucesso:true,dados:{total:0,relatorio:[]}});
  if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[]}});
  throw Error('Unexpected path '+url.pathname);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',env,http);
 assert.deepEqual(offsets,[0,200]);
 assert.equal(result.summary.total,201);
 assert.equal(result.summary.tmaSamples,201);
 assert.equal(result.summary.tmaSeconds,10);
});

test('invalid pagination totals and empty pages with remaining rows fail closed',async()=>{
 const invalidTotal=async(input)=>{
  const url=new URL(String(input));
  if(url.pathname==='/chamada/relatorio')
   return json({sucesso:true,dados:{total:999999,relatorio:[]}});
  if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
   return json({sucesso:true,dados:{total:0,relatorio:[]}});
  if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[]}});
  if(url.hostname==='project.supabase.co')return json([]);
  throw Error('Unexpected request '+url.href);
 };
 await assert.rejects(()=>collectZenviaWindow('2026-11-10','2026-11-10',env,invalidTotal),/Total inválido/);

 const incomplete=async(input)=>{
  const url=new URL(String(input));
  if(url.pathname==='/chamada/relatorio')
   return json({sucesso:true,dados:{total:2,relatorio:[]}});
  if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
   return json({sucesso:true,dados:{total:0,relatorio:[]}});
  if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[]}});
  if(url.hostname==='project.supabase.co')return json([]);
  throw Error('Unexpected request '+url.href);
 };
 await assert.rejects(()=>collectZenviaWindow('2026-11-10','2026-11-10',env,incomplete),/Paginação Zenvia incompleta/);
});

test('missing queue configuration never fabricates TME and roster lookup failure does not leak secrets',async()=>{
 const noQueue=name=>name==='ZENVIA_VOICE_QUEUE_ID'?'':env(name);
 const http=async(input,options={})=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   if(url.pathname==='/chamada/relatorio'||url.pathname==='/did/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio')throw Error('directory unavailable');
  }
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',noQueue,http);
 assert.equal(result.queue.configured,false);
 assert.equal(result.queue.tmeSeconds,null);
 assert.equal(result.summary.tmeSeconds,undefined);
 assert.deepEqual(result.byExtension,[]);
 assert.equal(JSON.stringify(result).includes('provider-fixture'),false);
});


test('ramal directory uses required date filters and continues pagination without a total field',async()=>{
 const supportEnv=name=>name==='ZENVIA_SUPPORT_EXTENSION_IDS'?'2200':env(name);
 const directoryOffsets=[];
 const http=async(input,options={})=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   assert.equal(options.method,'GET');
   if(url.pathname==='/chamada/relatorio')return json({sucesso:true,dados:{total:1,relatorio:[
    {id:91,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:2200,
     destino:{status:'atendida',duracao_falada_segundos:30}}
   ]}});
   if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio'){
    assert.equal(url.searchParams.get('data_inicio'),'2000-01-01');
    assert.match(url.searchParams.get('data_fim')||'',/^\d{4}-\d{2}-\d{2}$/);
    assert.equal(url.searchParams.get('limite'),'200');
    const offset=Number(url.searchParams.get('posicao'));directoryOffsets.push(offset);
    if(offset===0)return json({sucesso:true,dados:{relatorio:Array.from({length:200},(_,i)=>({
      id:1000+i,login:'ramal'+i+'@example.invalid'
    }))}});
    return json({sucesso:true,dados:{relatorio:[{id:2200,login:'ultima.pessoa@example.invalid'}]}});
   }
  }
  if(url.hostname==='project.supabase.co'&&url.pathname==='/rest/v1/audit_email_recipients')
   return json([{email:'ultima.pessoa@example.invalid',collaborator_name:'Pessoa da Última Página',sector:'Suporte',active:true}]);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',supportEnv,http);
 assert.deepEqual(directoryOffsets,[0,200]);
 assert.equal(result.byExtension[0].name,'Pessoa da Última Página');
});


test('provider throttling and API-level errors block the report instead of returning partial totals',async()=>{
 const throttled=async(input)=>{
  const url=new URL(String(input));
  if(url.pathname==='/chamada/relatorio')return json({message:'rate limit'},429);
  if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
   return json({sucesso:true,dados:{total:0,relatorio:[]}});
  throw Error('Unexpected request '+url.href);
 };
 await assert.rejects(()=>collectZenviaWindow('2026-11-10','2026-11-10',env,throttled),/HTTP 429/);

 const rejected=async(input)=>{
  const url=new URL(String(input));
  if(url.pathname==='/chamada/relatorio')
   return json({sucesso:false,motivo:403,mensagem:'sem permissão',dados:{relatorio:[]}});
  if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
   return json({sucesso:true,dados:{total:0,relatorio:[]}});
  throw Error('Unexpected request '+url.href);
 };
 await assert.rejects(()=>collectZenviaWindow('2026-11-10','2026-11-10',env,rejected),/Formato de relatório Zenvia não reconhecido/);
});

test('recipient directory failure keeps a sanitized extension-login fallback name',async()=>{
 const supportEnv=name=>name==='ZENVIA_SUPPORT_EXTENSION_IDS'?'2222':env(name);
 const http=async(input)=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   if(url.pathname==='/chamada/relatorio')return json({sucesso:true,dados:{total:1,relatorio:[
    {id:92,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:2222,
     destino:{status:'atendida',duracao_falada_segundos:30}}
   ]}});
   if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio')
    return json({sucesso:true,dados:{relatorio:[{id:2222,login:'ana.suporte@example.invalid'}]}});
  }
  if(url.hostname==='project.supabase.co')return json({message:'unavailable'},503);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',supportEnv,http);
 assert.equal(result.byExtension[0].name,'Ana Suporte');
 assert.ok(!JSON.stringify(result).includes('provider-fixture'));
});


test('chamada report accepts documented response without total and stops at the short page',async()=>{
 let outboundRequests=0;
 const http=async(input,options={})=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   assert.equal(options.method,'GET');
   if(url.pathname==='/chamada/relatorio'){
    outboundRequests++;
    assert.equal(url.searchParams.get('limite'),'200');
    return json({sucesso:true,dados:{relatorio:[{
     id:301,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:2000,
     destino:{status:'atendida',duracao_falada_segundos:25}
    }]}});
   }
   if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[]}});
  }
  if(url.hostname==='project.supabase.co')return json([]);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',env,http);
 assert.equal(outboundRequests,1);
 assert.equal(result.summary.outbound,1);
 assert.equal(result.summary.answered,1);
 assert.equal(result.summary.tmaSeconds,25);
});

test('chamada report without total probes the next offset after a full page',async()=>{
 const offsets=[];
 const http=async(input)=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   if(url.pathname==='/chamada/relatorio'){
    const offset=Number(url.searchParams.get('posicao'));offsets.push(offset);
    const relatorio=offset===0?Array.from({length:200},(_,i)=>({
     id:i+500,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:2000,
     destino:{status:'atendida',duracao_falada_segundos:10}
    })):[];
    return json({sucesso:true,dados:{relatorio}});
   }
   if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio')return json({sucesso:true,dados:{relatorio:[]}});
  }
  if(url.hostname==='project.supabase.co')return json([]);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',env,http);
 assert.deepEqual(offsets,[0,200]);
 assert.equal(result.summary.outbound,200);
 assert.equal(result.summary.tmaSamples,200);
});


test('individual voice rows retain low-volume Support extensions without exposing other departments',async()=>{
 const configured=name=>name==='ZENVIA_SUPPORT_EXTENSION_IDS'?'3100':env(name);
 const outbound=Array.from({length:101},(_,i)=>({
  id:9000+i,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:3000+i,
  destino:{status:'atendida',duracao_falada_segundos:20}
 }));
 const http=async(input)=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   if(url.pathname==='/chamada/relatorio')
    return json({sucesso:true,dados:{total:101,relatorio:outbound}});
   if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio')
    return json({sucesso:true,dados:{relatorio:[{id:3100,login:'agente.suporte@example.invalid'}]}});
  }
  if(url.hostname==='project.supabase.co'&&url.pathname==='/rest/v1/audit_email_recipients')
   return json([{email:'agente.suporte@example.invalid',collaborator_name:'Agente Suporte',sector:'Suporte',active:true}]);
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',configured,http);
 assert.equal(result.byExtension.length,1);
 assert.equal(result.byExtension[0].extension,'3100');
 assert.equal(result.byExtension[0].name,'Agente Suporte');
 assert.equal(result.support.metrics.total,1);
});


test('Zenvia ramal login maps only by exact normalized name in the active Support roster',async()=>{
 const supportEnv=name=>name==='ZENVIA_SUPPORT_EXTENSION_IDS'?'4100':env(name);
 const http=async(input)=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   if(url.pathname==='/chamada/relatorio')return json({sucesso:true,dados:{total:1,relatorio:[
    {id:410,data_criacao:'2026-11-10T10:00:00Z',ramal_id_origem:4100,
     destino:{status:'atendida',duracao_falada_segundos:30}}
   ]}});
   if(url.pathname==='/did/relatorio'||url.pathname==='/fila/430/relatorio')
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   if(url.pathname==='/ramal/relatorio')
    return json({sucesso:true,dados:{relatorio:[{id:4100,login:'bruno.oliveira@example.invalid'}]}});
  }
  if(url.hostname==='project.supabase.co'&&url.pathname==='/rest/v1/audit_email_recipients'){
   assert.equal(url.searchParams.get('sector'),'eq.Suporte');
   assert.equal(url.searchParams.get('active'),'eq.true');
   return json([{
    email:'gestao.suporte@example.invalid',sector:'Suporte',active:true,
    collaborator_names:['Bruno Oliveira','Carla Nunes']
   }]);
  }
  throw Error('Unexpected request '+url.href);
 };
 const result=await collectZenviaWindow('2026-11-10','2026-11-10',supportEnv,http);
 assert.equal(result.byExtension.length,1);
 assert.equal(result.byExtension[0].name,'Bruno Oliveira');
 assert.equal(result.support.metrics.total,1);
});


test('report-scoped collector reads Support directory once across multiple 31-day windows',async()=>{
 let directoryRequests=0,recipientRequests=0,reportRequests=0;
 const http=async(input,options={})=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   assert.equal(options.method,'GET');
   if(url.pathname==='/ramal/relatorio'){
    directoryRequests++;
    assert.equal(url.searchParams.get('limite'),'200');
    return json({sucesso:true,dados:{relatorio:[{id:2000,login:'bruno.oliveira@example.invalid',nome:'Bruno Oliveira'}]}});
   }
   if(['/chamada/relatorio','/did/relatorio','/fila/430/relatorio'].includes(url.pathname)){
    reportRequests++;
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
   }
  }
  if(url.hostname==='project.supabase.co'&&url.pathname==='/rest/v1/audit_email_recipients'){
   recipientRequests++;
   assert.equal(url.searchParams.get('limit'),'50');
   assert.equal(url.searchParams.get('sector'),'eq.Suporte');
   assert.equal(url.searchParams.get('active'),'eq.true');
   return json([{email:'bruno@example.invalid',collaborator_name:'Bruno Oliveira',
    collaborator_names:['Bruno Oliveira'],sector:'Suporte',active:true}]);
  }
  throw Error('Unexpected request '+url.href);
 };
 const collector=createZenviaWindowCollector(env,http);
 const first=await collector('2026-10-01','2026-10-31').then(async()=>collector('2026-11-01','2026-11-16'));
 assert.equal(first.summary.total,0);
 assert.deepEqual(first.supportRoster,['Bruno Oliveira']);
 assert.equal(directoryRequests,1);
 assert.equal(recipientRequests,1);
 assert.equal(reportRequests,6);
});

test('without a configured Support roster, collector skips Supabase recipient and ramal directory reads',async()=>{
 const noRoster=name=>name==='ZENVIA_SUPPORT_EXTENSION_IDS'?'':env(name);
 let supabaseReads=0,directoryReads=0;
 const http=async(input)=>{
  const url=new URL(String(input));
  if(url.hostname==='voice-api.zenvia.com'){
   if(url.pathname==='/ramal/relatorio'){directoryReads++;throw Error('must not load ramal directory');}
   if(['/chamada/relatorio','/did/relatorio','/fila/430/relatorio'].includes(url.pathname))
    return json({sucesso:true,dados:{total:0,relatorio:[]}});
  }
  if(url.hostname==='project.supabase.co'){supabaseReads++;throw Error('must not read Supabase roster');}
  throw Error('Unexpected request '+url.href);
 };
 const collector=createZenviaWindowCollector(noRoster,http);
 const result=await collector('2026-11-10','2026-11-10');
 assert.equal(result.summary.total,0);
 assert.equal(result.support.metrics,null);
 assert.deepEqual(result.byExtension,[]);
 assert.equal(directoryReads,0);
 assert.equal(supabaseReads,0);
});


test('voice/chat report applies explicit Supabase row budgets and avoids a second recipient roster query',()=>{
 const dispatcher=readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts',import.meta.url),'utf8');
 const qualityStart=dispatcher.indexOf('async function supportQualityMetrics(');
 const qualityEnd=dispatcher.indexOf('function supportRatingCache()',qualityStart);
 const quality=dispatcher.slice(qualityStart,qualityEnd);
 const voiceStart=dispatcher.indexOf('async function voiceChatSection(');
 const voiceEnd=dispatcher.indexOf('async function voiceChatPreview',voiceStart);
 const voiceSection=dispatcher.slice(voiceStart,voiceEnd);
 assert.ok(quality.includes('SUPPORT_QUALITY_ROW_LIMIT = 2500'));
 assert.ok(quality.includes('MAX_CHAT_TIME_TICKETS = 300'));
 assert.ok(quality.includes(', 1000)'));
 assert.ok(!quality.includes('holidays()'));
 assert.ok(!voiceSection.includes("list('audit_email_recipients'"));
 assert.ok(voiceSection.includes('voice.approvedSupportRoster'));
});
