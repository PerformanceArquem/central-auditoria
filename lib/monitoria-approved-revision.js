import {prepareReview,RUBRIC,PARTIAL} from './monitoria-review-validation.js';

// Restrict edits to the assessment. Linked attendance, original author,
// critical classification and evidence source are immutable in this revision flow.
export function prepareApprovedRevision(review,body,actorId){
 if(!review||review.review_status!=='approved')throw Error('Monitoria aprovada não localizada');
 if(typeof body.reason!=='string'||!body.reason.trim()||body.reason.trim().length>1800)throw Error('Informe a justificativa da alteração (até 1800 caracteres)');
 if(!Array.isArray(body.criteria))throw Error('Ficha de critérios inválida');
 if(review.ruleset_version!=='monitoria-suporte-2026-11-17')throw Error('Versão antiga da ficha: revisão manual necessária');
 const values=RUBRIC[review.channel], partial=PARTIAL[review.channel];
 if(!values)throw Error('Canal inválido');
 const deductions=body.criteria.reduce((sum,c)=>{
   const i=Number(String(c?.id||'').slice(1))-1;
   if(c?.decision==='nao_conforme')return sum+(values[i]||0);
   if(c?.decision==='parcial')return sum+(partial[i]||0);
   return sum;
 },0);
 const suggested=review.critical_suspected?0:Math.max(0,100-deductions);
 const parsed=prepareReview({
  channel:review.channel,requestId:review.client_request_id,sourceId:review.source_id,
  sector:review.sector,collaborator:review.collaborator_name,reviewer:review.reviewer_name,
  monitoredAt:review.monitored_at,recordingKind:review.recording_kind,
  evidenceScope:review.evidence_scope,evidenceAcknowledged:review.evidence_acknowledged,
  analysis:{version:review.ruleset_version,source:review.evidence_scope==='manual'?'manual':'existing',
   channel:review.channel,criteria:body.criteria,critical:review.critical_findings,
   scoreSuggestion:suggested}
 },actorId);
 if(parsed.critical_suspected!==review.critical_suspected)throw Error('Classificação crítica inconsistente: revisão manual necessária');
 const unchanged=parsed.criteria.length===review.criteria.length&&parsed.criteria.every(c=>review.criteria.some(old=>old.id===c.id&&old.decision===c.decision));
 return {criteria:parsed.criteria,scoreSuggested:parsed.score_suggested,
  scoreApproved:review.critical_confirmed?0:unchanged?Number(review.score_approved):Math.max(0,100-deductions),
  reason:body.reason.trim(),notes:typeof body.notes==='string'?body.notes.trim().slice(0,1800):''};
}
