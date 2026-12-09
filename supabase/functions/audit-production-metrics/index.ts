const EMAIL = "performance@arquem.com.br";
const ZONE = "America/Sao_Paulo";
const env = (n: string) => Deno.env.get(n)?.trim() || "";
const BASE = env("SUPABASE_URL").replace(/\/$/, "");
const ANON = env("SUPABASE_ANON_KEY");
const SERVICE = env("SUPABASE_SERVICE_ROLE_KEY");
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store, private" }
});
const fail = (status: number, error: string) => json({ ok: false, error }, status);
const norm = (x: unknown) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const name = (x: any) => typeof x === "string" ? x : String(x?.businessName || x?.name || x?.organization?.businessName || x?.organization?.name || "");
const sDate = (x: unknown) => String(x || "").slice(0, 10);
const addDays = (s: string, n: number) => new Date(Date.parse(s + "T12:00:00Z") + n * 86400000).toISOString().slice(0,10);
const dayDiff = (a: string, b: string) => Math.max(0, Math.floor((Date.parse(b+"T12:00:00Z") - Date.parse(a+"T12:00:00Z")) / 86400000));
const workDays = (a: string, b: string) => { let n=0; for(let d=a;d<=b;d=addDays(d,1)){const w=new Date(d+"T12:00:00Z").getUTCDay();if(w>0&&w<6)n++;}return n; };
const todayBR = () => new Intl.DateTimeFormat("en-CA",{timeZone:ZONE,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());

async function authenticate(request: Request) {
  const authorization=request.headers.get("authorization")||"";
  if(!/^Bearer\s+\S+$/i.test(authorization)) return {ok:false as const,status:401,error:"Faça login para consultar os indicadores."};
  if(!BASE||!ANON||!SERVICE) return {ok:false as const,status:503,error:"Configuração Supabase indisponível."};
  const auth=await fetch(BASE+"/auth/v1/user",{headers:{apikey:ANON,Authorization:authorization},signal:AbortSignal.timeout(12000)});
  if(!auth.ok)return {ok:false as const,status:401,error:"Sessão inválida ou expirada."};
  const user=await auth.json();
  if(!user?.id||String(user.email||"").toLowerCase()!==EMAIL||!user.email_confirmed_at)return {ok:false as const,status:403,error:"Usuário sem acesso."};
  const acl=await fetch(BASE+"/rest/v1/audit_users?select=role,is_active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{
    headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(12000)
  });
  if(!acl.ok)return {ok:false as const,status:503,error:"Não foi possível validar o perfil administrativo."};
  const roles=await acl.json();
  if(!Array.isArray(roles)||!roles.some((r:any)=>String(r.role).toLowerCase()==="admin"&&r.is_active!==false))return {ok:false as const,status:403,error:"Somente administradores podem consultar estes indicadores."};
  return {ok:true as const};
}

async function rows(table:string,select:string,params:Record<string,string>={},max=20000) {
  const PAGE=1000,out:any[]=[];
  for(let offset=0;offset<max;offset+=PAGE){
    const u=new URL(BASE+"/rest/v1/"+table);u.searchParams.set("select",select);u.searchParams.set("limit",String(PAGE));u.searchParams.set("offset",String(offset));
    for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
    const response=await fetch(u,{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new Error("Consulta de dados indisponível ("+table+").");
    const batch=await response.json();if(!Array.isArray(batch))throw new Error("Resposta inválida.");
    out.push(...batch);if(batch.length<PAGE)return out;
  }
  throw new Error("Consulta excedeu o limite seguro de registros.");
}

const typeOf=(s:string)=>/^\s*(T[1-4])(?=\D|$)/i.exec(s)?.[1]?.toUpperCase()||null;
const ticketDate=(s:any)=>{const v=String(s||"");if(!v)return NaN;return Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(v)?v:v+"Z");};
function makeTriageItems(source:any[],now=new Date()){
 const output:any[]=[];const instant=now.getTime();
 for(const t of source){
  const p=t.payload||{},subject=String(p.subject||""),type=typeOf(subject);
  if(!type||norm(p.ownerTeam)!=="inteligencia"||norm(p.serviceFirstLevel)!=="triagem")continue;
  const state=norm(p.baseStatus),status=norm(p.status);
  if(t.closed_at_source||p.isDeleted===true||/^(closed|resolved|canceled|cancelled)$/.test(state)||/fechad|cancelad|concluid|resolvid|encerrad|finalizad/.test(status))continue;
  const histories=Array.isArray(p.ownerHistories)?p.ownerHistories:[];
  const last=histories.filter((h:any)=>norm(h?.ownerTeam)==="inteligencia").map((h:any)=>ticketDate(h.changedDate)).filter(Number.isFinite).sort((a:number,b:number)=>b-a)[0];
  if(!Number.isFinite(last)||last>instant)continue;
  const opened=ticketDate(t.created_at_source||p.createdDate),queueDays=Math.floor((instant-last)/86400000);
  if(queueDays<0)continue;
  const client=Array.isArray(p.clients)?p.clients[0]:null,synced=ticketDate(t.source_synced_at);
  const id=String(t.ticket_id||p.id||"");
  output.push({id,type,subject,client:name(client)||"Não identificado",status:String(p.status||"—"),queueSince:new Date(last).toISOString(),queueDays,
   opened:Number.isFinite(opened)?new Date(opened).toISOString():null,ageDays:Number.isFinite(opened)?Math.floor((instant-opened)/86400000):null,
   forecast:String(p.slaSolutionDate||"").trim()||null,owner:name(p.owner)||"Não atribuído",syncedAt:Number.isFinite(synced)?new Date(synced).toISOString():null,
   nextStep:"A validar com a Inteligência",url:"https://arquem.movidesk.com/Ticket/Edit/"+encodeURIComponent(id)});
 }
 return output.sort((a,b)=>b.queueDays-a.queueDays||Date.parse(a.queueSince)-Date.parse(b.queueSince)||Number(a.id)-Number(b.id));
}
async function triageReport(now=new Date()){
 const source=await rows("audit_direct_tickets","ticket_id,payload,created_at_source,closed_at_source,source_synced_at",{
  "payload->>ownerTeam":"eq.Inteligência","payload->>serviceFirstLevel":"eq.Triagem","closed_at_source":"is.null"
 });
 const items=makeTriageItems(source,now);
 return {ok:true,generatedAt:now.toISOString(),source:"Supabase · Movidesk sincronizado",
  criteria:"T1–T4; serviço Triagem; equipe Inteligência; não encerrados",
  caveat:"T1–T4 não confirma transferência para Produção; validar encaminhamento.",
  queueBasis:"Última entrada na equipe Inteligência, via histórico de responsáveis.",total:items.length,items};
}

async function productionReport(now=new Date()){
 const today=todayBR(),from=today.slice(0,7)+"-01",prevTo=addDays(from,-1),prevFrom=prevTo.slice(0,7)+"-01";
 const [tickets,appointments,syncRows]=await Promise.all([
  rows("audit_direct_tickets","ticket_id,payload,created_at_source,closed_at_source,last_update_source",{"payload->>ownerTeam":"eq.Produção - CPO"}),
  rows("audit_direct_appointments","appointment_key,ticket_id,collaborator_name,sector,activity,appointment_date,duration_minutes"),
  rows("audit_recent_reconcile_state","is_completed,last_error,last_success_at,period_start,period_end",{id:"eq.1"},1000)
 ]);
 const isProd=(x:any)=>/\bproducao\b|\bcpo\b/.test(norm(x));
 const isClosed=(x:any)=>/fechad|concluid|resolvid|encerrad|cancelad|finalizad/.test(norm(x));
 const relevant=appointments.filter((a:any)=>isProd(a.sector)||tickets.some((t:any)=>String(t.ticket_id)===String(a.ticket_id)));
 const details=new Map(tickets.map((t:any)=>[String(t.ticket_id),t]));
 const appByTicket=new Map<string,any>();
 for(const a of relevant){const id=String(a.ticket_id),r=appByTicket.get(id)||{minutes:0,entries:0,people:new Set(),last:""};
  r.minutes+=Math.max(0,Number(a.duration_minutes)||0);r.entries++;r.people.add(name(a.collaborator_name));if(a.appointment_date>r.last)r.last=a.appointment_date;appByTicket.set(id,r);}
 const prodTickets=tickets.map((t:any)=>{const v=t.payload||{},id=String(t.ticket_id),created=sDate(t.created_at_source||v.createdDate),updated=sDate(t.last_update_source||v.lastUpdate)||created;
  const client=v.clients?.[0],sla=sDate(v.slaSolutionDate||v.dueDate||v.forecastDate||v.expectedDate);
  return {id,subject:String(v.subject||"Sem assunto"),category:String(v.category||v.serviceFirstLevel||"Geral"),client:name(client?.organization)||name(client)||"Não informado",
   owner:name(v.owner)||"Não atribuído",status:String(v.status||"—"),created,updated,sla,closed:isClosed(v.status)||Boolean(t.closed_at_source),history:appByTicket.get(id)};});
 const aggregate=(a:string,b:string)=>{
  const subset=relevant.filter((x:any)=>x.appointment_date>=a&&x.appointment_date<=b);
  let minutes=0;const people=new Map(),tk=new Map(),dates=new Map(),dayPeople=new Map();
  for(const x of subset){const m=Math.max(0,Number(x.duration_minutes)||0),person=name(x.collaborator_name)||"Não informado",id=String(x.ticket_id),day=String(x.appointment_date);minutes+=m;
   const p=people.get(person)||{name:person,minutes:0,appointments:0,tickets:new Set()};p.minutes+=m;p.appointments++;p.tickets.add(id);people.set(person,p);
   const t=tk.get(id)||{id,minutes:0,appointments:0,collaborators:new Set()};t.minutes+=m;t.appointments++;t.collaborators.add(person);tk.set(id,t);
   const d=dayPeople.get(day+"|"+person)||{date:day,person,minutes:0};d.minutes+=m;dayPeople.set(day+"|"+person,d);dates.set(day,(dates.get(day)||0)+1);}
  const work=workDays(a,b),peopleRows=[...people.values()].map((p:any)=>({...p,tickets:p.tickets.size})).sort((x:any,y:any)=>y.minutes-x.minutes);
  const tasks=[...tk.values()].map((t:any)=>({...t,collaborators:[...t.collaborators].join(", "),subject:details.get(t.id)?.payload?.subject||"Sem assunto",
   category:details.get(t.id)?.payload?.category||"Geral",status:details.get(t.id)?.payload?.status||"—"})).sort((x:any,y:any)=>y.minutes-x.minutes);
  const dailyRows=[...dayPeople.values()].sort((x:any,y:any)=>y.date.localeCompare(x.date)||y.minutes-x.minutes).slice(0,150).map((d:any)=>{
   const w=new Date(d.date+"T12:00:00Z").getUTCDay(),workday=w>0&&w<6,ref=workday?480:0,minimum=workday?384:0;
   return {...d,workday,referenceMinutes:ref,minimumMinutes:minimum,percent:ref?Math.round(d.minutes/ref*100):null,minimumGap:workday?Math.max(0,minimum-d.minutes):null,
    journeyGap:workday?Math.max(0,ref-d.minutes):null,extraMinutes:workday?Math.max(0,d.minutes-ref):null,status:!workday?"Dia não útil":d.minutes<minimum?"Abaixo do mínimo":d.minutes<ref?"Dentro do mínimo":"Jornada atingida"};});
  return {minutes,appointments:subset.length,tickets:tk.size,people:people.size,workingDays:work,minutesPerWorkday:work?Math.round(minutes/work):0,peopleRows,tasks,dailyRows,dates};
 };
 const current=aggregate(from,today),previous=aggregate(prevFrom,prevTo),open=prodTickets.filter(t=>!t.closed),overdue=open.filter(t=>t.sla&&t.sla<today),
  stalled=open.filter(t=>t.updated&&dayDiff(t.updated,today)>=7),old=open.filter(t=>t.created&&dayDiff(t.created,today)>=90),
  withoutForecast=open.filter(t=>t.created&&dayDiff(t.created,today)>=30&&!t.sla),withoutAppointment=open.filter(t=>!t.history?.last||dayDiff(t.history.last,today)>=30);
 const toAlert=(t:any)=>({id:t.id,subject:t.subject,client:t.client,owner:t.owner,status:t.status,sla:t.sla,ageDays:dayDiff(t.updated||t.created,today),daysWithoutAction:dayDiff(t.updated||t.created,today)});
 const toLegacy=(t:any)=>({...toAlert(t),ageDays:dayDiff(t.created,today),lastAppointment:t.history?.last||null,noAppointmentEver:!t.history?.last,daysWithoutAppointment:t.history?.last?dayDiff(t.history.last,today):null,withoutForecast:!t.sla});
 const highProjects=current.tasks.filter((t:any)=>/projeto|melhoria|integrac|desenvolv/i.test(norm(t.subject+" "+t.category))).slice(0,30);
 const weekdays=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"],weekdayStats=new Map();
 for(const [date,n] of current.dates){const w=new Date(date+"T12:00:00Z").getUTCDay();weekdayStats.set(w,(weekdayStats.get(w)||0)+n);}
 const countByWeekday=new Map();for(let d=from;d<=today;d=addDays(d,1)){const w=new Date(d+"T12:00:00Z").getUTCDay();countByWeekday.set(w,(countByWeekday.get(w)||0)+1);}
 const rec=syncRows[0]||{},sync={completed:rec.is_completed===true,last_error:rec.last_error||null,last_success_at:rec.last_success_at||null,period_start:rec.period_start||null,period_end:rec.period_end||null};
 return {ok:true,from,to:today,previousFrom:prevFrom,previousTo:prevTo,current:{...current,dates:undefined},previous:{...previous,dates:undefined,dailyRows:undefined,tasks:undefined},
  alertMetrics:{open:open.length,overdue:overdue.length,stalled:stalled.length,withoutSla:open.filter(t=>!t.sla).length},
  alerts:{overdue:overdue.slice(0,35).map(toAlert),stalled:stalled.slice(0,35).map(toAlert)},projects:highProjects,gaps:[],hourly:[],
  weekdays:weekdays.map((weekday,i)=>({weekday,count:weekdayStats.get(i)||0,days:countByWeekday.get(i)||0,average:(countByWeekday.get(i)||0)?Number(((weekdayStats.get(i)||0)/countByWeekday.get(i)).toFixed(1)):0})),
  dailyRows:current.dailyRows,legacyAlerts:{counts:{old90:old.length,withoutForecast30:withoutForecast.length,withoutAppointment30:withoutAppointment.length,withoutAction7:stalled.length},
   old:old.slice(0,100).map(toLegacy),withoutForecast:withoutForecast.slice(0,100).map(toLegacy),withoutAppointment:withoutAppointment.slice(0,100).map(toLegacy),withoutAction:stalled.slice(0,100).map(toLegacy)},
  partial:sync.completed!==true||Boolean(sync.last_error),generatedAt:new Date().toISOString(),source:"Supabase — apontamentos e chamados consolidados",
  limitations:"Horários intradiários não disponíveis nas tabelas consolidadas; picos e intervalos não são inferidos."};
}

Deno.serve(async (request: Request) => {
 if(request.method!=="GET")return fail(405,"Método não permitido.");
 const mode=new URL(request.url).searchParams.get("mode");
 if(mode==="zenvia"){
  const authorization=request.headers.get("authorization")||"";
  if(!/^Bearer\\s+\\S+$/i.test(authorization))return fail(401,"Faça login para consultar as métricas de voz.");
  try{
   return await fetch(BASE+"/functions/v1/zenvia-voice-metrics"+new URL(request.url).search,{
    method:"GET",headers:{apikey:ANON,Authorization:authorization},signal:AbortSignal.timeout(45000)
   });
  }catch{return fail(502,"Não foi possível acessar a API de métricas de voz.");}
 }
 const auth=await authenticate(request);if(!auth.ok)return fail(auth.status,auth.error);
 try{
  if(mode==="triage")return json(await triageReport());
  return json(await productionReport());
 }catch(error){
  console.error("audit-production-metrics",String((error as any)?.message||error).slice(0,220));
  return fail(502,(error as any)?.name==="AbortError"?"Consulta excedeu o tempo limite.":"Não foi possível atualizar os indicadores.");
 }
});