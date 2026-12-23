import {acquireMovideskRateLimit} from '../_shared/movidesk-rate-limit.ts';
// Central de Auditoria — SINCRONIZAÇÃO DIRETA E SEGURA DO MOVIDESK.
// Fase 2: probe, sync, status, sync_next; lotes de ate 5 tickets por chamada.
// NÃO envia e-mails, NÃO altera tickets do Movidesk, NÃO apaga tickets existentes.
// Chamar com JWT do usuário logado (anon key sozinha NÃO autoriza).
const env = (k: string) => Deno.env.get(k)?.trim() ?? "";
function adminKey():string{
  try{const keys=JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}');if(typeof keys.default==='string'&&keys.default.trim())return keys.default.trim();}catch{}
  return env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
}
function publicKey():string{
  try{const keys=JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}');if(typeof keys.default==='string'&&keys.default.trim())return keys.default.trim();}catch{}
  return env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY');
}
function adminHeaders(key:string,extra:Record<string,string>={}){return {apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),...extra};}
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-sync-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' }
});
const base = env("SUPABASE_URL").replace(/\/$/, "");
const serviceKey = adminKey();
const apiBase = "https://api.movidesk.com/public/v1/tickets";
const str = (v: unknown) => v && typeof v === 'object' ? String((v as Record<string,unknown>).name ?? (v as Record<string,unknown>).businessName ?? (v as Record<string,unknown>).email ?? '') : String(v ?? '');
const iso = (v: unknown) => {
  if(!v) return null;
  const x = String(v); const d = new Date(x);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
const day = (v:unknown) => {
  const d = iso(v); return d ? d.substring(0,10) : null;
};
const minutes = (raw: unknown): number => {
  if(raw == null || raw === '') return 0;
  if(typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, Math.round(raw*60)) : 0;
  const s=String(raw).trim();
  const m=/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(s);
  if(m) return Math.max(0, Math.round(Number(m[1])*60+Number(m[2])+Number(m[3]||0)/60));
  const n=Number(s.replace(',','.'));return Number.isFinite(n)?Math.max(0,Math.round(n*60)):0;
};
const mdGet = async (params:Record<string,string>) => {
  const token=env('MOVIDESK_TOKEN');
  if(!token) throw new Error('MOVIDESK_TOKEN não configurado nos Secrets do Supabase');
  const u=new URL(apiBase);u.searchParams.set('token',token);
  for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  await acquireMovideskRateLimit(base,serviceKey);
  const r=await fetch(u,{headers:{accept:'application/json'},signal:AbortSignal.timeout(20000)});
  if(!r.ok) throw new Error(`Movidesk retornou HTTP ${r.status}`);
  return r.json();
};
const db = async(path:string, method='GET', data?:unknown) => {
  if(!base||!serviceKey) throw new Error('SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente');
  const r=await fetch(`${base}/rest/v1/${path}`,{
    method, headers:adminHeaders(serviceKey,{'content-type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'}),
    ...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(20000)
  });
  if(!r.ok) throw new Error(`Banco: HTTP ${r.status} (${(await r.text()).slice(0,180)})`);
  // Prefer return=minimal: POST/PATCH podem retornar corpo vazio, inclusive com HTTP 201.
  const content = await r.text();
  return content ? JSON.parse(content) : null;
};
async function verifyAdmin(req:Request):Promise<{ok:boolean;status:number;message:string}> {
  const match=/^Bearer\s+(.+)$/i.exec(req.headers.get('authorization')||'');
  if(!match) return {ok:false,status:401,message:'Envie Authorization: Bearer <JWT da sessão do administrador>.'};
  if(!base || !serviceKey) return {ok:false,status:503,message:'Secrets de conexão ao Supabase ausentes.'};
  const anon = publicKey();
  // A chave anon ou service_role NÃO substitui o access_token de um usuário logado.
  const auth=await fetch(`${base}/auth/v1/user`,{
    headers:{apikey:anon,Authorization:`Bearer ${match[1]}`},
    signal:AbortSignal.timeout(12000)
  });
  if(!auth.ok) return {ok:false,status:401,message:'Token de usuário inválido/expirado. O teste do painel pode estar usando anon key, não JWT de usuário.'};
  const user=await auth.json();
  if(!user?.id) return {ok:false,status:401,message:'Não foi possível identificar o usuário da sessão.'};
  const rows=await db(`audit_users?user_id=eq.${encodeURIComponent(user.id)}&role=eq.admin&is_active=eq.true&select=user_id&limit=1`);
  if(!Array.isArray(rows) || rows.length!==1) return {ok:false,status:403,message:'Usuário autenticado sem perfil admin ativo em audit_users.'};
  return {ok:true,status:200,message:'Administrador autenticado'};
}
function mapAppointments(t:Record<string,unknown>) {
  const output:Record<string,unknown>[]=[];
  const ticketId=String(t.id??'');
  const actions=Array.isArray(t.actions)?t.actions as Record<string,unknown>[]:[];
  actions.forEach((a,ai)=>{
    const aps=Array.isArray(a.timeAppointments)?a.timeAppointments as Record<string,unknown>[]:[];
    const record=(aTime:unknown,person:unknown,date:unknown,activity:unknown,sector:unknown,key:string) => {
      const total=minutes(aTime); if(total<=0 || total>525600) return;
      const dt=day(date || a.createdDate);if(!dt)return;
      output.push({appointment_key:`${ticketId}:${key}`,ticket_id:ticketId,
        collaborator_name:str(person)||str(t.owner)||'Não informado',sector:str(sector)||str(t.ownerTeam)||'Sem setor',
        activity:str(activity)||'Geral',appointment_date:dt,duration_minutes:total,
        source_synced_at:new Date().toISOString()});
    };
    if(aps.length)aps.forEach((p,pi)=>record(p.workTime??p.accountedTime,p.createdBy??p.agent??a.createdBy,p.date,p.activity,p.createdByTeam,`${a.id??ai}:${p.id??pi}`));
    else record(a.timeWorked,a.createdBy,a.createdDate,a.activity,t.ownerTeam,`${a.id??ai}:action`);
  });
  return output;
}

// Checkpoint protegido: o browser não manipula o offset usado pelo agendamento.
// Chamada RPC do backend com resposta JSON, sem genericos na assinatura.
async function rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  if (!base || !serviceKey) {
    throw new Error('Credenciais de backend indisponiveis');
  }
  const rpcUrl = base + '/rest/v1/rpc/' + encodeURIComponent(name);
  const r = await fetch(rpcUrl, {
    method: 'POST',
    headers: adminHeaders(serviceKey,{
      'content-type': 'application/json',
      Prefer: 'return=representation'
    }),
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) {
    const details = (await r.text()).slice(0, 180);
    throw new Error('RPC ' + name + ': HTTP ' + r.status + ' ' + details);
  }
  const payload = await r.text();
  return payload ? JSON.parse(payload) : null;
}
async function checkpoint(){
  const records=await db('audit_direct_sync_state?job_name=eq.movidesk_backfill&select=job_name,next_offset,processed_tickets,completed,last_attempt_at,last_success_at,last_error,lease_until');
  if(!Array.isArray(records)||!records.length)throw new Error('Execute sql/01_controle_sincronizacao.sql antes de continuar');
  return records[0];
}
async function batchNext(){
  const claimed = await rpc('audit_direct_claim_batch', {p_job:'movidesk_backfill',p_lease_seconds:240}) as Array<{claimed_offset:number;is_complete:boolean}>;
  if(!Array.isArray(claimed)||!claimed.length)throw new Error('Não foi possível reservar o próximo lote');
  const {claimed_offset:offset,is_complete:complete}=claimed[0];
  if(complete)return {ok:true,mode:'sync_next',completed:true,nextOffset:offset,saved:0,appointments:0};
  let saved=0, appts=0, count=0;const warnings:string[]=[];
  try{
    const list=await mdGet({'$select':'id,subject,createdDate,lastUpdate,status,category,serviceFirstLevel,ownerTeam,closedIn','$orderby':'id asc','$top':'5','$skip':String(offset)});
    if(!Array.isArray(list))throw new Error('Movidesk não retornou uma lista');
    count=list.length;
    for(const summary of list){
      const id=String(summary.id??'');if(!/^\d+$/.test(id))throw new Error('ID inválido no lote');
      const ticket=await mdGet({id}) as Record<string,unknown>;
      if(!ticket||String(ticket.id??'')!==id)throw new Error(`Detalhe do ticket ${id} incompleto`);
      const rawAppts=mapAppointments(ticket),now=new Date().toISOString();
      await db('audit_direct_tickets?on_conflict=ticket_id','POST',[{
        ticket_id:id,payload:ticket,created_at_source:iso(ticket.createdDate),last_update_source:iso(ticket.lastUpdate),
        closed_at_source:iso(ticket.closedIn??ticket.closedAt??ticket.closedDate),source_synced_at:now
      }]);
      if(rawAppts.length)await db('audit_direct_appointments?on_conflict=appointment_key','POST',rawAppts);
      saved++;appts+=rawAppts.length;
    }
    const done=count<5;
    const finalized=await rpc('audit_direct_finish_batch',{
      p_job:'movidesk_backfill',p_claimed_offset:offset,p_count:count,p_complete:done,p_error:null
    });
    if(finalized!==true)throw new Error('Checkpoint não confirmado; verifique execução concorrente');
    return {ok:true,mode:'sync_next',offset,read:count,saved,appointments:appts,nextOffset:offset+count,
      completed:done,warnings,note:'Upsert idempotente; nenhum e-mail foi enviado'};
  }catch(e){
    const msg=String(e instanceof Error?e.message:e);
    await rpc('audit_direct_finish_batch',{
      p_job:'movidesk_backfill',p_claimed_offset:offset,p_count:0,p_complete:false,p_error:msg
    }).catch(()=>{});
    throw new Error(`Lote ${offset}: ${msg}`);
  }
}
Deno.serve(async(req)=>{
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return response({error:'Método não permitido'},405);
  try{
    const body=await req.json().catch(()=>({})) as Record<string,unknown>;
    const action=String(body.action||'probe');
    // Cron opt-in: segredo CRON_SYNC_SECRET no Edge Secrets e no Vault (cron_sync_secret).
    // A chamada cron autentica com x-sync-cron-secret; a secret key vai em apikey.
    // A autorizacao real do cron exige segredo e flag SYNC_AUTOMATION_ENABLED=true.
    const cron=req.headers.get('x-sync-cron-secret');
    const cronAuthorized=!!cron&&!!env('CRON_SYNC_SECRET')&&cron===env('CRON_SYNC_SECRET');
    if(cronAuthorized){
      if(action!=='sync_next')return response({error:'O agendamento só pode executar sync_next'},403);
      if(env('SYNC_AUTOMATION_ENABLED')!=='true')return response({ok:true,skipped:'Automação desativada'});
    }else{
      const permission=await verifyAdmin(req);
      if(!permission.ok)return response({ok:false,error:permission.message},permission.status);
    }
    if(action==='status')return response({ok:true,state:await checkpoint()});
    if(action==='sync_next')return response(await batchNext());
    if(!['probe','sync'].includes(action))return response({error:'Ação inválida'},400);
    const offset=Number(body.offset??0);
    if(!Number.isInteger(offset)||offset<0||offset>50000)return response({error:'Offset inválido'},400);
    const list=await mdGet({'$select':'id,subject,createdDate,lastUpdate,status,category,serviceFirstLevel,ownerTeam,closedIn','$orderby':'id asc','$top':'5','$skip':String(offset)});
    if(!Array.isArray(list))throw new Error('Movidesk não retornou uma lista');
    if(action==='probe')return response({ok:true,mode:'probe',records:list.length,hasMore:list.length===5,
      sampleIds:list.map((t:Record<string,unknown>)=>String(t.id)).slice(0,5),note:'Nenhum dado alterado ou e-mail enviado'});
    let saved=0,appts=0;const warnings:string[]=[];
    for(const summary of list){
      const id=String(summary.id??'');if(!/^\d+$/.test(id)){warnings.push('Ticket sem ID numérico');continue;}
      try {
        const ticket=await mdGet({id}) as Record<string,unknown>;
        if(!ticket || String(ticket.id??'')!==id)throw new Error('Detalhe incompleto');
        const rawAppts=mapAppointments(ticket);
        const now=new Date().toISOString();
        await db('audit_direct_tickets?on_conflict=ticket_id','POST',[{ticket_id:id,payload:ticket,
          created_at_source:iso(ticket.createdDate),last_update_source:iso(ticket.lastUpdate),
          closed_at_source:iso(ticket.closedIn??ticket.closedAt??ticket.closedDate),source_synced_at:now}]);
        if(rawAppts.length)await db('audit_direct_appointments?on_conflict=appointment_key','POST',rawAppts);
        saved++;appts+=rawAppts.length;
      } catch(e){warnings.push(`Ticket ${id}: ${String(e instanceof Error?e.message:e).slice(0,140)}`)}
    }
    return response({ok:true,mode:'sync',read:list.length,saved,appointments:appts,
      hasMore:list.length===5,nextOffset:offset+list.length,warnings,
      note:'Somente upsert; não exclui apontamentos antigos nem dispara e-mails'});
  }catch(e){return response({ok:false,error:String(e instanceof Error?e.message:e).slice(0,250)},500)}
});


