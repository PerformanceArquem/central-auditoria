import {triagePresentation} from './presentation.ts';
import {assertEmailDeliveryEnabled} from '../_shared/email-delivery-control.ts';
import {prepareReadReceipt,markReceiptDelivered,appendReceiptHtml} from '../_shared/read-receipts.ts';
import config from '../../../config/intelligence-triage.json' with {type:'json'};
import {classify,summarize} from './model.mjs';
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
 if(action==='triage_send')await assertEmailDeliveryEnabled(path=>db(path));
 const endpoint=new URL(env('GMAIL_WEBAPP_URL'));if(endpoint.hostname!=='script.google.com'||endpoint.protocol!=='https:'||!endpoint.pathname.endsWith('/exec'))throw Error('Web App corporativo inválido');
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:env('GMAIL_MAIL_SECRET'),action,...payload}),signal:AbortSignal.timeout(action==='triage_validate'&&payload.manual===true?90000:60000)});
 if(!r.ok)throw Error('Gmail Web App HTTP '+r.status);const result=await r.json();if(result.sucesso!==true)throw Error('Gmail Web App: '+String(result.erro||'recusado'));return result;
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
 const items=all.map(t=>classify(t,reference.getTime())).filter(Boolean).sort((a,b)=>b.elapsedDays-a.elapsedDays||Number(a.id)-Number(b.id));
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:config.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(reference);
 const report={schema:'arquem-triage-v1',title:config.report,reference:reference.toISOString(),syncedAt:new Date().toISOString(),date:day,criteria:config.criteria,source:'Movidesk API — estado e históricos consultados nesta execução',candidates:all.length,metrics:summarize(items),items};
 if(selectedIds){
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
 const validation=prepared||await provider('triage_validate',{report});
 if(validation.rows!==report.items.length||!validation.pdfBytes||!validation.xlsxBytes||validation.sent!==false||validation.mailReady!==true)throw Error('Validação dos anexos/envio corporativo não confirmada');
 const {files:validatedFiles,...validationMetadata}=validation;
 const results=[];
 for(const recipient of config.recipients.filter(rec=>!manual||rec.email===manual.to)){
  const key=manual?'intelligence-triage-manual:'+report.date+':'+recipient.email+':'+manual.selection:'intelligence-triage:'+report.date+':'+recipient.email;
  const claimed=await db('audit_triage_dispatches?on_conflict=dispatch_key','POST',{dispatch_key:key,reference_date:report.date,email:recipient.email,snapshot_id:report.snapshotId,status:'processing',attachment_validation:validationMetadata},'resolution=ignore-duplicates,return=representation');
  if(!claimed.length){const [prior]=await db('audit_triage_dispatches?dispatch_key=eq.'+encodeURIComponent(key));results.push({email:recipient.email,status:prior?.status==='sent'?'already_sent':prior?.status||'unconfirmed'});continue;}
  try{
   let {subject,text,html}=triagePresentation(report,recipient);
   const receipt=await prepareReadReceipt((path,init={})=>db(path,init.method||'GET',init.body?JSON.parse(String(init.body)):undefined,new Headers(init.headers).get('Prefer')||'return=representation'),
     env('SUPABASE_SERVICE_ROLE_KEY'),{dispatchKey:key,recipientName:recipient.name,from:report.date,to:report.date,source:'triage'},recipient.email,subject);
   text+=receipt.text;html=appendReceiptHtml(html,receipt.html);
   const packet={email:recipient.email,assunto:subject,texto:text,html,dispatchKey:key,report,files:validatedFiles};
   const result=await provider('triage_send',manual?{...packet,report:{...report,manual:undefined},manual:true,cc:manual.cc}:packet);
   if(result.anexos!==2||!result.providerId||result.accepted!==true)throw Error('Aceite corporativo/anexos incompleto');
   await markReceiptDelivered((path,init={})=>db(path,init.method||'GET',init.body?JSON.parse(String(init.body)):undefined),key)
     .catch(()=>console.error('Registro de leitura da triagem requer conferência; mensagem já aceita.'));
   await db('audit_triage_dispatches?dispatch_key=eq.'+encodeURIComponent(key),'PATCH',{status:'sent',sent_at:new Date().toISOString(),provider_id:result.providerId,provider_result:result});results.push({email:recipient.email,status:'sent',providerId:result.providerId});
  }catch(e){await db('audit_triage_dispatches?dispatch_key=eq.'+encodeURIComponent(key),'PATCH',{status:'uncertain',error:String(e)});results.push({email:recipient.email,status:'uncertain'});}
 }return results;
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
  if(!manual||manual.actor!==actor||!(Date.now()-Date.parse(saved.created_at)<=1800000)||saved.attachment_preview?.manualReady!==true)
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
 const validation=await provider('triage_validate',{report,manual:true,email:recipient.email,cc});
 if(validation.manualReady!==true||validation.rows!==report.items.length||validation.sent!==false||validation.mailReady!==true||
    !validation.pdfBytes||!validation.xlsxBytes||validation.files?.length!==2)
  return json({ok:false,error:'O serviço corporativo ainda não confirmou os anexos e o suporte a cópia.'},503);
 const selection=await hashValue(JSON.stringify([...ids].sort()));
 const savedReport={...report,manual:{actor,to:recipient.email,cc,selection}};
 const sha256=await hashValue(JSON.stringify(savedReport));
 const [saved]=await db('audit_triage_snapshots','POST',{reference_date:report.date,report:savedReport,sha256,attachment_preview:validation});
 const {subject,html}=triagePresentation(report,recipient);
 return json({ok:true,snapshotId:saved.id,to:recipient.email,cc,subject,html,rows:report.items.length,pdfBytes:validation.pdfBytes,xlsxBytes:validation.xlsxBytes});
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
   const validation=await provider('triage_validate',{report});
   if(validation.rows!==report.items.length||!validation.files||validation.sent!==false)throw Error('Anexos inválidos');
   await db('audit_triage_snapshots?id=eq.'+saved.id,'PATCH',{attachment_preview:validation});
   return json({ok:true,snapshotId:saved.id,rows:validation.rows,pdfBytes:validation.pdfBytes,xlsxBytes:validation.xlsxBytes,sent:false});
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
   report={...saved.report,snapshotId:saved.id,sha256:saved.sha256};prepared=saved.attachment_preview;if(!prepared)throw Error('Anexos não validados');
  }else report=await snapshot();
  if(body.action==='preview')return json({ok:true,report});
  const results=await send(report,prepared);return json({ok:results.every(x=>x.status==='sent'||x.status==='already_sent'),date:report.date,total:report.items.length,results});
 }catch(e){console.error('triage-report:',e instanceof Error?e.message:'Falha');return json({ok:false,error:e instanceof Error?e.message:'Falha'},500);}
});
