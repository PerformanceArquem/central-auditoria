import monitoriaReviews from "./lib/monitoria-reviews-handler.js";
const env=(k:string)=>Deno.env.get(k)?.trim()||"";
const BASE=env("SUPABASE_URL").replace(/\/$/,""),ANON=env("SUPABASE_ANON_KEY"),SERVICE=env("SUPABASE_SERVICE_ROLE_KEY");
const MAX_BODY_TICKETS=5,MAX_TICKET_BYTES=250000,MAX_STATE_BYTES=1000000;
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
function nodeAdapter(request:Request,body:any){
 const url=new URL(request.url),query=Object.fromEntries(url.searchParams.entries());
 let status=200;const headers=new Headers({"cache-control":"no-store"});
 const res={
  setHeader:(k:string,v:string)=>{headers.set(k,v);return res;},
  status:(v:number)=>{status=v;return res;},
  json:(data:unknown)=>new Response(JSON.stringify(data),{status,headers}),
  send:(data:any)=>new Response(data,{status,headers}),
  end:(data?:any)=>new Response(data??null,{status,headers})
 };
 const req={method:request.method,query,headers:{authorization:request.headers.get("authorization")||""},body};
 return {req,res};
}
async function runLegacy(handler:any,request:Request){
 let body:any=null;
 if(request.method!=="GET"&&request.method!=="HEAD"){
  body=await request.json().catch(()=>null);
 }
 const {req,res}=nodeAdapter(request,body);
 try{return await handler(req,res)||json({error:"Resposta vazia do backend."},502);}
 catch(error){console.error("monitoria handler",String((error as any)?.message||error).slice(0,180));return json({ok:false,error:"Serviço de monitoria indisponível."},503);}
}
async function authenticate(request:Request){
 const authorization=request.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization))return {ok:false as const,status:401,error:"Sessão não enviada."};
 if(!BASE||!ANON||!SERVICE)return {ok:false as const,status:503,error:"Configuração Supabase incompleta."};
 const response=await fetch(BASE+"/auth/v1/user",{headers:{apikey:ANON,Authorization:authorization},signal:AbortSignal.timeout(12000)});
 if(!response.ok)return {ok:false as const,status:401,error:"Sessão inválida ou expirada."};
 const user=await response.json();
 if(!user?.id||String(user.email||"").toLowerCase()!=="performance@arquem.com.br"||!user.email_confirmed_at)return {ok:false as const,status:403,error:"Usuário sem acesso."};
 return {ok:true as const,user};
}
async function db(path:string,method="GET",body?:unknown,prefer?:string,maxBytes=MAX_TICKET_BYTES){
 const serialized=body===undefined?undefined:JSON.stringify(body);
 if(serialized!==undefined&&new TextEncoder().encode(serialized).byteLength>maxBytes)throw Object.assign(new Error("Dados excedem o limite permitido."),{status:413});
 const headers=new Headers({apikey:SERVICE,Authorization:"Bearer "+SERVICE,Accept:"application/json"});
 if(serialized!==undefined)headers.set("content-type","application/json");
 if(prefer)headers.set("Prefer",prefer);
 const r=await fetch(BASE+"/rest/v1/"+path,{method,headers,body:serialized,signal:AbortSignal.timeout(25000)});
 const text=await r.text();let value:any=null;try{value=text?JSON.parse(text):null;}catch{value={message:text.slice(0,200)};}
 if(!r.ok)throw Object.assign(new Error(value?.message||"Falha ao acessar banco."),{status:r.status});
 return value;
}
Deno.serve(async(request:Request)=>{
 const url=new URL(request.url),monitoria=url.searchParams.get("monitoria")||"";
 if(monitoria==="reviews")return runLegacy(monitoriaReviews,request);
 if(monitoria==="candidates")return json({ok:false,code:"CHAT_SOURCE_NOT_READY",error:"A seleção de chats depende da tabela audit_support_chat_times, que ainda não foi provisionada."},503);
 if(monitoria==="movidesk")return json({ok:false,code:"MOVIDESK_MONITORIA_NOT_READY",error:"A integração específica de histórico da Monitoria será ativada após validar o segredo Movidesk."},503);
 if(monitoria==="zenvia")return json({ok:false,code:"ZENVIA_MONITORIA_NOT_READY",error:"A consulta de voz da Monitoria aguarda a configuração segura do token Zenvia."},503);
 if(request.method!=="GET"&&request.method!=="POST")return json({error:"Método não permitido."},405);
 const auth=await authenticate(request);if(!auth.ok)return json({error:auth.error},auth.status);
 const action=url.searchParams.get("action")||"";
 try{
  if(request.method==="GET"&&action==="loadTickets"){
   const offset=Math.max(0,Math.min(1000000,Number.parseInt(url.searchParams.get("offset")||"0",10)||0));
   const limit=Math.max(1,Math.min(150,Number.parseInt(url.searchParams.get("limit")||"150",10)||150));
   const data=await db(`tm_tickets?select=data&order=id.asc&offset=${offset}&limit=${limit}`);
   return json({tickets:Array.isArray(data)?data.map((x:any)=>x.data):[]});
  }
  if(request.method==="GET"&&action==="changes"){
   const since=url.searchParams.get("since")||"1970-01-01T00:00:00.000Z";
   if(!Number.isFinite(Date.parse(since)))return json({error:"Data since inválida."},400);
   const data=await db("tm_tickets?select=data&updated_at=gt."+encodeURIComponent(new Date(since).toISOString())+"&order=updated_at.asc&limit=1000");
   return json({tickets:Array.isArray(data)?data.map((x:any)=>x.data):[]});
  }
  if(request.method==="GET"&&action==="loadState"){
   const data=await db("tm_state?select=state,updated_at&id=eq.shared&limit=1");
   return json({state:data?.[0]?.state||{},updated_at:data?.[0]?.updated_at||null});
  }
  if(request.method==="POST"&&action==="upsertTickets"){
   const input=await request.json().catch(()=>null);
   if(!Array.isArray(input?.tickets)||input.tickets.length<1||input.tickets.length>MAX_BODY_TICKETS)return json({error:`Envie de 1 a ${MAX_BODY_TICKETS} chamados por lote.`},400);
   const batch=input.tickets.map((t:any)=>{
    const id=String(t?.id??"").trim();if(!t||typeof t!=="object"||Array.isArray(t)||!id||id.length>100)throw Object.assign(new Error("Ticket inválido."),{status:400});
    return {id,data:t,updated_at:new Date().toISOString()};
   });
   await db("tm_tickets?on_conflict=id","POST",batch,"resolution=merge-duplicates,return=minimal");
   return json({ok:true,count:batch.length});
  }
  if(request.method==="POST"&&action==="saveState"){
   const input=await request.json().catch(()=>null),state=input?.state;
   if(!state||typeof state!=="object"||Array.isArray(state))return json({error:"Configurações inválidas."},400);
   const safe:Record<string,string>={};
   for(const [k,v] of Object.entries(state))if(/^md_[a-z0-9_]+$/i.test(k)&&!/token|key|secret|password|senha/i.test(k)&&typeof v==="string")safe[k]=v;
   await db("tm_state?on_conflict=id","POST",[{id:"shared",state:safe,updated_at:new Date().toISOString()}],"resolution=merge-duplicates,return=minimal",MAX_STATE_BYTES);
   return json({ok:true});
  }
  return json({error:"Ação não reconhecida ou método incorreto."},400);
 }catch(error){
  const status=[400,413].includes((error as any)?.status)?(error as any).status:502;
  console.error("ticket-manager",String((error as any)?.message||error).slice(0,180));
  return json({error:status===502?"Falha ao acessar os dados compartilhados.":String((error as any).message)},status);
 }
});