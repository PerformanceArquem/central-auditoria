type Row=Record<string,any>;
export type VoiceReportConfig={
 token:string;
 supabaseUrl:string;
 serviceKey:string;
 queueId?:string;
 supportExtensionIds?:string;
};
// Read-only collection runs inside Supabase; no Vercel proxy is used.
// Provider pagination and reporting windows are bounded to keep each request finite.
const VOICE_API='https://voice-api.zenvia.com';
const PAGE=200,MAX_PAGES=20,MAX_PROVIDER_DAYS=31;
const next=(day:string,n:number)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const validDay=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T12:00:00Z'))&&new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day;
const utcDay=(day:string)=>Date.parse(day+'T12:00:00Z');
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const duration=(n:unknown)=>n==null?'Indisponível':Math.floor(Number(n)/60)+'m '+String(Math.round(Number(n))%60).padStart(2,'0')+'s';
const status=(value:unknown)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const attended=(value:unknown)=>['atendida','atendido','answered','completada'].includes(status(value));
const missed=(value:unknown)=>['sem resposta','nao atendida','nao atendido','nao_atendida','ocupado','ocupada','congestionado','falha','cancelada','cancelado','nao existe','failed','busy','no answer'].includes(status(value));
const dateOf=(row:Row)=>String(row.data_inicio||row.data_criacao||row.destino?.data_inicio||'').slice(0,10);
const numberOrNull=(value:unknown)=>{
 if(value===null||value===undefined||value==='')return null;
 const n=Number(value);return Number.isFinite(n)&&n>=0?Math.round(n):null;
};
const talkSeconds=(leg:Row)=>{
 const measured=numberOrNull(leg?.duracao_falada_segundos);
 if(measured!==null)return measured;
 const value=leg?.duracao_falada;
 if(typeof value!=='string'||!/^\d{1,3}:[0-5]\d:[0-5]\d$/.test(value))return null;
 const [h,m,s]=value.split(':').map(Number);return h*3600+m*60+s;
};
const seconds=(value:unknown)=>{const n=Number(value);return Number.isFinite(n)&&n>0?Math.round(n):0;};

export async function fetchZenviaPages(path:string,from:string,to:string,token:string,http:typeof fetch=fetch){
 const all:Row[]=[];let offset=0;
 for(let page=0;page<MAX_PAGES;page++){
  const url=new URL(VOICE_API+path);
  url.searchParams.set('data_inicio',from);url.searchParams.set('data_fim',to);
  url.searchParams.set('posicao',String(offset));url.searchParams.set('limite',String(PAGE));
  const response=await http(url.toString(),{
   method:'GET',headers:{'Access-Token':token,Accept:'application/json'},
   signal:AbortSignal.timeout(45000),redirect:'error'
  });
  if(!response.ok)throw new Error('Resposta não disponível da Zenvia Voice (HTTP '+response.status+')');
  const body=await response.json().catch(()=>null);
  if(body?.sucesso===false||!Array.isArray(body?.dados?.relatorio))
   throw new Error('Formato de relatório Zenvia não reconhecido');
  const rows=body.dados.relatorio as Row[];
  const total=body.dados.total==null?NaN:Number(body.dados.total);
  if(!Number.isInteger(total)||total<0)throw new Error('Total inválido na paginação Zenvia');
  if(total>PAGE*MAX_PAGES)throw new Error('Relatório Zenvia excede o limite seguro de paginação');
  if(rows.length>PAGE||rows.length>total-offset)throw new Error('Página Zenvia inconsistente com o total informado');
  all.push(...rows);
  if(offset+rows.length>=total)return all;
  if(!rows.length)throw new Error('Paginação incompleta da Zenvia');
  offset+=rows.length;
 }
 throw new Error('Relatório Zenvia excede o limite de consulta; reduza o período');
}

export async function loadZenviaExtensionNames(config:VoiceReportConfig,http:typeof fetch=fetch){
 const base=String(config.supabaseUrl||'').replace(/\/$/,'');
 if(!/^https:\/\//.test(base)||!config.serviceKey||!config.token)
  throw new Error('Conexão de identificação dos ramais indisponível');
 const [directoryResponse,peopleResponse]=await Promise.all([
  http(VOICE_API+'/ramal/relatorio',{
   method:'GET',headers:{'Access-Token':config.token,Accept:'application/json'},
   signal:AbortSignal.timeout(45000),redirect:'error'
  }),
  http(base+'/rest/v1/audit_email_recipients?select=email,name,collaborator_name&limit=500',{
   method:'GET',headers:{apikey:config.serviceKey,Authorization:'Bearer '+config.serviceKey,Accept:'application/json'},
   signal:AbortSignal.timeout(45000),redirect:'error'
  })
 ]);
 if(!directoryResponse.ok)throw new Error('Cadastro Zenvia indisponível');
 const raw=await directoryResponse.json().catch(()=>null);
 const people=peopleResponse.ok?await peopleResponse.json().catch(()=>[]):[];
 if(raw?.sucesso===false||!Array.isArray(raw?.dados?.relatorio)||raw.dados.relatorio.length>500)
  throw new Error('Cadastro de ramais incompatível');
 const names=new Map<string,string>();
 for(const row of raw.dados.relatorio){
  const id=String(row?.id??'');if(!/^\d{1,12}$/.test(id))continue;
  const login=String(row?.login??'').trim().toLowerCase();
  const person=Array.isArray(people)?people.find((item:Row)=>String(item.email??'').trim().toLowerCase()===login):null;
  const named=String(row?.nome||row?.nome_exibicao||row?.name||person?.collaborator_name||person?.name||'').trim();
  const label=named||login.split('@')[0].replace(/[._-]+/g,' ').replace(/\b\p{L}/gu,c=>c.toUpperCase());
  if(label)names.set(id,label.replace(/[\r\n\t]/g,' ').slice(0,80));
 }
 return names;
}

export async function collectZenviaPeriod(from:string,to:string,config:VoiceReportConfig,http:typeof fetch=fetch,names:Map<string,string>=new Map()){
 if(!validDay(from)||!validDay(to)||from>to||utcDay(to)-utcDay(from)>MAX_PROVIDER_DAYS*86400000||!config?.token)
  throw new Error('Período ou conexão Zenvia inválidos');
 const rawQueue=String(config.queueId??'').trim();
 const queueConfigured=/^[1-9]\d{0,11}$/.test(rawQueue);
 const rawIds=String(config.supportExtensionIds??'').trim();
 const ids=rawIds?rawIds.split(',').map(value=>value.trim()):[];
 const supportMappingValid=ids.length>0&&ids.length<=100&&ids.every(value=>/^\d{1,12}$/.test(value))&&new Set(ids).size===ids.length;
 const supportSet=supportMappingValid?new Set(ids):null;
 const [outbound,inbound,queueCalls]=await Promise.all([
  fetchZenviaPages('/chamada/relatorio',from,to,config.token,http),
  fetchZenviaPages('/did/relatorio',from,to,config.token,http),
  queueConfigured?fetchZenviaPages('/fila/'+rawQueue+'/relatorio',from,to,config.token,http):Promise.resolve(null)
 ]);
 const days=new Map<string,Row>(),extensions=new Map<string,Row>();
 const summary:Row={total:0,inbound:0,outbound:0,answered:0,unanswered:0,durationSeconds:0,talkSeconds:0,tmaSeconds:null,tmeSeconds:null,unclassified:0,inProgress:0};
 const seen=new Set<string>();let validTalkSamples=0,missingTalkSamples=0;
 const supportMetrics:Row={total:0,inbound:0,outbound:0,answered:0,unanswered:0,inProgress:0,unclassified:0,talkSeconds:0,tmaSeconds:null,tmaSamples:0,tmaMissingSamples:0};
 const directions:[string,Row[]][]=[['outbound',outbound],['inbound',inbound]];
 for(const [direction,list] of directions){
  for(const call of list){
   const identity=String(call.id??'');
   if(identity){const key=direction+':'+identity;if(seen.has(key))continue;seen.add(key);}
   const date=dateOf(call);if(!validDay(date)||date<from||date>to)continue;
   const leg=direction==='outbound'?(call.destino||{}):call;
   const isAttended=attended(leg.status);
   const inProgress=call.ativa===true||call.ativa===1||call.ativo===true||call.ativo===1||status(call.status_geral)==='curso';
   const kind=inProgress?'inProgress':isAttended?'answered':missed(leg.status)?'unanswered':'unclassified';
   const callDuration=seconds(leg.duracao_segundos),talk=talkSeconds(leg);
   summary.total++;summary[direction]++;summary[kind]++;
   if(kind==='answered'){
    summary.durationSeconds+=callDuration;
    if(talk===null)missingTalkSamples++;else{validTalkSamples++;summary.talkSeconds+=talk;}
   }
   const day=days.get(date)||{date,total:0,answered:0,unanswered:0,inProgress:0,unclassified:0};
   day.total++;day[kind]++;days.set(date,day);
   const extension=String(direction==='outbound'?call.ramal_id_origem??'':call.ramal_id??'').trim();
   if(supportSet?.has(extension)){
    supportMetrics.total++;supportMetrics[direction]++;supportMetrics[kind]++;
    if(kind==='answered'){
     if(talk===null)supportMetrics.tmaMissingSamples++;else{supportMetrics.tmaSamples++;supportMetrics.talkSeconds+=talk;}
    }
   }
   if(/^\d{1,12}$/.test(extension)){
    const row=extensions.get(extension)||{extension,total:0,answered:0,unanswered:0,inProgress:0,unclassified:0,talkSeconds:0,missingTalkSamples:0};
    row.total++;row[kind]++;
    if(kind==='answered'){if(talk===null)row.missingTalkSamples++;else row.talkSeconds+=talk;}
    extensions.set(extension,row);
   }
  }
 }
 const queueSummary:Row={configured:queueConfigured,queueId:queueConfigured?rawQueue:null,calls:null,waitSampleCount:0,waitTotalSeconds:null,tmeSeconds:null,missingWaitSamples:null,waitCoverageComplete:false};
 if(queueCalls){
  const queueSeen=new Set<string>(),unique:Row[]=[];
  for(const row of queueCalls){
   const id=String(row.id??'');if(id&&queueSeen.has(id))continue;if(id)queueSeen.add(id);
   const date=dateOf(row);if(validDay(date)&&date>=from&&date<=to)unique.push(row);
  }
  queueSummary.calls=unique.length;
  let waitSum=0,missing=0;
  for(const row of unique){
   const raw=row.tempo_espera;
   if(raw==null||raw===''){missing++;continue;}
   const value=Number(raw);if(!Number.isFinite(value)||value<0){missing++;continue;}
   waitSum+=value;queueSummary.waitSampleCount++;
  }
  queueSummary.missingWaitSamples=missing;queueSummary.waitTotalSeconds=waitSum;
  queueSummary.tmeSeconds=queueSummary.waitSampleCount>0?Math.round(waitSum/queueSummary.waitSampleCount):null;
  queueSummary.waitCoverageComplete=unique.length>0&&missing===0;
  summary.tmeSeconds=queueSummary.tmeSeconds;
 }
 summary.tmaSeconds=validTalkSamples>0?Math.round(summary.talkSeconds/validTalkSamples):null;
 summary.talkCoverageComplete=summary.answered>0&&missingTalkSamples===0;
 summary.tmaSamples=validTalkSamples;summary.tmaMissingSamples=missingTalkSamples;
 supportMetrics.tmaSeconds=supportMetrics.tmaSamples>0?Math.round(supportMetrics.talkSeconds/supportMetrics.tmaSamples):null;
 supportMetrics.talkCoverageComplete=supportMetrics.answered>0&&supportMetrics.tmaMissingSamples===0;
 for(const row of extensions.values()){
  row.name=names.get(row.extension)||'Nome não cadastrado';
  row.talkCoverageComplete=row.answered>0&&row.missingTalkSamples===0;
 }
 return {ok:true,provider:'Zenvia Voice',from,to,summary,
  support:{configured:!!supportSet,scope:supportSet?'Ramais do Suporte homologados':'Não homologado',metrics:supportSet?supportMetrics:null},
  queue:queueSummary,byDay:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),
  byExtension:[...extensions.values()].sort((a,b)=>b.total-a.total).slice(0,100),
  limitations:[queueConfigured?'TME disponível somente com cobertura integral de tempo_espera na fila configurada':'TME indisponível: ID da fila não configurado no servidor',
   'TMA calculado somente sobre chamadas atendidas com duração falada disponível; cobertura parcial explicitada por amostras',
   'Chamadas em andamento e com status desconhecido não são classificadas como não atendidas',
   'Nenhum número, áudio ou gravação é exposto']};
}

export function voiceReportEligible(rec:Row,canReceiveCsat:(rec:Row)=>boolean){
 const sectors=(Array.isArray(rec.sectors)&&rec.sectors.length?rec.sectors:[rec.sector]).map((s:unknown)=>String(s||'').toLowerCase());
 const individual=rec.scope!=='management'&&(!!rec.collaborator_name||(Array.isArray(rec.collaborator_names)&&rec.collaborator_names.length===1));
 return !individual&&canReceiveCsat(rec)&&sectors.includes('suporte');
}
export async function collectVoiceReport(from:string,to:string,config:VoiceReportConfig,http:typeof fetch=fetch){
 if(!config?.token)throw Error('Credencial Zenvia não configurada no ambiente Supabase');
 if(!config?.serviceKey||!config?.supabaseUrl)throw Error('Conexão privada do Supabase não configurada');
 if(!validDay(from)||!validDay(to)||from>to||next(from,370)<to)
  throw Error('Período de voz inválido');
 const names=await loadZenviaExtensionNames(config,http).catch(()=>new Map<string,string>());
 const sum:Row={total:0,inbound:0,outbound:0,answered:0,unanswered:0,inProgress:0,unclassified:0,talkSeconds:0,tmaSamples:0,tmaMissingSamples:0};
 const support:Row={...sum};const days:Row[]=[],people=new Map<string,Row>();let queueCalls=0,waitSamples=0,weightedWait=0,queueReady=true,supportReady=true;
 for(let start=from;start<=to;start=next(start,31)){
  const end=next(start,30)<to?next(start,30):to;
  let body:Row;
  try{body=await collectZenviaPeriod(start,end,config,http,names);}
  catch(cause){throw Error('Métricas de voz indisponíveis ('+(cause instanceof Error?cause.message:'conexão recusada')+'); relatório completo não liberado');}
  if(body.ok!==true||body.from!==start||body.to!==end)throw Error('Período de voz divergente');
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
  value.tmaSeconds=value.tmaSamples>0?Math.round(value.talkSeconds/value.tmaSamples):null;
  value.talkCoverageComplete=value.answered>0&&value.tmaMissingSamples===0;
 }
 sum.tmeSeconds=queueReady&&waitSamples>0?Math.round(weightedWait/waitSamples):null;
 sum.queueWaitSamples=waitSamples;sum.queueCalls=queueCalls;
 sum.queueWaitMissingSamples=queueCalls>waitSamples?queueCalls-waitSamples:0;
 sum.queueWaitCoverageComplete=queueReady&&queueCalls>0&&waitSamples===queueCalls;
 return {...sum,supportMetrics:supportReady?support:null,byDay:days,byExtension:[...people.values()].map((p):Row=>({...p,talkCoverageComplete:p.answered>0&&!p.missingTalkSamples})).sort((a,b)=>b.total-a.total).slice(0,30),source:'Zenvia Voice',coverageVerified:true};
}
// Department roster is supplied from the existing authorized support-report configuration.
// Match Movidesk abbreviated surnames to Zenvia full names only when the initial agrees.
export function supportVoicePeople(people:Row[],approvedNames:string[]){
 const canonical=(value:unknown)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean);
 const isManager=(name:string)=>['kassio','cassio'].includes(canonical(name)[0]||'');
 const approved=approvedNames.map(canonical).filter(tokens=>tokens.length>=2&&!['kassio','cassio'].includes(tokens[0]));
 return people.filter(person=>{
  const who=canonical(person.name);
  if(who.length<2||isManager(String(person.name||'')))return false;
  return approved.some(tokens=>who[0]===tokens[0]&&who[1][0]===tokens[1][0]&&
   (tokens[1].length===1||who[1]===tokens[1]));
 });
}
export function composeVoiceChat(voice:Row,chat:Row,approvedSupport:string[]=[]){
 const ratings:Record<string,{total:number;positive:number}>=Object.fromEntries(['voz','chat'].map(channel=>{const q=(chat.quality||[]).find((r:Row)=>r.channel===channel)||{};return [channel,{total:Number(q.total||0),positive:Number(q.csatPositive||0)}]}));
 const supportPeople=supportVoicePeople(Array.isArray(voice.byExtension)?voice.byExtension:[],approvedSupport);
 const packet={...voice,byExtension:supportPeople,personScope:'Somente colaboradores do Suporte, excluindo Kassio',
  chatSummary:chat.metrics,chatMetrics:{tickets:Number(chat.metrics?.tickets||0),...chat.measuredChat},quality:ratings};
 const rows=[['Ligações recebidas · conta Zenvia',voice.inbound,'—'],['Ligações efetuadas · conta Zenvia',voice.outbound,'—'],['Atendimentos',voice.total,packet.chatMetrics.tickets],['Atendidas',voice.answered,'—'],['Não atendidas',voice.unanswered,'—'],['TMA'+(voice.tmaMissingSamples?' (parcial: '+voice.tmaSamples+'/'+voice.answered+' chamadas)':''),duration(voice.tmaSeconds),duration(chat.measuredChat?.tmaSeconds)],['TME da fila'+(voice.tmeSeconds!=null&&!voice.queueWaitCoverageComplete?' (parcial: '+voice.queueWaitSamples+'/'+voice.queueCalls+' chamadas)':''),duration(voice.tmeSeconds),duration(chat.measuredChat?.tmeSeconds)],...['voz','chat'].map(channel=>{const q=ratings[channel];return ['CSAT · '+channel,q.total?(q.positive/q.total*100).toFixed(2)+'%':'Sem avaliações',q.total+' avaliações válidas']})];
 const note='Voz: toda a conta Zenvia. Chat: Suporte no mesmo período. A distribuição usa a identificação atual do cadastro Zenvia. '+
  (voice.tmaMissingSamples?'TMA voz é PARCIAL: '+voice.tmaSamples+' chamadas com duração entre '+voice.answered+' atendidas; tempo falado identificado é subtotal, não o total do período. ':'')+
  (voice.tmeSeconds!=null&&!voice.queueWaitCoverageComplete?'TME da fila é PARCIAL: '+voice.queueWaitSamples+' tempos de espera válidos entre '+voice.queueCalls+' chamadas da fila. ':'')+
  'A distribuição por pessoa mostra apenas a equipe autorizada do Suporte, sem Kassio; os totais acima continuam da conta inteira da Zenvia. Sem medição significa indisponível, nunca zero.';
 const heading='Voz × Chat';
 const text='\n\n'+heading+'\n'+rows.map(r=>r.join(' | ')).join('\n')+'\n'+note;
 const html='<section data-voice-chat-report="v1"><h2>'+heading+'</h2><table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:12px"><tr style="background:#173b65;color:white"><th>Indicador</th><th>Voz / resultado</th><th>Chat / referência</th></tr>'+rows.map(r=>'<tr>'+r.map(c=>'<td style="border:1px solid #d8e1ec">'+escape(c)+'</td>').join('')+'</tr>').join('')+'</table><p>'+escape(note)+'</p><h3>Distribuição por colaboradores do Suporte (sem Kassio)</h3><table cellpadding="5"><tr><th>Nome</th><th>Ligações</th><th>Atendidas</th><th>Não atendidas</th></tr>'+supportPeople.map((p:Row)=>'<tr><td>'+escape(p.name)+'</td><td>'+p.total+'</td><td>'+p.answered+'</td><td>'+p.unanswered+'</td></tr>').join('')+'</table></section>';
 return {packet,text,html};
}
