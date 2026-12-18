import {triagePresentation} from './presentation.ts';
import {assertEmailDeliveryEnabled} from '../_shared/email-delivery-control.ts';

import config from '../../../config/intelligence-triage.json' with {type:'json'};
import {classify,summarize,filterExcludedTickets} from './model.mjs';
const env=(k:string)=>Deno.env.get(k)?.trim()||'';
const adminKey=()=>{try{const v=JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}').default;if(typeof v==='string'&&v.trim())return v.trim();}catch{}return env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');};
const adminHeaders=(key:string,extra:Record<string,string>={})=>({apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),...extra});
const json=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
async function db(path:string,method='GET',body?:unknown,prefer='return=representation'){
 const r=await fetch(env('SUPABASE_URL')+'/rest/v1/'+path,{method,headers:adminHeaders(adminKey(),{'Content-Type':'application/json',Prefer:prefer}),...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Database HTTP '+r.status);return await r.json();
}
async function md(params:Record<string,string>,allowMissing=false){
 if(!env('MOVIDESK_TOKEN'))throw Error('MOVIDESK_TOKEN ausente');
 const u=new URL('https://api.movidesk.com/public/v1/tickets');u.searchParams.set('token',env('MOVIDESK_TOKEN'));Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));
 const r=await fetch(u,{signal:AbortSignal.timeout(20000)});if(allowMissing&&r.status===404)return null;
 if(!r.ok)throw Error('Movidesk HTTP '+r.status);return await r.json();
}
async function provider(action:string,payload:Record<string,unknown>={}){
 const endpoint=validUrl(),secret=env('GMAIL_MAIL_SECRET');
 if(!secret)throw Error('Segredo do remetente corporativo indisponível');
 const post=async(data:Record<string,unknown>)=>{
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:secret,...data}),signal:AbortSignal.timeout(90000)});
  if(!response.ok)throw Error('Gmail Web App HTTP '+response.status);
  const result=await response.json();
  if(result.sucesso!==true)throw Error('Gmail Web App: '+String(result.erro||'recusado'));
  return result;
 };
 if(action==='triage_validate_html_only'){
  const html=String(payload.html||''),text=String(payload.texto||''),report=payload.report as any;
  if(html.length<30||html.length>250000||text.length<10||!Array.isArray(report?.items))throw Error('Conteúdo HTML/texto incompleto');
  const capabilities=await post({action:'capabilities'});
  if(capabilities.ccSupported!==true)throw Error('Remetente corporativo sem suporte a cópias');
  return {sucesso:true,sent:false,mailReady:true,htmlReady:true,htmlOnly:true,attachments:0,rows:report.items.length,manualReady:payload.manual===true};
 }
 if(action==='triage_send_html_only'){
  await assertEmailDeliveryEnabled(path=>db(path));
  const result=await post({email:String(payload.email||''),assunto:String(payload.assunto||''),texto:String(payload.texto||''),html:String(payload.html||''),cc:Array.isArray(payload.cc)?payload.cc:undefined});
  if(result.anexos!==0)throw Error('Envio com anexos bloqueado');
  const providerId='apps-script-html:'+String(await hashValue(String(payload.dispatchKey||''))).slice(0,24);
  return {sucesso:true,accepted:true,attachments:0,providerId};
 }
 throw Error('Ação de provedor não suportada');
}
async function excludedTicketIds(ids:string[]){
 const result=new Set<string>();
 const clean=ids.filter(x=>/^\\d{1,20}$/.test(x));
 const chunks:string[][]=[];
 for(let i=0;i<clean.length;i+=120)chunks.push(clean.slice(i,i+120));
 for(let i=0;i<chunks.length;i+=4){
  const pages=await Promise.all(chunks.slice(i,i+4).map(part=>{
   const values=part.map(x=>'"'+x+'"').join(',');
   return db('audit_reporting_excluded_ticket_ids?select=ticket_id&ticket_id=in.('+encodeURIComponent(values)+')');
  }));
  for(const page of pages)for(const row of page||[])result.add(String(row.ticket_id));
 }
 return result;
}

class UnavailableTriageTickets extends Error {}
async function snapshot(selectedIds?:string[]){
 const reference=new Date(),all:Record<string,unknown>[]=[],ids=new Set();
 for(let offset=0;!selectedIds&&offset<=10000;offset+=100){
  const page=await md({'$filter':"ownerTeam eq 'Inteligência' and serviceFirstLevel eq 'Triagem'",'$select':'id','$orderby':'id asc','$top':'100','$skip':String(offset)});
  if(!Array.isArray(page))throw Error('Listagem Movidesk inválida');
  for(const row of page){if(ids.has(String(row.id)))throw Error('Paginação Movidesk inconsistente');ids.add(String(row.id));}
  if(page.length<100)break;if(offset===10000)throw Error('Lista excede limite seguro');
 }
 // Consultar o detalhe atual e os históricos reais de todos os candidatos.
 const queue=selectedIds||[...ids];for(let off=0;off<queue.length;off+=3){
  const details=await Promise.all(queue.slice(off,off+3).map(async id=>{const t=await md({id:String(id)},!!selectedIds);if(!t&&selectedIds)return null;if(String(t.id)!==id)throw Error('Detalhe Movidesk inconsistente');return t;}));all.push(...details.filter(Boolean));
 }
 const excluded=await excludedTicketIds(all.map(t=>String(t.id)));
 const eligible=filterExcludedTickets(all,excluded);
 const eligibleIds=new Set(eligible.map(t=>String(t.id)));
 const excludedSelected=(selectedIds||[]).filter(id=>all.some(t=>String(t.id)===id)&&!eligibleIds.has(id));
 const items=eligible.map(t=>classify(t,reference.getTime())).filter(Boolean).sort((a,b)=>b.elapsedDays-a.elapsedDays||Number(a.id)-Number(b.id));
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:config.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(reference);
 const report={schema:'arquem-triage-v1',title:config.report,reference:reference.toISOString(),syncedAt:new Date().toISOString(),date:day,criteria:config.criteria,source:'Movidesk API + lista oficial de exclusões — estado e históricos consultados nesta execução',candidates:eligible.length,excludedCandidates:all.length-eligible.length,metrics:summarize(items),items};
 if(selectedIds){
  if(excludedSelected.length)throw new UnavailableTriageTickets('Chamados excluídos da auditoria; pontuação bloqueada: '+excludedSelected.map(id=>'#'+id).join(', ')+'.');
  const available=new Set(items.map(item=>String(item.id)));
  const unavailable=selectedIds.filter(id=>!available.has(id));
  if(unavailable.length)throw new UnavailableTriageTickets('Chamados indisponíveis na Triagem do Movidesk: '+unavailable.map(id=>'#'+id).join(', ')+'. Atualize a lista ou retire esses chamados da seleção e gere outra prévia.');
  return report;
 }
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(report))))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const [saved]=await db('audit_triage_snapshots','POST',{reference_date:day,report,sha256:hash});return {...report,snapshotId:saved.id,sha256:hash};
}
const esc=(x:unknown)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
async function send(report:any,prepared?:any,manual?:{to:string,cc:string[],selection:string}){
 await assertEmailDeliveryEnabled(path=>db(path));
 const prior=manual?[]:await db('audit_triage_dispatches?reference_date=eq.'+report.date+'&dispatch_key=like.intelligence-triage:*&select=email,status,gmail_id');
 if(!manual&&config.recipients.every(rec=>prior.some(row=>row.email===rec.email&&row.status==='sent')))
  return config.recipients.map(rec=>({email:rec.email,status:'already_sent',gmailId:prior.find(row=>row.email===rec.email).gmail_id}));
 const validationRecipient=manual?config.recipients.find(rec=>rec.email===manual.to):config.recipients[0];
 if(!validationRecipient)throw Error('Destinatário corporativo inválido');
 const validationPresentation=triagePresentation(report,validationRecipient);
 const validation=prepared||await provider('triage_validate_html_only',{
  report,email:validationRecipient.email,subject:validationPresentation.subject,
  texto:validationPresentation.text,html:validationPresentation.html,
  manual:!!manual,cc:manual?.cc||[]
 });
 if(validation.rows!==report.items.length||validation.htmlReady!==true||validation.mailReady!==true||
    validation.sent!==false||validation.htmlOnly!==true||validation.attachments!==0)
  throw Error('Validação do conteúdo HTML do e-mail não confirmada');
 const validationMetadata={...validation,htmlOnly:true,attachments:0};
 const results=[];
 for(const recipient of config.recipients.filter(rec=>!manual||rec.email===manual.to)){
  const key=manual?'intelligence-triage-manual:'+report.date+':'+recipient.email+':'+manual.selection:'intelligence-triage:'+report.date+':'+recipient.email;
  const claimed=await db('audit_triage_dispatches?on_conflict=dispatch_key','POST',{dispatch_key:key,reference_date:report.date,email:recipient.email,snapshot_id:report.snapshotId,status:'processing',attachment_validation:validationMetadata},'resolution=ignore-duplicates,return=representation');
  if(!claimed.length){const [prior]=await db('audit_triage_dispatches?dispatch_key=eq.'+encodeURIComponent(key));results.push({email:recipient.email,status:prior?.status==='sent'?'already_sent':prior?.status||'unconfirmed'});continue;}
  try{
   const {subject,text,html}=triagePresentation(report,recipient);
   const packet={email:recipient.email,assunto:subject,texto:text,html,dispatchKey:key,report};
   const result=await provider('triage_send_html_only',manual?{...packet,report:{...report,manual:undefined},manual:true,cc:manual.cc}:packet);
   if(result.attachments!==0||!result.providerId||result.accepted!==true)throw Error('Aceite do envio HTML incompleto');
   await db('audit_triage_dispatches?dispatch_key=eq.'+encodeURIComponent(key),'PATCH',{status:'sent',sent_at:new Date().toISOString(),provider_id:result.providerId,provider_result:result});
   results.push({email:recipient.email,status:'sent',providerId:result.providerId});
  }catch(e){await db('audit_triage_dispatches?dispatch_key=eq.'+encodeURIComponent(key),'PATCH',{status:'uncertain',error:String(e)});results.push({email:recipient.email,status:'uncertain'});}
 }
 return results;
}
const manualActions=['triage_manual_recipients','triage_manual_preview','triage_manual_send'];
const hashValue=async(value:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function manualAction(req:Request,body:any){
 if(body.action==='triage_manual_recipients')return json({ok:true,recipients:config.recipients});
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/i.test(auth))return json({ok:false,error:'Sessão administrativa indisponível.'},403);
 const actor=await hashValue(auth);
 if(body.action==='triage_manual_send'){
  if(typeof body.snapshotId!=='string'||!/^[0-9a-f-]{36}$/.test(body.snapshotId))return json({ok:false,error:'Gere uma nova prévia.'},400);
  const [saved]=await db('audit_triage_snapshots?id=eq.'+body.snapshotId);
  const manual=saved?.report?.manual;
  if(!manual||manual.actor!==actor||!(Date.now()-Date.parse(saved.created_at)<=1800000)||saved.attachment_preview?.htmlOnly!==true||saved.attachment_preview?.manualReady!==true)
   return json({ok:false,error:'Prévia indisponível ou expirada. Gere outra.'},409);
  const results=await send({...saved.report,snapshotId:saved.id,sha256:saved.sha256},saved.attachment_preview,manual);
  const result=results[0];
  if(!['sent','already_sent'].includes(result?.status))return json({ok:false,error:'Envio sem confirmação. Verifique o registro antes de tentar novamente.'},409);
  return json({ok:true,status:result.status});
 }
 const ids=Array.isArray(body.ids)?body.ids:[];
 const recipient=config.recipients.find(x=>x.email===body.to);
 const cc:string[]=Array.isArray(body.cc)?body.cc.map((x:unknown)=>typeof x==='string'?x.trim().toLowerCase():''):[];
 if(!recipient||!ids.length||ids.length>500||new Set(ids).size!==ids.length||ids.some((id:unknown)=>typeof id!=='string'||!/^\d{1,15}$/.test(id))||
    !Array.isArray(body.cc)||cc.length>10||new Set(cc).size!==cc.length||cc.some(x=>!/^[a-z0-9._%+-]+@arquem\.com\.br$/.test(x)||x===recipient.email))
  return json({ok:false,error:'Confira a seleção, o destinatário e os endereços corporativos em cópia.'},400);
 let report;
 try{report=await snapshot(ids)}
 catch(error){
  if(error instanceof UnavailableTriageTickets)return json({ok:false,error:error.message},409);
  throw error;
 }
 const {subject,text,html}=triagePresentation(report,recipient);
 const validation=await provider('triage_validate_html_only',{report,manual:true,email:recipient.email,cc,subject,texto:text,html});
 if(validation.manualReady!==true||validation.rows!==report.items.length||validation.sent!==false||
    validation.mailReady!==true||validation.htmlReady!==true||validation.htmlOnly!==true||validation.attachments!==0)
  return json({ok:false,error:'O serviço corporativo ainda não confirmou a prévia HTML e o suporte a cópia.'},503);
 const selection=await hashValue(JSON.stringify([...ids].sort()));
 const savedReport={...report,manual:{actor,to:recipient.email,cc,selection}};
 const sha256=await hashValue(JSON.stringify(savedReport));
 const deliveryPreview={...validation,htmlOnly:true,attachments:0};
 const [saved]=await db('audit_triage_snapshots','POST',{reference_date:report.date,report:savedReport,sha256,attachment_preview:deliveryPreview});
 return json({ok:true,snapshotId:saved.id,to:recipient.email,cc,subject,html,rows:report.items.length,htmlOnly:true});
}
Deno.serve(async req=>{
 if(req.method!=='POST')return json({ok:false},405);
 if(!env('REPORT_CRON_SECRET')||req.headers.get('x-report-secret')!==env('REPORT_CRON_SECRET'))return json({ok:false,error:'Não autorizado'},401);
 try{
  const body=await req.json();if(manualActions.includes(body.action))return await manualAction(req,body);
  if(!['preview','validate','send','scheduled'].includes(body.action))return json({ok:false,error:'Ação inválida'},400);
  if(body.action==='validate'){
   const [saved]=await db('audit_triage_snapshots?report->>manual=is.null&order=created_at.desc&limit=1');if(!saved)throw Error('Snapshot ausente');
   const report={...saved.report,snapshotId:saved.id,sha256:saved.sha256};
   const recipient=config.recipients[0],presentation=triagePresentation(report,recipient);
   const validation=await provider('triage_validate_html_only',{report,email:recipient.email,subject:presentation.subject,texto:presentation.text,html:presentation.html});
   if(validation.rows!==report.items.length||validation.htmlReady!==true||validation.htmlOnly!==true||validation.sent!==false)throw Error('Prévia HTML inválida');
   const deliveryPreview={...validation,htmlOnly:true,attachments:0};
   await db('audit_triage_snapshots?id=eq.'+saved.id,'PATCH',{attachment_preview:deliveryPreview});
   return json({ok:true,snapshotId:saved.id,rows:validation.rows,htmlReady:true,sent:false});
  }
  if(body.action==='scheduled'){
   const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:config.timezone,weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
   if(['Sat','Sun'].includes(parts.weekday)||parts.hour!=='09')return json({ok:true,skipped:'Fora do horário aprovado'});
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:config.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const holidays=await db('audit_email_holidays?holiday_date=eq.'+today+'&affects_delivery=eq.true&select=holiday_date');
   if(holidays.length)return json({ok:true,skipped:'Feriado cadastrado no calendário corporativo'});
  }
  let report,prepared;
  if(body.action==='send'&&body.snapshotId){
   if(!/^[0-9a-f-]{36}$/.test(body.snapshotId))throw Error('Snapshot inválido');
   const [saved]=await db('audit_triage_snapshots?id=eq.'+body.snapshotId);if(!saved||saved.report?.manual||Date.now()-Date.parse(saved.created_at)>1800000)throw Error('Snapshot ausente ou expirado');
   report={...saved.report,snapshotId:saved.id,sha256:saved.sha256};prepared=saved.attachment_preview;if(!prepared?.htmlOnly)throw Error('Prévia HTML não validada');
  }else report=await snapshot();
  if(body.action==='preview')return json({ok:true,report});
  const results=await send(report,prepared);return json({ok:results.every(x=>x.status==='sent'||x.status==='already_sent'),date:report.date,total:report.items.length,results});
 }catch(e){console.error('triage-report:',e instanceof Error?e.message:'Falha');return json({ok:false,error:e instanceof Error?e.message:'Falha'},500);}
});
