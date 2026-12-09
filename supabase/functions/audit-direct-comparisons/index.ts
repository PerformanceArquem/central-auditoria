const EMAIL="performance@arquem.com.br";
const BASE=(Deno.env.get("SUPABASE_URL")||"").replace(/\/$/,"");
const ANON=Deno.env.get("SUPABASE_ANON_KEY")||"";
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store, private"}});
async function authorize(request:Request){
 const authorization=request.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization))return {status:401,error:"Faça login para consultar os dados."};
 if(!BASE||!ANON||!SERVICE)return {status:503,error:"Configuração Supabase indisponível."};
 const auth=await fetch(BASE+"/auth/v1/user",{headers:{apikey:ANON,Authorization:authorization},signal:AbortSignal.timeout(12000)});
 if(!auth.ok)return {status:401,error:"Sessão inválida ou expirada."};
 const user=await auth.json();
 if(String(user.email||"").toLowerCase()!==EMAIL||!user.email_confirmed_at)return {status:403,error:"Usuário sem acesso."};
 const acl=await fetch(BASE+"/rest/v1/audit_users?select=role,is_active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(12000)});
 if(!acl.ok)return {status:503,error:"Não foi possível verificar o perfil."};
 const roles=await acl.json();
 if(!Array.isArray(roles)||!roles.some((r:any)=>String(r.role).toLowerCase()==="admin"&&r.is_active!==false))return {status:403,error:"A visualização consolidada requer perfil administrador."};
 return null;
}
async function fetchRows(table:string,columns:string){
 const found:any[]=[];const max=100000,page=1000;
 for(let offset=0;offset<max;offset+=page){
  const u=new URL(BASE+"/rest/v1/"+table);u.searchParams.set("select",columns);u.searchParams.set("limit",String(page));u.searchParams.set("offset",String(offset));
  const r=await fetch(u,{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw new Error("Consulta indisponível: "+table);
  const batch=await r.json();if(!Array.isArray(batch))throw new Error("Resposta inválida: "+table);
  found.push(...batch);if(batch.length<page)return {rows:found,truncated:false};
 }
 return {rows:found,truncated:true};
}
const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"});
function readPeriod(value:string){
 if(!value)return null;const date=new Date(value);if(!Number.isFinite(date.getTime()))return null;
 const parts=Object.fromEntries(fmt.formatToParts(date).map(p=>[p.type,p.value]));return [Number(parts.year),Number(parts.month)];
}
Deno.serve(async(request:Request)=>{
 if(request.method!=="GET")return json({error:"Método não permitido."},405);
 const denied=await authorize(request);if(denied)return json({error:denied.error},denied.status);
 try{
  const [appointments,tickets]=await Promise.all([
   fetchRows("audit_direct_appointments","appointment_date,ticket_id,duration_minutes"),
   fetchRows("audit_direct_tickets","ticket_id,created_at_source")
  ]);
  const monthly=new Map<string,any>(),annual=new Map<string,any>();
  const bucket=(map:Map<string,any>,key:string,year:number,month?:number)=>{
   if(!map.has(key))map.set(key,{year,...(month===undefined?{}:{month}),minutes:0,entries:0,opened:0,ticketIds:new Set<string>()});
   return map.get(key);
  };
  for(const item of appointments.rows){
   const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(item.appointment_date||"");if(!m)continue;
   const year=Number(m[1]),month=Number(m[2]),duration=Number(item.duration_minutes)||0,id=String(item.ticket_id||"");
   for(const b of [bucket(monthly,year+"-"+month,year,month),bucket(annual,String(year),year)]){b.minutes+=duration;b.entries++;if(id)b.ticketIds.add(id);}
  }
  for(const item of tickets.rows){const p=readPeriod(item.created_at_source);if(!p)continue;const [year,month]=p;bucket(monthly,year+"-"+month,year,month).opened++;bucket(annual,String(year),year).opened++;}
  const normalize=(list:Map<string,any>)=>[...list.values()].map(({ticketIds,...b})=>({...b,tickets:ticketIds.size})).sort((a,b)=>a.year-b.year||(a.month||0)-(b.month||0));
  const syncResult=await fetch(BASE+"/rest/v1/audit_direct_sync_state?select=next_offset,processed_tickets,completed,last_error,updated_at&job_name=eq.movidesk_backfill&limit=1",{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(10000)}).catch(()=>null);
  const sync=syncResult?.ok?await syncResult.json():[];
  return json({ok:true,monthly:normalize(monthly),annual:normalize(annual),sync:Array.isArray(sync)?sync[0]||null:null,
   totals:{appointments:appointments.rows.length,tickets:tickets.rows.length},truncated:appointments.truncated||tickets.truncated,generatedAt:new Date().toISOString()});
 }catch(error){console.error("audit-direct-comparisons",String((error as any)?.message||error).slice(0,200));return json({error:"Falha ao obter os comparativos."},502);}
});