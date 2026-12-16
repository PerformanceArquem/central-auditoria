import {prepareApprovedRevision} from './monitoria-approved-revision.js';
import {prepareReview,isUuid} from './monitoria-review-validation.js';
const fail=(res,status,error)=>res.status(status).json({ok:false,error});
const dateOK=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T12:00:00Z'));
const str=(x,n=300)=>String(x??'').trim().slice(0,n);
async function authenticate(req){
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 const jwt=/^Bearer\s+(.+)$/i.exec(req.headers.authorization||'')?.[1];
 if(!base.startsWith('https://')||!key||!jwt)return {status:401,error:'Faça login'};
 const svc={apikey:key,Authorization:'Bearer '+key};
 const auth=await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+jwt},signal:AbortSignal.timeout(10000)});
 if(!auth.ok)return {status:401,error:'Sessão inválida'};
 const user=await auth.json();if(!isUuid(user?.id))return {status:401,error:'Usuário inválido'};
 const u=new URL(base+'/rest/v1/audit_users');
 u.searchParams.set('select','role,is_active');
 u.searchParams.set('user_id','eq.'+user.id);u.searchParams.set('limit','1');
 const r=await fetch(u,{headers:svc,signal:AbortSignal.timeout(10000)});
 if(!r.ok)return {status:503,error:'Perfis indisponíveis'};
 const rows=await r.json();
 const active=Array.isArray(rows)&&rows.some(v=>v.is_active===true);
 if(!active)return {status:403,error:'Acesso não autorizado'};
 const admin=rows.some(v=>v.is_active===true&&String(v.role).toLowerCase()==='admin');
 return {base,svc,userId:user.id,admin};
}
async function db(auth,table,params={},method='GET',body=null,extraHeaders={}){
 const url=new URL(auth.base+'/rest/v1/'+table);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 const r=await fetch(url,{
  method,headers:{...auth.svc,'Content-Type':'application/json',...extraHeaders},
  body:body==null?undefined:JSON.stringify(body),
  signal:AbortSignal.timeout(12000),redirect:'error'
 });
 if(!r.ok)throw new Error('Não foi possível acessar os registros de monitoria ('+r.status+')');
 if(r.status===204)return [];
 return await r.json();
}
// Fail closed: an official score requires a Movidesk ticket with a known,
// non-deleted payload and at least one currently valid synchronized appointment.
function deletedFlag(value){
 if(value===true||value===1)return true;
 if(typeof value==='string')return value.trim().toLowerCase()==='true'||value.trim()==='1';
 return false;
}
async function ticketEligibility(auth,channel,sourceId){
 // Voice source_id identifies the Zenvia call, not a Movidesk ticket. Until a
 // verified ticket-link column and UI flow exist, voice cannot become official.
 if(channel!=='chat'||!/^\d{1,12}$/.test(String(sourceId||'')))return {ok:false,reason:'Vínculo com chamado Movidesk não confirmado'};
 const tickets=await db(auth,'audit_direct_tickets',{select:'ticket_id,payload',ticket_id:'eq.'+sourceId,limit:'1'});
 const ticket=tickets[0];
 if(!ticket||!ticket.payload||typeof ticket.payload!=='object')return {ok:false,reason:'Situação do chamado não confirmada'};
 if(deletedFlag(ticket.payload.isDeleted)||deletedFlag(ticket.payload.deleted))return {ok:false,reason:'Chamado excluído'};
 const appointments=await db(auth,'audit_direct_appointments',{select:'appointment_key',ticket_id:'eq.'+sourceId,is_valid:'eq.true',limit:'1'});
 if(!appointments.length)return {ok:false,reason:'Chamado sem apontamento válido confirmado'};
 return {ok:true};
}
async function ensureReviewEligible(auth,review){
 return ticketEligibility(auth,review?.channel,review?.source_id);
}
function boundedDates(query){
 const today=new Date().toISOString().slice(0,10);
 const from=str(query.from||today.slice(0,7)+'-01',10);
 const to=str(query.to||today,10);
 if(!dateOK(from)||!dateOK(to)||from>to||
  (Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))>366*86400000)
  throw Error('Período de relatório inválido');
 return {from,to};
}
async function filterEligibleReviewRows(auth,rows,reviewOf){
 const reviews=rows.map(reviewOf).filter(Boolean);
 const ids=[...new Set(reviews.filter(r=>r.channel==='chat'&&/^\d{1,12}$/.test(String(r.source_id||''))).map(r=>String(r.source_id)))];
 const eligible=new Set();
 for(let i=0;i<ids.length;i+=100){
  const part=ids.slice(i,i+100),inList='('+part.join(',')+')';
  const [tickets,appointments]=await Promise.all([
   db(auth,'audit_direct_tickets',{select:'ticket_id,payload',ticket_id:'in.'+inList,limit:'100'}),
   db(auth,'audit_direct_appointments',{select:'ticket_id',ticket_id:'in.'+inList,is_valid:'eq.true',limit:'1000'})
  ]);
  const valid=new Set((appointments||[]).map(a=>String(a.ticket_id)));
  for(const ticket of tickets||[]){
   const id=String(ticket.ticket_id),p=ticket.payload;
   if(p&&typeof p==='object'&&!deletedFlag(p.isDeleted)&&!deletedFlag(p.deleted)&&valid.has(id))eligible.add(id);
  }
 }
 return rows.filter(row=>{const review=reviewOf(row);return !!review&&review.channel==='chat'&&eligible.has(String(review.source_id));});
}
async function list(req,res,auth){
 const kind=str(req.query.kind,20);
 if(kind==='revisions'){
  if(!auth.admin)return fail(res,403,'Histórico reservado à Qualidade');
  if(!isUuid(req.query.reviewId))return fail(res,400,'Monitoria inválida');
  const rows=await db(auth,'audit_monitoria_review_revisions',{
    select:'id,actor_id,revised_at,reason,previous_review,revised_review',
    review_id:'eq.'+req.query.reviewId,order:'revised_at.desc',limit:'100'
  });
  return res.status(200).json({ok:true,revisions:rows});
 }
 if(kind==='alerts'){
  const filter=auth.admin?{}:{manager_user_id:'eq.'+auth.userId};
  const result=await db(auth,'audit_monitoria_alerts',{
   select:'id,review_id,created_at,manager_user_id,sector,status,acknowledged_at,manager_feedback,audit_monitoria_reviews(channel,source_id,collaborator_name,score_suggested,critical_findings)',
   ...filter,order:'created_at.desc',limit:'150'
  });
  const eligibleAlerts=await filterEligibleReviewRows(auth,result,a=>a.audit_monitoria_reviews);
  return res.status(200).json({ok:true,alerts:eligibleAlerts,excludedIneligible:result.length-eligibleAlerts.length,mode:'polling',intervalSeconds:15});
 }
 if(kind==='routes'){
  if(!auth.admin)return fail(res,403,'Configuração reservada a administradores');
  const routes=await db(auth,'audit_monitoria_manager_routes',{select:'sector,manager_user_id,active,configured_at',order:'sector.asc',limit:'100'});
  return res.status(200).json({ok:true,routes});
 }
 if(kind!=='reviews')return fail(res,400,'Consulta inválida');
 if(!auth.admin)return fail(res,403,'Relatórios disponíveis apenas para a Qualidade autorizada');
 const {from,to}=boundedDates(req.query);
 const collaborator=str(req.query.collaborator||'',160);
 const filter=collaborator?{collaborator_name:'eq.'+collaborator}:{};
 const rows=await db(auth,'audit_monitoria_reviews',{
  select:'id,created_at,created_by,channel,source_id,sector,collaborator_name,reviewer_name,monitored_at,recording_kind,evidence_reference,evidence_scope,evidence_acknowledged,ruleset_version,score_suggested,score_approved,critical_suspected,critical_confirmed,critical_findings,criteria,review_status,approved_at,reviewer_notes,audit_monitoria_alerts(status,created_at,manager_user_id,acknowledged_at,manager_feedback)',
  monitored_at:'gte.'+from,
  and:'(monitored_at.lte.'+to+')',
  ...filter,
  order:'monitored_at.desc',limit:'1000'
 });
 const ids=[...new Set(rows.filter(r=>r.channel==='chat'&&/^\d{1,12}$/.test(String(r.source_id||''))).map(r=>String(r.source_id)))];
 const eligibleIds=new Set();
 for(let i=0;i<ids.length;i+=100){
  const part=ids.slice(i,i+100),inList='('+part.join(',')+')';
  const [tickets,appointments]=await Promise.all([
   db(auth,'audit_direct_tickets',{select:'ticket_id,payload',ticket_id:'in.'+inList,limit:'100'}),
   db(auth,'audit_direct_appointments',{select:'ticket_id',ticket_id:'in.'+inList,is_valid:'eq.true',limit:'1000'})
  ]);
  const validAppointments=new Set((appointments||[]).map(a=>String(a.ticket_id)));
  for(const ticket of tickets||[]){
   const id=String(ticket.ticket_id),payload=ticket.payload;
   if(payload&&typeof payload==='object'&&!deletedFlag(payload.isDeleted)&&!deletedFlag(payload.deleted)&&validAppointments.has(id))eligibleIds.add(id);
  }
 }
 const eligibleRows=rows.filter(r=>r.channel==='chat'&&eligibleIds.has(String(r.source_id)));
 return res.status(200).json({ok:true,reviews:eligibleRows,from,to,partial:rows.length>=1000,excludedIneligible:rows.length-eligibleRows.length});
}
async function submit(req,res,auth,body){
 if(!auth.admin)return fail(res,403,'Somente a Qualidade autorizada pode registrar avaliações');
 if(body.consent!==true)return fail(res,400,'Confirme o registro da monitoria');
 let review;
 try{review=prepareReview(body,auth.userId)}catch(e){return fail(res,400,e.message)}
 const eligibility=await ensureReviewEligible(auth,review);
 // Voz pode ser registrada como provisória para análise; sem vínculo verificável
 // com ticket Movidesk, nunca poderá ser aprovada nem compor pontuação oficial.
 if(!eligibility.ok&&review.channel==='chat')return fail(res,409,'Pontuação bloqueada: '+eligibility.reason+'. A avaliação não foi registrada.');
 // Insert triggers a critical alert in the SAME database transaction.
 const rows=await db(auth,'audit_monitoria_reviews',{on_conflict:'client_request_id'},
  'POST',review,{Prefer:'return=representation,resolution=ignore-duplicates'});
 const item=rows[0];
 if(!item){
  const duplicate=await db(auth,'audit_monitoria_reviews',{
   select:'id,critical_suspected,review_status',client_request_id:'eq.'+review.client_request_id,created_by:'eq.'+auth.userId,limit:'1'
  });
  if(!duplicate.length)return fail(res,409,'Monitoria duplicada ou indisponível');
  return res.status(200).json({ok:true,review:duplicate[0],duplicate:true});
 }
 return res.status(201).json({ok:true,review:{id:item.id,critical_suspected:item.critical_suspected,review_status:item.review_status},
  immediateInternalAlert:item.critical_suspected,officialScoreBlocked:review.channel==='voice',dispatchedEmail:false});
}
// Storage is private. Object paths are derived exclusively from validated review IDs.
const EVIDENCE_BUCKET='monitoria-chat-evidence';
// Provision through the official Storage API, only during an authorized upload.
async function ensureEvidenceBucket(auth){
 const endpoint=auth.base+'/storage/v1/bucket';
 const headers={...auth.svc,'Content-Type':'application/json'};
 const options={headers,redirect:'error',signal:AbortSignal.timeout(12000)};
 let result=await fetch(endpoint+'/'+EVIDENCE_BUCKET,options);
 if(result.status===404){
  const created=await fetch(endpoint,{...options,method:'POST',body:JSON.stringify({id:EVIDENCE_BUCKET,name:EVIDENCE_BUCKET,public:false,file_size_limit:3145728,allowed_mime_types:['application/pdf']})});
  if(!created.ok&&created.status!==409)throw Error('Armazenamento privado indisponível');
  result=await fetch(endpoint+'/'+EVIDENCE_BUCKET,options);
 }
 if(!result.ok)throw Error('Armazenamento privado indisponível');
 const bucket=await result.json();
 if(bucket.public!==false||Number(bucket.file_size_limit)!==3145728||!Array.isArray(bucket.allowed_mime_types)||bucket.allowed_mime_types.length!==1||bucket.allowed_mime_types[0]!=='application/pdf')throw Error('Configuração de segurança do armazenamento incompatível');
}
async function chatPdf(req,res,auth){
 if(!auth.admin)return fail(res,403,'Evidências disponíveis apenas para a Qualidade autorizada');
 const reviewId=str(req.query.reviewId,40);
 if(!isUuid(reviewId))return fail(res,400,'Monitoria inválida');
 const rows=await db(auth,'audit_monitoria_reviews',{select:'id,channel,source_id,collaborator_name,reviewer_name,monitored_at,score_approved',id:'eq.'+reviewId,limit:'1'});
 const review=rows[0];
 if(!review||review.channel!=='chat'||!/^\d{1,12}$/.test(String(review.source_id)))return fail(res,404,'Monitoria de chat não localizada');
 const path=EVIDENCE_BUCKET+'/'+reviewId.toLowerCase()+'.pdf';
 const url=auth.base+'/storage/v1/object/authenticated/'+path;
 if(req.method==='GET'){
  const result=await fetch(url,{headers:auth.svc,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!result.ok){
   const detail=await result.json().catch(()=>({}));
   const missing=result.status===404||(result.status===400&&(String(detail.statusCode)==='404'||detail.error==='not_found'));
   if(missing)return res.status(404).json({ok:false,code:'CHAT_PDF_NOT_STORED',error:'PDF não armazenado. Um extrato atual pode ser gerado.',review});
   return fail(res,503,'PDF vinculado indisponível');
  }
  const length=Number(result.headers.get('content-length')||0);
  if(length>3*1024*1024)return fail(res,413,'PDF excede o limite permitido');
  const reader=result.body?.getReader();if(!reader)return fail(res,503,'PDF indisponível');
  const chunks=[];let size=0;
  try{for(;;){const p=await reader.read();if(p.done)break;size+=p.value.byteLength;if(size>3*1024*1024){await reader.cancel();return fail(res,413,'PDF excede o limite permitido');}chunks.push(Buffer.from(p.value));}}finally{reader.releaseLock();}
  const pdf=Buffer.concat(chunks,size);
  if(pdf.subarray(0,5).toString()!=='%PDF-')return fail(res,502,'Arquivo armazenado inválido');
  res.setHeader('Content-Type','application/pdf');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Disposition','attachment; filename="chat-'+review.source_id+'.pdf"');
  return res.status(200).send(pdf);
 }
 if(String(req.body?.sourceId||'')!==String(review.source_id))return fail(res,409,'O chamado não corresponde à monitoria registrada');
 const raw=req.body?.pdfBase64;
 if(typeof raw!=='string'||raw.length>4*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return fail(res,400,'PDF inválido ou acima do limite');
 const pdf=Buffer.from(raw,'base64');
 if(pdf.length>3*1024*1024||pdf.subarray(0,5).toString()!=='%PDF-')return fail(res,400,'PDF inválido ou acima do limite');
 await ensureEvidenceBucket(auth);
 const result=await fetch(auth.base+'/storage/v1/object/'+path,{method:'POST',headers:{...auth.svc,'Content-Type':'application/pdf','x-upsert':'false'},body:pdf,redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!result.ok)return fail(res,result.status===409?409:503,'Não foi possível armazenar o PDF; verifique se já existe uma evidência vinculada');
 return res.status(201).json({ok:true,reviewId});
}
async function excludeReview(req,res,auth,body){
 if(!auth.admin)return fail(res,403,'Somente a Qualidade autorizada pode excluir monitorias');
 if(!isUuid(body.reviewId)||body.confirm!==true)return fail(res,400,'Confirme a exclusão da monitoria');
 const response=await fetch(auth.base+'/rest/v1/rpc/audit_monitoria_exclude_review',{method:'POST',headers:{...auth.svc,'Content-Type':'application/json'},body:JSON.stringify({p_review_id:body.reviewId,p_actor_id:auth.userId}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)return fail(res,503,'Não foi possível excluir a monitoria com segurança');
 const result=await response.json();
 if(!result?.ok)return fail(res,result?.code==='forbidden'?403:404,result?.code==='forbidden'?'Acesso não autorizado':'Monitoria não localizada');
 return res.status(200).json({ok:true,reviewId:body.reviewId,archived:true});
}
async function revise(req,res,auth,body){
 if(!auth.admin)return fail(res,403,'Revisão reservada à Qualidade');
 if(!isUuid(body.reviewId)||typeof body.expectedApprovedAt!=='string'||!Number.isFinite(Date.parse(body.expectedApprovedAt)))return fail(res,400,'Atualize a monitoria antes de editar');
 const rows=await db(auth,'audit_monitoria_reviews',{select:'*',id:'eq.'+body.reviewId,limit:'1'});
 const review=rows[0];
 if(!review||review.review_status!=='approved'||review.approved_at!==body.expectedApprovedAt)return fail(res,409,'Monitoria alterada ou indisponível. Atualize a consulta.');
 const eligibility=await ensureReviewEligible(auth,review);
 if(!eligibility.ok)return fail(res,409,'Revisão bloqueada: '+eligibility.reason+'.');
 let change;try{change=prepareApprovedRevision(review,body,auth.userId)}catch(e){return fail(res,400,e.message)}
 const result=await db(auth,'rpc/audit_monitoria_revise_approved',{},'POST',{
  p_review_id:review.id,p_actor_id:auth.userId,p_expected_approved_at:review.approved_at,
  p_reason:change.reason,p_criteria:change.criteria,p_score_suggested:change.scoreSuggested,
  p_score_approved:change.scoreApproved,p_notes:change.notes
 });
 if(!result?.ok)return fail(res,result?.code==='forbidden'?403:result?.code==='invalid'?400:409,'Revisão não concluída; atualize a monitoria.');
 return res.status(200).json(result);
}
async function approve(req,res,auth,body){
 if(!auth.admin)return fail(res,403,'A aprovação pertence à Qualidade');
 if(!isUuid(body.reviewId)||typeof body.confirmCritical!=='boolean')return fail(res,400,'Confirme a classificação crítica');
 const match=await db(auth,'audit_monitoria_reviews',{
  select:'id,channel,source_id,critical_suspected,score_suggested,review_status',
  id:'eq.'+body.reviewId,limit:'1'
 });
 const review=match[0];if(!review||review.review_status!=='provisional')return fail(res,409,'Monitoria inexistente ou já aprovada');
 const eligibility=await ensureReviewEligible(auth,review);
 if(!eligibility.ok)return fail(res,409,'Aprovação bloqueada: '+eligibility.reason+'.');
 const criticalConfirmed=review.critical_suspected&&body.confirmCritical;
 const approvedScore=criticalConfirmed?0:Number(body.score);
 if(!Number.isFinite(approvedScore)||approvedScore<0||approvedScore>100)
  return fail(res,400,'Nota aprovada inválida');
 const notes=str(body.notes,1800);
 const result=await db(auth,'audit_monitoria_reviews',{id:'eq.'+body.reviewId,review_status:'eq.provisional'},'PATCH',{
  review_status:'approved',score_approved:approvedScore,critical_confirmed:criticalConfirmed,
  approved_by:auth.userId,approved_at:new Date().toISOString(),reviewer_notes:notes
 },{Prefer:'return=representation'});
 if(result.length!==1)return fail(res,409,'Aprovação simultânea; atualize a monitoria');
 if(review.critical_suspected&&!criticalConfirmed){
  await db(auth,'audit_monitoria_alerts',{review_id:'eq.'+body.reviewId,status:'in.(unread,routing_pending)'},'PATCH',{
   status:'dismissed',manager_feedback:'Descartado após validação da Qualidade'
  },{Prefer:'return=minimal'});
 }
 return res.status(200).json({ok:true,reviewId:body.reviewId,scoreApproved:approvedScore,criticalConfirmed});
}
async function ack(req,res,auth,body){
 if(!isUuid(body.alertId))return fail(res,400,'Alerta inválido');
 const data=await db(auth,'audit_monitoria_alerts',{select:'id,manager_user_id,status',id:'eq.'+body.alertId,limit:'1'});
 const alert=data[0];if(!alert)return fail(res,404,'Alerta não localizado');
 if(!auth.admin&&alert.manager_user_id!==auth.userId)return fail(res,403,'Este alerta pertence a outro gestor');
 if(alert.status!=='unread')return fail(res,409,'Alerta não está pendente de ciência');
 const result=await db(auth,'audit_monitoria_alerts',{id:'eq.'+body.alertId,status:'eq.unread'},'PATCH',{
  status:'acknowledged',acknowledged_by:auth.userId,acknowledged_at:new Date().toISOString(),
  manager_feedback:str(body.notes,900)
 },{Prefer:'return=representation'});
 if(result.length!==1)return fail(res,409,'Alerta já tratado');
 return res.status(200).json({ok:true,alertId:body.alertId});
}
async function route(req,res,auth,body){
 if(!auth.admin)return fail(res,403,'Somente administradores configuram gestores');
 const sector=str(body.sector,100),managerId=str(body.managerUserId,40);
 if(!sector||!isUuid(managerId))return fail(res,400,'Setor ou identificador do gestor inválido');
 const eligible=await db(auth,'audit_users',{select:'user_id',user_id:'eq.'+managerId,is_active:'eq.true',limit:'1'});
 if(!eligible.length)return fail(res,400,'Gestor sem usuário ativo na Central');
 await db(auth,'audit_monitoria_manager_routes',{on_conflict:'sector'},'POST',
   {sector,manager_user_id:managerId,active:true},
   {Prefer:'resolution=merge-duplicates,return=representation'});
 const pending=await db(auth,'audit_monitoria_alerts',{sector:'eq.'+sector,status:'eq.routing_pending'},'PATCH',
  {manager_user_id:managerId,status:'unread'},
  {Prefer:'return=representation'});
 return res.status(200).json({ok:true,sector,assignedPending:pending.length,dispatchedEmail:false});
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!['GET','POST'].includes(req.method))return fail(res,405,'Método não permitido');
 try{
  const auth=await authenticate(req);
  if(auth.error)return fail(res,auth.status,auth.error);
  if(req.query.kind==='chatPdf')return await chatPdf(req,res,auth);
  if(req.method==='GET')return await list(req,res,auth);
  const body=req.body&&typeof req.body==='object'?req.body:{};
  if(JSON.stringify(body).length>85000)return fail(res,413,'Monitoria excede o tamanho permitido');
  if(body.action==='submit')return await submit(req,res,auth,body);
  if(body.action==='revise')return await revise(req,res,auth,body);
  if(body.action==='approve')return await approve(req,res,auth,body);
  if(body.action==='exclude')return await excludeReview(req,res,auth,body);
  if(body.action==='ack')return await ack(req,res,auth,body);
  if(body.action==='route')return await route(req,res,auth,body);
  return fail(res,400,'Operação inválida');
 }catch(e){return fail(res,503,'Serviço de monitoria indisponível. Confira a migração e as permissões');}
}

