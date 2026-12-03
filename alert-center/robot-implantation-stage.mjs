import {businessDays} from './engine.mjs';
import {isRobotCopy} from './robot-note-presentation.mjs';
const stages=new Map([['acompanhamento','Acompanhamento'],['capacitacao','Capacitação'],['em analise','Em Análise'],['entrevista/contato','Entrevista/Contato'],['habilitar produto','Habilitar Produto'],['homologacao','Homologação']]);
const norm=v=>typeof v==='string'?v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase():'';
const instant=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)?Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(v)?v:v+'Z'):NaN;
const local=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
export function implantationStageFacts(ticket,{now,today,holidays=[],complete=false,threshold=3}={}){
 const fail=reason=>({verified:false,reason,facts:{}});
 const stage=stages.get(norm(ticket?.status));
 if(ticket?.ownerTeam!=='Implantação'||!stage)return fail('not-applicable');
 const clock=instant(now),opened=instant(ticket.createdDate);
 if(!complete||!Number.isFinite(clock)||!Number.isFinite(opened)||opened>clock||local(clock)!==today||!Array.isArray(ticket.statusHistories)||!ticket.statusHistories.length||!Array.isArray(ticket.ownerHistories)||!ticket.ownerHistories.length||!Array.isArray(ticket.actions)||!ticket.actions.some(a=>String(a?.id)==='1'))return fail('incomplete-history');
 let prior='',entered=null,last=-Infinity;
 for(const h of ticket.statusHistories){const at=instant(h.changedDate),status=norm(h.status);if(!Number.isFinite(at)||at<last||at>clock||!status)return fail('invalid-status-history');if(status!==prior)entered=at;prior=status;last=at;}
 if(prior!==norm(ticket.status)||entered===null)return fail('status-history-mismatch');
 let previousTeam=null,teamStart=null;last=-Infinity;
 for(const h of ticket.ownerHistories){const at=instant(h.changedDate),team=h.ownerTeam;if(!Number.isFinite(at)||at<last||at>clock||!(team===null||typeof team==='string'&&team.trim()))return fail('invalid-team-history');if(team!==previousTeam||teamStart===null)teamStart=at;previousTeam=team;last=at;}
 if(previousTeam!==ticket.ownerTeam)return fail('team-history-mismatch');
 const start=Math.max(entered,teamStart,opened);
 let latest=null;
 const ids=new Set();
 for(const a of ticket.actions){
  const id=String(a?.id??''),at=instant(a?.createdDate);
  if(!/^\d+$/.test(id)||ids.has(id)||!Number.isFinite(at)||at<opened||at>clock)return fail('invalid-action-history');ids.add(id);
  if(id==='1'||a.isDeleted===true||String(a.isDeleted)==='true'||at<start)continue;
  const body=String(a.description||'')+' '+String(a.htmlDescription||'');
  if(isRobotCopy(body)||!body.replace(/<[^>]*>/g,'').trim())continue;
  const profile=Number(a.createdBy?.profileType);
  if(!a.createdBy?.id||![1,2,3].includes(profile))return fail('unknown-action-author');
  if([1,3].includes(profile)&&[1,2].includes(Number(a.type)))latest=Math.max(latest??at,at);
 }
 const days=businessDays(local(latest??start),today,holidays);
 if(!Number.isSafeInteger(days)||!Number.isSafeInteger(threshold)||threshold<1)return fail('invalid-threshold');
 return {verified:true,reason:days>=threshold?'idle-stage':'recent-progress',facts:days>=threshold?{implantationStage:stage,stageEntered:local(start),stageIdleDays:days,stageLastUpdate:latest===null?null:local(latest)}:{}};
}
