import {robotNotePresentation as previousQueuePresentation} from './robot-note-presentation-v18.mjs';
import {robotNotePresentation as previousApprovedPresentation} from './robot-note-presentation-v17.mjs';
import {robotNotePresentation,comparableRobotText} from './robot-note-presentation.mjs';
export function previousRobotText(snapshot,ticketId,day){
 const marker='CENTRAL-ROBOT-NOTE:'+ticketId+':'+day;
 if(typeof snapshot!=='string'||!snapshot.endsWith(marker))throw Error('Snapshot não confirmado');
 let text=snapshot.replace(/Mensagem automática autorizada/g,'')
 .replace('Vimos que este chamado ','Na conferência deste chamado, identificamos os seguintes pontos:\n• ')
 .replace(/ e (está|ainda não possui|aguarda o retorno)/g,(_m,p)=>'.\n• '+p.charAt(0).toUpperCase()+p.slice(1))
 .replace(/• está/g,'• Está')
 .replace(/(\d+) (dias?) sem atualização/g,(_m,n,d)=>n+' '+d+(n==='1'?' útil':' úteis')+' sem registro de acompanhamento')
 .replace(/(na fila [^\n]*? há )(\d+) (dias?)(?! úteis)/g,(_m,p,n,d)=>p+n+' '+d+(n==='1'?' útil':' úteis'))
 .replace('Poderia, por gentileza, nos atualizar sobre o andamento deste chamado e os próximos passos?','Poderia, por gentileza, atualizar o andamento do chamado e informar os próximos passos?')
 .replace('Caso exista alguma dificuldade ou necessidade de apoio, estamos à disposição para ajudar.','Se precisar de apoio para dar continuidade, estamos à disposição.')
 .replace(/\n{3,}/g,'\n\n');
 return robotNotePresentation(text,{polish:false});
}
export function revisedRobotText(snapshot,ticketId,day){
 const old=previousRobotText(snapshot,ticketId,day);
 return robotNotePresentation(old.visible+'\n\nCENTRAL-ROBOT-NOTE:'+ticketId+':'+day);
}
export function priorApprovedRobotText(snapshot,ticketId,day){
 const old=previousRobotText(snapshot,ticketId,day);
 return previousApprovedPresentation(old.visible+'\n\nCENTRAL-ROBOT-NOTE:'+ticketId+':'+day);
}
export function priorQueueRobotText(snapshot,ticketId,day){
 const old=previousRobotText(snapshot,ticketId,day);
 return previousQueuePresentation(old.visible+'\n\nCENTRAL-ROBOT-NOTE:'+ticketId+':'+day);
}
export async function reviseRobotAction({ticketId,day,snapshot,authorId,mode='preview',readTicket,patchAction}){
 if(!/^\d{1,12}$/.test(ticketId)||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!['preview','execute'].includes(mode)||!/^\d{1,20}$/.test(authorId))throw Error('Escopo inválido');
 const next=revisedRobotText(snapshot,ticketId,day),marker='CENTRAL-ROBOT-NOTE:'+ticketId+':'+day;
 const before=await readTicket(ticketId);
 if(String(before?.id)!==ticketId||!Array.isArray(before.actions))throw Error('Histórico indisponível');
 const matches=before.actions.filter(a=>Number(a.type)===1&&String(a.createdBy?.id)===authorId&&((String(a.description||'')+' '+String(a.htmlDescription||'')).includes(marker)||(String(a.createdDate||'').startsWith(day)&&comparableRobotText(a.description||a.htmlDescription)===comparableRobotText(next.visible))));
 if(matches.length!==1)return {ticketId,status:'blocked',reason:'original-action-unconfirmed'};
 const action=matches[0],id=Number(action.id);
 if(!Number.isSafeInteger(id)||id<1)throw Error('Ação existente inválida');
 const body=String(action.description||action.htmlDescription||'');
 if(comparableRobotText(body)===comparableRobotText(next.visible))return {ticketId,actionId:id,status:'already-correct'};
 if(comparableRobotText(body)!==comparableRobotText(snapshot)&&comparableRobotText(body)!==comparableRobotText(previousRobotText(snapshot,ticketId,day).visible)&&comparableRobotText(body)!==comparableRobotText(priorApprovedRobotText(snapshot,ticketId,day).visible)&&comparableRobotText(body)!==comparableRobotText(priorQueueRobotText(snapshot,ticketId,day).visible))return {ticketId,actionId:id,status:'blocked',reason:'text-changed'};
 const fingerprint=a=>JSON.stringify({id:a.id,type:a.type,createdBy:a.createdBy?.id,createdDate:a.createdDate,timeAppointments:a.timeAppointments,attachments:a.attachments});
 const originalFingerprint=fingerprint(action);
 if(mode==='preview')return {ticketId,actionId:id,status:'ready',text:next.visible};
 // Read again immediately before editing. Never overwrite a manual revision.
 const latest=await readTicket(ticketId);
 const current=latest.actions?.find(a=>Number(a.id)===id);
 if(!current||fingerprint(current)!==originalFingerprint||String(current.description||current.htmlDescription||'')!==body)return {ticketId,actionId:id,status:'blocked',reason:'action-changed'};
 try{
  await patchAction(ticketId,{id,type:1,description:next.html,createdDate:action.createdDate,createdBy:{id:authorId}});
  const after=await readTicket(ticketId);
  const updated=after.actions?.find(a=>Number(a.id)===id);
  const unchangedIds=JSON.stringify(before.actions.map(a=>String(a.id)).sort())===JSON.stringify(after.actions?.map(a=>String(a.id)).sort());
  const confirmed=updated&&Number(updated.type)===1&&unchangedIds&&fingerprint(updated)===originalFingerprint&&comparableRobotText(updated.description||updated.htmlDescription)===comparableRobotText(next.visible);
  return {ticketId,actionId:id,status:confirmed?'updated':'uncertain'};
 }catch(error){return {ticketId,actionId:id,status:'uncertain',reason:error?.message==='Movidesk HTTP 400'?'provider-rejected':undefined};}
}
