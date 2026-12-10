import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const helper=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/audit-email-dispatch/zenvia-voice-report.ts',import.meta.url),'utf8'));
const report=readFileSync(new URL('../supabase/functions/audit-email-dispatch/voice-chat-report.ts',import.meta.url),'utf8')
 .replace(/^import \{createZenviaWindowCollector\} from ["']\.\/zenvia-voice-report\.ts["'];\s*/,'');
const code=helper+'\n'+stripTypeScriptTypes(report);
const {collectVoiceReport,composeVoiceChat,voiceReportEligible,supportVoicePeople}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

const stats=(overrides={})=>({total:3,inbound:2,outbound:1,answered:2,unanswered:1,inProgress:0,
 unclassified:0,talkSeconds:180,tmaSamples:2,tmaMissingSamples:0,...overrides});
const windowBody=(from,to,overrides={})=>({ok:true,from,to,summary:stats(),support:{metrics:stats()},
 queue:{configured:true,calls:2,waitSampleCount:2,waitTotalSeconds:100,tmeSeconds:50},
 byDay:[],byExtension:[{extension:'123',name:'Bruno',total:3,answered:2,unanswered:1,talkSeconds:180,...overrides}]});
const env=name=>({SUPABASE_URL:'https://project.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service',
 ZENVIA_VOICE_ACCESS_TOKEN:'synthetic-token'}[name]||'');

test('team and direction reports retain eligibility; individual and unauthorized reports do not gain global data',()=>{
 const allow=r=>r.allowed===true;
 assert.equal(voiceReportEligible({allowed:true,scope:'sector',sectors:['Suporte'],collaborator_names:['Bruno','Cesar']},allow),true);
 assert.equal(voiceReportEligible({allowed:true,scope:'management',sectors:['Suporte'],collaborator_names:['Bruno']},allow),true);
 for(const rec of [{scope:'sector',sectors:['Suporte'],collaborator_names:['Bruno'],allowed:true},
  {scope:'sector',sectors:['Produção'],allowed:true},{scope:'management',sectors:['Suporte'],allowed:false}])
  assert.equal(voiceReportEligible(rec,allow),false);
});

test('long periods use direct window aggregation in inclusive 31-day chunks',async()=>{
 const windows=[];
 const result=await collectVoiceReport('2026-10-01','2026-11-16',env,async(from,to)=>{
  windows.push([from,to]);return windowBody(from,to);
 });
 assert.deepEqual(windows,[['2026-10-01','2026-10-31'],['2026-11-01','2026-11-16']]);
 assert.equal(result.total,6);assert.equal(result.tmaSeconds,90);assert.equal(result.tmeSeconds,50);
 assert.equal(result.byExtension[0].name,'Bruno');
});

test('provider failures and invalid response windows block the combined report',async()=>{
 await assert.rejects(()=>collectVoiceReport('2026-11-13','2026-11-13',env,async()=>({ok:false})));
 await assert.rejects(()=>collectVoiceReport('2026-11-13','2026-11-13',env,async()=>windowBody('2026-11-12','2026-11-13')));
 await assert.rejects(()=>collectVoiceReport('2026-01-01','2027-02-01',env,async()=>{throw Error('must not run')}));
});

test('TMA keeps measured calls and labels missing coverage instead of imputing zero',async()=>{
 let count=0;
 const result=await collectVoiceReport('2026-10-01','2026-11-16',env,async(from,to)=>{
  count++;
  const summary=count===1?stats({tmaSamples:1,tmaMissingSamples:1,talkSeconds:120}):
   stats({tmaSamples:1,tmaMissingSamples:0,talkSeconds:60});
  return {...windowBody(from,to,{missingTalkSamples:count===1?1:0}),summary,support:{metrics:summary}};
 });
 assert.equal(count,2);assert.equal(result.answered,4);assert.equal(result.tmaSamples,2);
 assert.equal(result.tmaMissingSamples,1);assert.equal(result.tmaSeconds,90);
 assert.equal(result.talkSeconds,180);assert.equal(result.talkCoverageComplete,false);
 const report=composeVoiceChat(result,{metrics:{tickets:3},measuredChat:{},quality:[]});
 assert.ok(report.html.includes('parcial: 2/4 chamadas'));assert.ok(report.text.includes('subtotal'));
});

test('TME is weighted only by measured queue waits and preserves partial coverage',async()=>{
 let count=0;
 const result=await collectVoiceReport('2026-10-01','2026-11-16',env,async(from,to)=>{
  count++;
  return {...windowBody(from,to),queue:count===1?
   {configured:true,calls:4,waitSampleCount:3,waitTotalSeconds:90}:
   {configured:true,calls:2,waitSampleCount:2,waitTotalSeconds:120}};
 });
 assert.equal(result.tmeSeconds,42);assert.equal(result.queueWaitSamples,5);
 assert.equal(result.queueCalls,6);assert.equal(result.queueWaitMissingSamples,1);
 assert.equal(result.queueWaitCoverageComplete,false);
 const report=composeVoiceChat(result,{metrics:{tickets:1},measuredChat:{},quality:[]});
 assert.ok(report.html.includes('parcial: 5/6 chamadas'));
});

test('combined report escapes names, preserves chat KPIs and limits people to approved Support roster',()=>{
 const voice={...stats(),byExtension:[
  {extension:'1',name:'Rhyan Massayoshi',total:19,answered:15,unanswered:4},
  {extension:'2',name:'Bruno <Oliveira>',total:16,answered:13,unanswered:3},
  {extension:'3',name:'Kassio Rodrigues',total:4,answered:3,unanswered:1},
  {extension:'4',name:'Alan Reis',total:9,answered:6,unanswered:3}
 ]};
 const result=composeVoiceChat(voice,{metrics:{tickets:4},measuredChat:{tmaSeconds:30,tmeSeconds:5},
  quality:[{channel:'voz',total:2,csatPositive:1},{channel:'chat',total:3,csatPositive:2}]},['Bruno O.','Rhyan M.']);
 assert.equal(result.packet.chatMetrics.tickets,4);assert.equal(result.packet.quality.chat.positive,2);
 assert.ok(result.html.includes('Bruno &lt;Oliveira&gt;'));assert.ok(!result.html.includes('<Oliveira>'));
 assert.ok(!result.html.includes('Kassio Rodrigues'));assert.ok(!result.html.includes('Alan Reis'));
 assert.equal(result.packet.total,3);assert.equal(result.packet.byExtension.length,2);
});

test('missing Support roster fails closed for individual voice rows',()=>{
 const result=composeVoiceChat({...stats(),byExtension:[{extension:'1',name:'Kassio Rodrigues',total:2,answered:2}]},
  {metrics:{},measuredChat:{},quality:[]});
 assert.deepEqual(result.packet.byExtension,[]);assert.ok(!result.html.includes('Kassio Rodrigues'));
});


test('aggregate retains every configured Support extension instead of truncating to 30 rows',async()=>{
 const rows=Array.from({length:35},(_,i)=>({
  extension:String(1000+i),name:'Agente '+i,total:2,answered:2,unanswered:0,
  talkSeconds:60,missingTalkSamples:0
 }));
 const result=await collectVoiceReport('2026-11-10','2026-11-10',env,async(from,to)=>({
  ...windowBody(from,to),byExtension:rows
 }));
 assert.equal(result.byExtension.length,35);
 assert.ok(result.byExtension.some(person=>person.extension==='1034'));
});


test('ambiguous Support surname initials never assign one extension to multiple people',()=>{
 const ambiguous=supportVoicePeople(
  [{extension:'1',name:'Bruno Oliveira',total:4,answered:3,unanswered:1}],
  ['Bruno O.','Bruno Osório']
 );
 assert.deepEqual(ambiguous,[]);
 const duplicated=supportVoicePeople(
  [{extension:'1',name:'Bruno Oliveira',total:4,answered:3,unanswered:1}],
  ['Bruno O.','Bruno O.']
 );
 assert.equal(duplicated.length,1);
 const exact=supportVoicePeople(
  [{extension:'2',name:'Bruno Osório',total:2,answered:2,unanswered:0}],
  ['Bruno O.','Bruno Osório']
 );
 assert.equal(exact.length,1);
 assert.equal(exact[0].extension,'2');
});


test('report aggregation carries the approved Support roster between windows without exposing it in display rows',async()=>{
 const result=await collectVoiceReport('2026-11-01','2026-12-02',env,async(from,to)=>({
  ...windowBody(from,to),supportRoster:['Bruno Oliveira','Carla Nunes']
 }));
 assert.deepEqual(result.approvedSupportRoster,['Bruno Oliveira','Carla Nunes']);
});

test('chat time metrics skipped by volume limit are explicitly labeled unavailable',()=>{
 const result=composeVoiceChat(stats(),{
  metrics:{tickets:900},measuredChat:{tmaSeconds:null,tmeSeconds:null,tmaSamples:0,tmeSamples:0,coverage:'volume_limit'},
  quality:[],qualityAvailable:false
 },['Bruno Oliveira']);
 assert.ok(result.text.includes('limite seguro de volume'));
 assert.ok(result.text.includes('CSAT Voz/Chat indisponível'));
 assert.equal(result.packet.qualityAvailable,false);
 assert.equal(result.packet.chatMetrics.tmaSeconds,null);
 assert.equal(result.packet.chatMetrics.tmeSeconds,null);
});
