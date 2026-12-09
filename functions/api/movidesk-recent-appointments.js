export async function onRequest({request,env}) {
 if(request.method!=="POST") return Response.json({error:"Método não permitido."},{status:405});
 const base=String(env.SUPABASE_URL||"").replace(/\/+$/,""),key=String(env.SUPABASE_PUBLISHABLE_KEY||"");
 const authorization=request.headers.get("authorization")||"";
 if(!base||!key) return Response.json({error:"Backend não configurado."},{status:503});
 if(!/^Bearer\s+\S+$/i.test(authorization)) return Response.json({error:"Entre novamente."},{status:401});
 const headers=new Headers(request.headers);headers.set("apikey",key);headers.set("authorization",authorization);headers.delete("host");
 try{return await fetch(new Request(base+"/functions/v1/movidesk-recent-appointments",{method:"POST",headers,body:request.body,redirect:"manual"}));}
 catch{return Response.json({error:"Falha na conciliação de apontamentos."},{status:502});}
}