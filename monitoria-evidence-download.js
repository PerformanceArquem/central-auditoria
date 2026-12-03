import {makeChatPdf} from './monitoria-chat-pdf.js?v=20261203-pdf-r7';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// A missing snapshot may be replaced only by an explicitly labelled, current extract.
// Authorization and the ticket identity come from the server's active review lookup.
export async function resolveReviewChatPdf(reviewId){
 if(!uuid.test(String(reviewId||'')))throw Error('Monitoria inválida');
 const session=await window.tmAuth?.getSession?.();
 if(!session?.access_token)throw Error('Faça login na Central.');
 const options={headers:{Authorization:'Bearer '+session.access_token},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(35000)};
 const response=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:'reviews',kind:'chatPdf',reviewId}),options);
 if(response.ok){
  const blob=await response.blob();
  if(blob.type.split(';')[0]!=='application/pdf'||!blob.size)throw Error('Arquivo PDF inválido.');
  return {blob,stored:true};
 }
 const data=await response.json().catch(()=>({}));
 if(response.status!==404||data.code!=='CHAT_PDF_NOT_STORED')throw Error(data.error||'PDF indisponível');
 const review=data.review;
 if(!review||String(review.id).toLowerCase()!==String(reviewId).toLowerCase()||review.channel!=='chat'||!/^\d{1,12}$/.test(String(review.source_id)))throw Error('Monitoria de chat não localizada');
 const current=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:'movidesk',ticketId:review.source_id}),{...options,signal:AbortSignal.timeout(35000)});
 const evidence=await current.json().catch(()=>({}));
 if(!current.ok)throw Error(evidence.error||'Não foi possível consultar o extrato atual.');
 if(evidence.partial||!Array.isArray(evidence.messages)||!evidence.messages.length)throw Error('Extrato incompleto ou indisponível. Nenhum PDF gerado.');
 const doc=makeChatPdf({ticket:review.source_id,subject:evidence.subject,collaborator:review.collaborator_name,reviewer:review.reviewer_name,date:review.monitored_at,reviewId:review.id,score:review.score_approved??null,messages:evidence.messages,details:'Extrato atual gerado em '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date())+'. Não é uma cópia armazenada na data da avaliação; a conversa integral não foi confirmada.'});
 return {blob:doc.output('blob'),stored:false,sourceId:review.source_id,interactions:evidence.messages.length};
}
export async function downloadReviewChatPdf(reviewId){
 const result=await resolveReviewChatPdf(reviewId);
 const url=URL.createObjectURL(result.blob),link=document.createElement('a');
 try{link.href=url;link.download=(result.stored?'Arquem_PDF_vinculado_':'Arquem_Extrato_Atual_')+reviewId+'.pdf';link.click();}
 finally{setTimeout(()=>URL.revokeObjectURL(url),60000);}
 return result;
}
