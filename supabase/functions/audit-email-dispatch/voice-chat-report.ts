import {createZenviaWindowCollector} from "./zenvia-voice-report.ts";
type Row=Record<string,any>;
const next=(day:string,n:number)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const duration=(n:unknown)=>n==null?'Indisponível':Math.floor(Number(n)/60)+'m '+String(Math.round(Number(n))%60).padStart(2,'0')+'s';
export function voiceReportEligible(rec:Row,canReceiveCsat:(rec:Row)=>boolean){
 const sectors=(Array.isArray(rec.sectors)&&rec.sectors.length?rec.sectors:[rec.sector]).map((s:unknown)=>String(s||'').toLowerCase());
 const individual=rec.scope!=='management'&&(!!rec.collaborator_name||(Array.isArray(rec.collaborator_names)&&rec.collaborator_names.length===1));
 return !individual&&canReceiveCsat(rec)&&sectors.includes('suporte');
}
export async function collectVoiceReport(from:string,to:string,env:(name:string)=>string,windowFetcher?:(start:string,end:string)=>Promise<Row>){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||next(from,370)<to)throw Error('Período de voz inválido');
 const fetchWindow=windowFetcher??createZenviaWindowCollector(env);
 const sum:Row={total:0,inbound:0,outbound:0,answered:0,unanswered:0,inProgress:0,unclassified:0,talkSeconds:0,tmaSamples:0,tmaMissingSamples:0};
 const support:Row={...sum};const days:Row[]=[],people=new Map<string,Row>(),supportRoster=new Set<string>();let queueCalls=0,waitSamples=0,weightedWait=0,queueReady=true,supportReady=true;
 for(let start=from;start<=to;start=next(start,31)){
  const end=next(start,30)<to?next(start,30):to;
  const body=await fetchWindow(start,end);
  if(body.ok!==true||body.from!==start||body.to!==end)throw Error('Período de voz divergente');
  for(const name of Array.isArray(body.supportRoster)?body.supportRoster:[]){if(typeof name==='string'&&name.trim())supportRoster.add(name.trim());}
  for(const [target,source]of [[sum,body.summary],[support,body.support?.metrics]]){
   if(!source){if(target===support){supportReady=false;continue;}throw Error('Resumo de voz ausente');}
   for(const key of ['total','inbound','outbound','answered','unanswered','inProgress','unclassified','tmaSamples','tmaMissingSamples']){
    const n=Number(source[key]);if(!Number.isInteger(n)||n<0)throw Error('Indicador de voz inválido');target[key]+=n;
   }
   if(source.talkSeconds!=null)target.talkSeconds+=Number(source.talkSeconds);
  }
  if(!body.queue?.configured||body.queue.calls==null)queueReady=false;
  queueCalls+=Number(body.queue?.calls||0);waitSamples+=Number(body.queue?.waitSampleCount||0);
  weightedWait+=Number(body.queue?.waitTotalSeconds||0);
  days.push(...(body.byDay||[]));
  for(const item of body.byExtension||[]){
   if(!/^\d{1,12}$/.test(String(item.extension)))throw Error('Pessoa de voz inválida');
   const previous=people.get(item.extension)||{extension:String(item.extension),name:String(item.name||'Nome não cadastrado'),total:0,answered:0,unanswered:0,talkSeconds:0,missingTalkSamples:0};
   for(const k of ['total','answered','unanswered'])previous[k]+=Number(item[k]||0);
   // Missing durations must accumulate even when this extension has a measured subtotal.
   // Older provider responses omit the missing-sample field. With a measured total,
   // zero missing is safe only when the provider also reports complete coverage.
   // With no talk total, conservatively treat answered calls as unmeasured.
   const missing=item.missingTalkSamples==null?
    (item.talkSeconds==null?Number(item.answered||0):0):Number(item.missingTalkSamples);
   if(!Number.isInteger(missing)||missing<0||missing>Number(item.answered||0))
    throw Error('Cobertura de duração do ramal inválida');
   previous.missingTalkSamples+=missing;
   if(item.talkSeconds!=null){
    const measured=Number(item.talkSeconds);
    if(!Number.isFinite(measured)||measured<0)throw Error('Tempo de ramal inválido');
    previous.talkSeconds+=measured;
   }
   people.set(item.extension,previous);
  }
 }
 for(const value of [sum,support]){
  if(value.total!==value.inbound+value.outbound||value.total!==value.answered+value.unanswered+value.inProgress+value.unclassified)throw Error('Totais de voz sem conciliação');
  // Reconciliation uses observed durations only. Never fill missing calls with zero.
  value.tmaSeconds=value.tmaSamples>0?Math.round(value.talkSeconds/value.tmaSamples):null;
  value.talkCoverageComplete=value.answered>0&&value.tmaMissingSamples===0;
 }
 sum.tmeSeconds=queueReady&&waitSamples>0?Math.round(weightedWait/waitSamples):null;
 sum.queueWaitSamples=waitSamples;
 sum.queueCalls=queueCalls;
 sum.queueWaitMissingSamples=queueCalls>waitSamples?queueCalls-waitSamples:0;
 sum.queueWaitCoverageComplete=queueReady&&queueCalls>0&&waitSamples===queueCalls;
 return {...sum,supportMetrics:supportReady?support:null,byDay:days,byExtension:[...people.values()].map((p):Row=>({...p,talkCoverageComplete:p.answered>0&&!p.missingTalkSamples})).sort((a,b)=>b.total-a.total),approvedSupportRoster:[...supportRoster],source:'Zenvia Voice',coverageVerified:true};
}
// Department roster is supplied from the existing authorized support-report configuration.
// Match Movidesk abbreviated surnames to Zenvia full names only when the initial agrees.
export function supportVoicePeople(people:Row[],approvedNames:string[]){
 const canonical=(value:unknown)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean);
 const isManager=(name:string)=>['kassio','cassio'].includes(canonical(name)[0]||'');
 const approved=[...new Map(approvedNames.map(canonical)
  .filter(tokens=>tokens.length>=2&&!['kassio','cassio'].includes(tokens[0]))
  .map(tokens=>[tokens.join(' '),tokens])).values()];
 return people.filter(person=>{
  const who=canonical(person.name);
  if(who.length<2||isManager(String(person.name||'')))return false;
  const exact=approved.filter(tokens=>tokens[0]===who[0]&&tokens[1].length>1&&who[1]===tokens[1]);
  if(exact.length===1)return true;
  if(exact.length>1)return false;
  const initials=approved.filter(tokens=>tokens[0]===who[0]&&who[1][0]===tokens[1][0]);
  const abbreviated=initials.filter(tokens=>tokens[1].length===1);
  return abbreviated.length===1&&initials.length===1;
 });
}
export function composeVoiceChat(voice:Row,chat:Row,approvedSupport:string[]=[]){
 const ratings:Record<string,{total:number;positive:number}>=Object.fromEntries(['voz','chat'].map(channel=>{const q=(chat.quality||[]).find((r:Row)=>r.channel===channel)||{};return [channel,{total:Number(q.total||0),positive:Number(q.csatPositive||0)}]}));
 const supportPeople=supportVoicePeople(Array.isArray(voice.byExtension)?voice.byExtension:[],approvedSupport);
 const packet={...voice,byExtension:supportPeople,personScope:'Somente colaboradores do Suporte, excluindo Kassio',
  chatSummary:chat.metrics,chatMetrics:{tickets:Number(chat.metrics?.tickets||0),...chat.measuredChat},quality:ratings,qualityAvailable:chat.qualityAvailable!==false};
 const rows=[['Ligações recebidas · conta Zenvia',voice.inbound,'—'],['Ligações efetuadas · conta Zenvia',voice.outbound,'—'],['Atendimentos',voice.total,packet.chatMetrics.tickets],['Atendidas',voice.answered,'—'],['Não atendidas',voice.unanswered,'—'],['TMA'+(voice.tmaMissingSamples?' (parcial: '+voice.tmaSamples+'/'+voice.answered+' chamadas)':''),duration(voice.tmaSeconds),duration(chat.measuredChat?.tmaSeconds)],['TME da fila'+(voice.tmeSeconds!=null&&!voice.queueWaitCoverageComplete?' (parcial: '+voice.queueWaitSamples+'/'+voice.queueCalls+' chamadas)':''),duration(voice.tmeSeconds),duration(chat.measuredChat?.tmeSeconds)],...['voz','chat'].map(channel=>{const q=ratings[channel];return ['CSAT · '+channel,chat.qualityAvailable===false?'Indisponível':q.total?(q.positive/q.total*100).toFixed(2)+'%':'Sem avaliações',chat.qualityAvailable===false?'Consulta indisponível':q.total+' avaliações válidas']})];
 const note='Voz: toda a conta Zenvia. Chat: Suporte no mesmo período. A distribuição usa a identificação atual do cadastro Zenvia. '+
  (voice.tmaMissingSamples?'TMA voz é PARCIAL: '+voice.tmaSamples+' chamadas com duração entre '+voice.answered+' atendidas; tempo falado identificado é subtotal, não o total do período. ':'')+
  (voice.tmeSeconds!=null&&!voice.queueWaitCoverageComplete?'TME da fila é PARCIAL: '+voice.queueWaitSamples+' tempos de espera válidos entre '+voice.queueCalls+' chamadas da fila. ':'')+
  (chat.measuredChat?.coverage==='volume_limit'?'TMA/TME do chat não foram consultados porque o período ultrapassou o limite seguro de volume; os indicadores ficam indisponíveis, sem buscar mais registros. ':'')+
  (chat.qualityAvailable===false?'CSAT Voz/Chat indisponível na consulta de origem; não interpretar como zero avaliações. ':'')+
  'A distribuição por pessoa mostra apenas a equipe autorizada do Suporte, sem Kassio; os totais acima continuam da conta inteira da Zenvia. Sem medição significa indisponível, nunca zero.';
 const heading='Voz × Chat';
 const text='\n\n'+heading+'\n'+rows.map(r=>r.join(' | ')).join('\n')+'\n'+note;
 const html='<section data-voice-chat-report="v1"><h2>'+heading+'</h2><table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:12px"><tr style="background:#173b65;color:white"><th>Indicador</th><th>Voz / resultado</th><th>Chat / referência</th></tr>'+rows.map(r=>'<tr>'+r.map(c=>'<td style="border:1px solid #d8e1ec">'+escape(c)+'</td>').join('')+'</tr>').join('')+'</table><p>'+escape(note)+'</p><h3>Distribuição por colaboradores do Suporte (sem Kassio)</h3><table cellpadding="5"><tr><th>Nome</th><th>Ligações</th><th>Atendidas</th><th>Não atendidas</th></tr>'+supportPeople.map((p:Row)=>'<tr><td>'+escape(p.name)+'</td><td>'+p.total+'</td><td>'+p.answered+'</td><td>'+p.unanswered+'</td></tr>').join('')+'</table></section>';
 return {packet,text,html};
}
