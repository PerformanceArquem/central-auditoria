// Isolated validation copy. Rejects every mode except read-only before authentication or provider calls.
import {robotProviderFetch,RobotRateLimit} from '../../../alert-center/robot-provider-fetch.mjs';
import {expandedPlan} from '../../../alert-center/robot-expanded-plan.mjs';
import {deliverRobotNote} from '../../../alert-center/robot-internal-delivery.mjs';
import {robotPersistence} from '../../../alert-center/robot-persistence-adapter.mjs';
import {robotMovideskTransport} from '../../../alert-center/robot-movidesk-transport.mjs';
const env=(k:string)=>Deno.env.get(k)?.trim()||'';
Deno.serve(async(req:Request)=>{
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(req.method!=='POST')return reply({error:'Método não permitido'},405);
 const probe=await req.clone().json().catch(()=>null);
 if(probe?.mode!=='read-only')return reply({error:'Prévia restrita a somente leitura'},403);
 try{
 const base=env('SUPABASE_URL'),anon=env('SUPABASE_ANON_KEY'),role=env('SUPABASE_SERVICE_ROLE_KEY'),token=env('MOVIDESK_TOKEN');
 if(!base||!anon||!role||!token)return reply({error:'Configuração indisponível'},503);
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer\s+\S+$/i.test(auth))return reply({error:'Sessão necessária'},401);
 const cronSecret=req.headers.get('x-robot-cron-secret');
 let scheduled=auth==='Bearer '+role;
 if(cronSecret){
 if(!/^[a-f0-9]{64}$/.test(cronSecret))return reply({error:'Acesso restrito'},403);
 const check=await fetch(base+'/rest/v1/rpc/audit_robot_verify_cron_secret',{method:'POST',headers:{apikey:role,Authorization:'Bearer '+role,'Content-Type':'application/json'},body:JSON.stringify({p_secret:cronSecret}),signal:AbortSignal.timeout(10000)});
 scheduled=check.ok&&(await check.json())===true;
 if(!scheduled)return reply({error:'Acesso restrito'},403);
 }
 let user: {id:string}|null=null;
 if(!scheduled){
 const userResponse=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:auth},signal:AbortSignal.timeout(10000)});
 if(!userResponse.ok)return reply({error:'Sessão inválida'},401);
 user=await userResponse.json();
 if(typeof user?.id!=='string')return reply({error:'Sessão inválida'},401);
 }
 const db=async(path:string,opts:RequestInit={})=>{
 const response=await fetch(base+'/rest/v1/'+path,{...opts,headers:{apikey:role,Authorization:'Bearer '+role,'Content-Type':'application/json'},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Consulta indisponível');
 return response.json();
 };
 const read=async(table:string,params:Record<string,string>)=>{
 const rows=await db(table+'?'+new URLSearchParams(params));
 if(!Array.isArray(rows))throw Error('Resposta inválida');return rows;
 };
 if(!scheduled){
 const admins=await read('audit_users',{user_id:'eq.'+user!.id,role:'eq.admin',is_active:'eq.true',select:'user_id',limit:'2'});
 if(admins.length!==1)return reply({error:'Acesso restrito'},403);
 }
 const body=await req.json().catch(()=>null);
 const id=String(body?.ticketId??'');
 const batch=body?.action==='batch';
 if(scheduled&&!batch)return reply({error:'Somente consulta coletiva agendada'},400);
 const cursor=body?.cursor??null;
 const allPages=body?.allPages===true;
 if(allPages&&(!scheduled||!batch))return reply({error:'Execução completa restrita ao servidor'},403);
 const real=false;
 if(real&&(!scheduled||!cronSecret||!batch||!allPages))return reply({error:'Execução real restrita ao agendamento autenticado'},403);
 if((body?.mode!=='read-only'&&!real)||(batch?(cursor!==null&&(typeof cursor!=='string'||!/^\d{1,12}$/.test(cursor))):!/^\d{1,12}$/.test(id)))return reply({error:'Consulta de homologação inválida'},400);
 // Resolve the authorized author from the existing profile; never accept an author from the request.
 const authors=await read('audit_movidesk_note_profiles',{display_name:'eq.Alan Reis',team_name:'eq.Qualidade',active:'eq.true',select:'movidesk_person_id,display_name,team_name',limit:'2'});
 if(authors.length!==1||!/^\d{1,20}$/.test(String(authors[0]?.movidesk_person_id??'')))return reply({error:'Perfil autorizado da Qualidade não confirmado'},503);
 const author={displayName:'Alan Reis',team:'Qualidade',verifiedProfile:true};
 const readPolicy=async(ticketId:string)=>{
 const [holidays,blocks]=await Promise.all([
 read('audit_email_holidays',{affects_delivery:'eq.true',select:'holiday_date',limit:'1000'}),
 read('audit_triage_lookup_review',{ticket_id:'eq.'+ticketId,resolved_at:'is.null',select:'ticket_id',limit:'2'})
 ]);
 return {complete:holidays.length<1000&&holidays.every(h=>/^\d{4}-\d{2}-\d{2}$/.test(h.holiday_date)),blocked:blocks.length>0,holidays:holidays.map(h=>h.holiday_date)};
 };
 const providerFetch=robotProviderFetch();
 const readTicket=async(ticketId:string)=>{
 const url=new URL('https://api.movidesk.com/public/v1/tickets');
 url.searchParams.set('token',token);url.searchParams.set('id',ticketId);
 const response=await providerFetch(url,{method:'GET',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Chamado não confirmado');
 return response.json();
 };
 // Wire authorized identity and final evidence validation; keep execution locked until homologation.
 const deliveryEnabled=real;
 const withinWindow=()=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date());return Number(p)===9||Number(p)===10;};
 const dayAt=(now:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 if(real){const today=dayAt(new Date());const policy=await readPolicy('0');if(!withinWindow()||!policy.complete||policy.holidays.includes(today)||[0,6].includes(new Date(today+'T12:00:00Z').getUTCDay()))return reply({error:'Fora da janela autorizada'},403);}
 const validateBeforeWrite=async(ticket:Record<string,unknown>,note:{ticketId:string,text:string,marker:string,ownerId?:string})=>{
 const policy=await readPolicy(note.ticketId);
 if(!withinWindow()||!policy.complete||policy.blocked)return false;
 const today=dayAt(new Date());
 if(policy.holidays.includes(today)||[0,6].includes(new Date(today+'T12:00:00Z').getUTCDay()))return false;
 const plan=expandedPlan(ticket,{now:new Date().toISOString(),today,holidays:policy.holidays,complete:true});
 return plan!==null&&plan.ticketId===note.ticketId&&plan.ownerId===note.ownerId&&note.marker==='CENTRAL-ROBOT-NOTE:'+note.ticketId+':'+today&&note.text===plan.text+'\n\n'+note.marker;
 };
 const writeInternal=robotMovideskTransport({token,agentId:String(authors[0].movidesk_person_id),enabled:deliveryEnabled,fetcher:providerFetch,validateBeforeWrite});
 const readAndEvaluate=async(ticketId:string)=>{
 const policy=await readPolicy(ticketId);
 if(!policy.complete||policy.blocked)return {plan:null};
 const ticket=await readTicket(ticketId);
 if(String(ticket?.id)!==ticketId)return {plan:null};
 const now=new Date();
 return {plan:expandedPlan(ticket,{now:now.toISOString(),today:dayAt(now),holidays:policy.holidays,complete:true})};
 };
 const executor={preview:readAndEvaluate,execute:(ticketId:string)=>deliverRobotNote(ticketId,{enabled:deliveryEnabled,readAndEvaluate,...robotPersistence(db),writeInternal})};
 if(batch){
 let currentCursor=cursor;
 const started=Date.now();
 const rows: {ticketId:string,plan:unknown,review:boolean,deliveryStatus?:string}[]=[];
 let pages=0;
 do {
 const sectors=['Suporte','Qualidade','Testes (QA)','Sucesso do Cliente','Implantação','Treinamento'];
 // Query the provider directly, using a numeric keyset rather than a mutable offset.
 const url=new URL('https://api.movidesk.com/public/v1/tickets');
 url.searchParams.set('token',token);
 url.searchParams.set('$select','id,ownerTeam,status,justification,baseStatus');
 const sectorFilter=sectors.map(s=>"ownerTeam eq '"+s.replaceAll("'","''")+"'").join(' or ');
 const clauses=["("+sectorFilter+")","(baseStatus eq 'New' or baseStatus eq 'InAttendance' or baseStatus eq 'Stopped')"];
 if(currentCursor!==null)clauses.push('id gt '+currentCursor);
 url.searchParams.set('$filter',clauses.join(' and '));
 url.searchParams.set('$orderby','id asc');
 url.searchParams.set('$top','6');
 const response=await providerFetch(url,{method:'GET',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)return reply({error:'Consulta direta Movidesk indisponível',providerStatus:response.status},502);
 const candidates=await response.json();
 if(!Array.isArray(candidates)||candidates.length>6)throw Error('Lista Movidesk inválida');
 const allIds=candidates.map(x=>String(x.id));
 if(allIds.some((x,i)=>!/^\d{1,12}$/.test(x)||(i>0&&Number(x)<=Number(allIds[i-1]))||(currentCursor!==null&&Number(x)<=Number(currentCursor))))throw Error('Paginação direta inválida');
 const ids=allIds.slice(0,5);
 for(const ticketId of ids){
 try{const result=await executor.preview(ticketId);if(real&&result.plan){const outcome=await executor.execute(ticketId);rows.push({ticketId,plan:result.plan,review:!['confirmed','duplicate-or-blocked'].includes(outcome.status),deliveryStatus:outcome.status});}else rows.push({ticketId,plan:result.plan,review:false});}
 catch(error){
 if(error instanceof RobotRateLimit){
  if(!rows.length)return reply({error:'Limite do Movidesk; consulta pausada',retryAfterMs:error.retryAfterMs},429);
  return reply({ok:true,mode:real?'execute':'read-only',deliveryEnabled,coverage:'live-provider-page',author,rows,nextCursor:rows[rows.length-1].ticketId,pages:1,complete:false,paused:true,retryAfterMs:error.retryAfterMs});
 }
 rows.push({ticketId,plan:null,review:true});}
 }
 pages++;
 currentCursor=candidates.length>5?ids[ids.length-1]:null;
 }while(allPages&&currentCursor!==null&&pages<1&&Date.now()-started<60000);
 return reply({ok:true,mode:real?'execute':'read-only',deliveryEnabled,coverage:'live-provider-page',author,rows,nextCursor:currentCursor,pages,complete:currentCursor===null});
 }
 const result=await executor.preview(id);
 return reply({ok:true,deliveryEnabled:false,mode:'read-only',author,plan:result.plan});
 }catch(error){if(error instanceof RobotRateLimit)return reply({error:'Limite do Movidesk; consulta pausada',retryAfterMs:error.retryAfterMs},429);return reply({error:'Execução interrompida; consulte o histórico antes de repetir'},502);}
});
