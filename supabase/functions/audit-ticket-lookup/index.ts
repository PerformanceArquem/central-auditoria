const env=(name:string)=>Deno.env.get(name)?.trim()||"";
const readKey=(jsonName:string)=>{try{return JSON.parse(env(jsonName)).default||""}catch{return ""}};
const BASE=env("SUPABASE_URL").replace(/\/$/,"");
const ANON=env("SUPABASE_ANON_KEY")||readKey("SUPABASE_PUBLISHABLE_KEYS");
const SERVICE=env("SUPABASE_SERVICE_ROLE_KEY")||readKey("SUPABASE_SECRET_KEYS");
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store, private"}});
async function authorize(req:Request){
 const bearer=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(bearer))return {error:json({error:"Faça login para consultar o chamado."},401)};
 if(!BASE||!ANON||!SERVICE)return {error:json({error:"Configuração Supabase indisponível."},503)};
 const auth=await fetch(BASE+"/auth/v1/user",{headers:{apikey:ANON,Authorization:bearer},signal:AbortSignal.timeout(12000)});
 if(!auth.ok)return {error:json({error:"Sessão inválida ou expirada."},401)};
 const user=await auth.json();
 if(!user?.id)return {error:json({error:"Usuário inválido."},401)};
 const acl=new URL(BASE+"/rest/v1/audit_users");
 acl.searchParams.set("select","role,is_active");acl.searchParams.set("user_id","eq."+user.id);acl.searchParams.set("limit","1");
 const response=await fetch(acl,{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(12000)});
 if(!response.ok)return {error:json({error:"Falha na validação de acesso."},503)};
 const roles=await response.json();
 if(!Array.isArray(roles)||!roles.some((r:any)=>String(r.role).toLowerCase()==="admin"&&r.is_active!==false))
  return {error:json({error:"Consulta reservada a administradores autorizados."},403)};
 return {user};
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="GET")return json({error:"Método não permitido."},405);
 const id=(new URL(req.url).searchParams.get("id")||"").trim();
 if(!/^\d{1,12}$/.test(id))return json({error:"Número de chamado inválido."},400);
 try{
  const access=await authorize(req);if("error" in access)return access.error;
  const u=new URL(BASE+"/rest/v1/audit_direct_tickets");
  u.searchParams.set("select","ticket_id,payload");u.searchParams.set("ticket_id","eq."+id);u.searchParams.set("limit","1");
  const response=await fetch(u,{headers:{apikey:SERVICE,Authorization:"Bearer "+SERVICE},signal:AbortSignal.timeout(12000)});
  if(!response.ok)return json({error:"Não foi possível consultar o chamado."},502);
  const records=await response.json();
  if(!Array.isArray(records)||!records.length)return json({found:false,id});
  const ticket=records[0].payload||{},client=Array.isArray(ticket.clients)?ticket.clients[0]:null;
  const name=(x:any)=>typeof x==="string"?x:String(x?.businessName||x?.name||"");
  return json({found:true,ticket:{id:String(records[0].ticket_id),subject:String(ticket.subject||"Sem assunto").slice(0,300),
   client:String(name(client?.organization)||name(client)||"Não informado").slice(0,150),status:String(ticket.status||"Não informado").slice(0,100)}});
 }catch{return json({error:"Consulta indisponível; tente novamente."},502)}
});
