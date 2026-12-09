const env=(name:string)=>Deno.env.get(name)?.trim()||"";
const readKey=(jsonName:string)=>{try{return JSON.parse(env(jsonName)).default||""}catch{return ""}};
const BASE=env("SUPABASE_URL").replace(/\/$/,"");
const ANON=env("SUPABASE_ANON_KEY")||readKey("SUPABASE_PUBLISHABLE_KEYS");
const SERVICE=env("SUPABASE_SERVICE_ROLE_KEY")||readKey("SUPABASE_SECRET_KEYS");
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store, private"}});
async function authorize(req:Request){
 const bearer=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(bearer))return json({ok:false,error:"Faça login para consultar a auditoria de previsões."},401);
 if(!BASE||!ANON||!SERVICE)return json({ok:false,error:"Configuração Supabase indisponível."},503);
 const auth=await fetch(BASE+"/auth/v1/user",{headers:{apikey:ANON,Authorization:bearer},signal:AbortSignal.timeout(12000)});
 if(!auth.ok)return json({ok:false,error:"Sessão inválida ou expirada."},401);
 const user=await auth.json();if(!user?.id)return json({ok:false,error:"Usuário inválido."},401);
 const acl=new URL(BASE+"/rest/v1/audit_users");acl.searchParams.set("select","role,is_active");
 acl.searchParams.set("user_id","eq."+user.id);acl.searchParams.set("limit","1");
 const response=await fetch(acl,{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(12000)});
 if(!response.ok)return json({ok:false,error:"Não foi possível validar o perfil administrativo."},503);
 const roles=await response.json();
 if(!Array.isArray(roles)||!roles.some((r:any)=>String(r.role).toLowerCase()==="admin"&&r.is_active!==false))
  return json({ok:false,error:"Consulta reservada a administradores."},403);
 return null;
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="GET")return json({ok:false,error:"Método não permitido."},405);
 try{
  const denied=await authorize(req);if(denied)return denied;
  const u=new URL(BASE+"/rest/v1/audit_forecast_variance_snapshots");
  u.searchParams.set("select","ticket_id,subject,client_name,sector,status,estimated_hours,actual_minutes,variance_percent,evidence,evidence_origin,confidence,updated_at");
  u.searchParams.set("order","variance_percent.desc,ticket_id.asc");u.searchParams.set("limit","500");
  const response=await fetch(u,{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(20000)});
  if(!response.ok){if(response.status===404||response.status===400)return json({ok:false,code:"SOURCE_NOT_PROVISIONED",error:"A fonte da auditoria de previsões ainda não está provisionada neste projeto. Nenhum dado foi alterado."},503);return json({ok:false,error:"Falha ao consultar auditoria de previsões."},502);}
  const records=await response.json();if(!Array.isArray(records))return json({ok:false,error:"Resposta inesperada."},502);
  return json({ok:true,source:"supabase-automatic",generatedAt:records[0]?.updated_at||null,
   items:records.map((r:any)=>({id:String(r.ticket_id),subject:String(r.subject||""),client:String(r.client_name||""),
    sector:String(r.sector||""),status:String(r.status||""),pl:Number(r.estimated_hours),h:Number(r.actual_minutes)/60,
    percentage:Number(r.variance_percent),src:"Histórico Movidesk: "+String(r.evidence||""),confidence:String(r.confidence||"baixa"),
    evidence:String(r.evidence||""),evidenceOrigin:String(r.evidence_origin||"")}))});
 }catch{return json({ok:false,error:"Auditoria indisponível. Tente novamente."},502)}
});
