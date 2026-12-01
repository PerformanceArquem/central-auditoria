import {reviseRobotAction} from '../../../alert-center/robot-history-reformat.mjs';
import {robotProviderFetch} from '../../../alert-center/robot-provider-fetch.mjs';
const env=k=>Deno.env.get(k)||'';
Deno.serve(async req=>{
 const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(req.method!=='POST')return reply({error:'Método inválido'},405);
 try{
 const base=env('SUPABASE_URL'),role=env('SUPABASE_SERVICE_ROLE_KEY'),token=env('MOVIDESK_TOKEN'),secret=req.headers.get('x-robot-cron-secret');
 if(!secret||!/^[a-f0-9]{64}$/.test(secret))return reply({error:'Acesso restrito'},403);
 const db=async(path,options={})=>{
  const r=await fetch(base+'/rest/v1/'+path,{...options,headers:{apikey:role,Authorization:'Bearer '+role,'Content-Type':'application/json'},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Consulta indisponível');return r.json();
 };
 if(await db('rpc/audit_robot_verify_cron_secret',{method:'POST',body:JSON.stringify({p_secret:secret})})!==true)return reply({error:'Acesso restrito'},403);
 const body=await req.json();
 if(!['preview','execute','inspect'].includes(body.mode)||body.day!=='2026-12-01'||!Array.isArray(body.notes)||body.notes.length<1||body.notes.length>4)return reply({error:'Lote inválido'},400);
 const profiles=await db('audit_movidesk_note_profiles?display_name=eq.Alan%20Reis&team_name=eq.Qualidade&active=eq.true&select=movidesk_person_id');
 if(profiles.length!==1)throw Error('Autor não confirmado');
 const authorId=String(profiles[0].movidesk_person_id),provider=robotProviderFetch();
 const url=id=>{const u=new URL('https://api.movidesk.com/public/v1/tickets');u.searchParams.set('token',token);u.searchParams.set('id',id);return u;};
 const readTicket=async id=>{const r=await provider(url(id),{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Consulta Movidesk indisponível');return r.json();};
 const patchAction=async(id,action)=>{const r=await provider(url(id),{method:'PATCH',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({actions:[action]}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Movidesk HTTP '+r.status);};
 const rows=[];
 if(body.mode==='inspect'){
 for(const n of body.notes){const ticket=await readTicket(String(n.ticketId));rows.push({ticketId:String(n.ticketId),actions:ticket.actions.filter(a=>String(a.createdBy?.id)===authorId).map(a=>({id:a.id,type:a.type,createdDate:a.createdDate,authorId:a.createdBy?.id,description:a.description,htmlDescription:a.htmlDescription,timeAppointments:a.timeAppointments,attachments:a.attachments}))});}
 return reply({ok:true,mode:'inspect',rows});
 }
 for(const n of body.notes){
  try{rows.push(await reviseRobotAction({ticketId:String(n.ticketId),snapshot:n.snapshot,day:body.day,authorId,mode:body.mode,readTicket,patchAction}));}
  catch{rows.push({ticketId:String(n.ticketId),status:'blocked',reason:'query-unavailable'});}
 }
 return reply({ok:true,mode:body.mode,rows});
 }catch{return reply({error:'Revisão interrompida; confira o histórico antes de repetir'},502);}
});
