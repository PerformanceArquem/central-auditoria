// Read-only, bounded selection of support chat candidates from existing synchronized data.
// Never persists media, transcripts or marks a monitoring review as completed.
const json=(res,status,data)=>{res.setHeader('Cache-Control','private, no-store');return res.status(status).json(data)};
export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{ok:false,error:'Método não permitido'});
 const runtimeEnv=req.env||process.env;
 const base=(runtimeEnv.SUPABASE_URL||'').replace(/\/$/,'');
 const secret=runtimeEnv.SUPABASE_SERVICE_ROLE_KEY;
 const jwt=/^Bearer\s+(.+)$/i.exec(req.headers.authorization||'')?.[1];
 if(!/^https:\/\//.test(base)||!secret)return json(res,503,{ok:false,error:'Serviço não configurado'});
 if(!jwt)return json(res,401,{ok:false,error:'Autenticação obrigatória'});
 const headers={apikey:secret,Authorization:'Bearer '+secret};
 try{
  const verify=await fetch(base+'/auth/v1/user',{headers:{apikey:secret,Authorization:'Bearer '+jwt},signal:AbortSignal.timeout(10000)});
  if(!verify.ok)return json(res,401,{ok:false,error:'Sessão inválida'});
  const user=await verify.json();
  const acl=new URL(base+'/rest/v1/audit_users');
  acl.searchParams.set('select','role,is_active');acl.searchParams.set('user_id','eq.'+user.id);acl.searchParams.set('limit','1');
  const ar=await fetch(acl,{headers,signal:AbortSignal.timeout(10000)});
  if(!ar.ok)return json(res,503,{ok:false,error:'Falha ao validar permissão'});
  const profiles=await ar.json();
  if(!Array.isArray(profiles)||!profiles.some(x=>x.is_active===true&&String(x.role).toLowerCase()==='admin'))
   return json(res,403,{ok:false,error:'Acesso restrito à Qualidade autorizada'});
  if(req.query.mode==='people'){
   const names=new Set();let partial=false;
   const since=new Date(Date.now()-90*86400000).toISOString().slice(0,10);
   for(let page=0;page<10;page++){
    const u=new URL(base+'/rest/v1/audit_direct_appointments');
    for(const [k,v] of Object.entries({select:'collaborator_name',sector:'eq.Suporte',appointment_date:'gte.'+since,order:'collaborator_name.asc',limit:'1000',offset:String(page*1000)}))u.searchParams.set(k,v);
    const response=await fetch(u,{headers,signal:AbortSignal.timeout(10000)});
    if(!response.ok)return json(res,503,{ok:false,error:'Cadastro de colaboradores indisponível'});
    const rows=await response.json();if(!Array.isArray(rows))throw Error('Formato inválido');
    for(const row of rows){const name=String(row.collaborator_name||'').trim().slice(0,160);if(name)names.add(name);}
    if(rows.length<1000)break;if(page===9)partial=true;
   }
   return json(res,200,{ok:true,people:[...names].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(name=>({name})),partial,source:'support_recent_appointments'});
  }
  const days=Math.min(90,Math.max(7,Number.parseInt(String(req.query.days||30),10)||30));
  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
  const requestedFrom=String(req.query.from||''),to=String(req.query.to||new Date().toISOString().slice(0,10));
  const from=requestedFrom||new Date(Date.now()-days*86400000).toISOString().slice(0,10);
  if(!valid(from)||!valid(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>366)return json(res,400,{ok:false,error:'Informe um período válido de até 366 dias'});
  const collaborator=String(req.query.collaborator||'').trim();
  if(collaborator.length>160)return json(res,400,{ok:false,error:'Colaborador inválido'});
  const listMode=String(req.query.mode||'')==='list';
  if(listMode&&!collaborator)return json(res,400,{ok:false,error:'Selecione o colaborador para listar chats'});
  // Full-period, server-side candidate query. The draw includes every eligible ticket.
  if(collaborator){
   const response=await fetch(base+'/rest/v1/rpc/audit_monitoria_chat_candidates_full',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({p_name:collaborator,p_from:from,p_to:to,p_list:listMode}),signal:AbortSignal.timeout(20000)});
   if(!response.ok)return json(res,503,{ok:false,error:'Não foi possível conferir todos os chats e monitorias anteriores; consulta suspensa'});
   const data=await response.json();
   const validCandidate=x=>x&&/^\d{1,12}$/.test(String(x.ticketId))&&typeof x.date==='string'&&x.date>=from&&x.date<=to&&Number.isSafeInteger(x.interactions)&&x.interactions>=2;
   if(data?.valid!==true||!Number.isSafeInteger(data.candidateCount)||!Number.isSafeInteger(data.eligibleCount)||data.eligibleCount<0||data.candidateCount<data.eligibleCount||!Array.isArray(data.list)||data.list.length!==(listMode?Math.min(data.eligibleCount,5000):0)||(data.eligibleCount>0?!validCandidate(data.sample):data.sample!==null)||!data.list.every(validCandidate)||new Set(data.list.map(x=>x.ticketId)).size!==data.list.length)throw Error('Consulta integral inválida');
   const people=data.candidateCount?[{name:collaborator,chatCandidate:data.sample,...(listMode?{chatCandidates:data.list}:{}),eligibleChats:data.eligibleCount,chatStatus:'Conferir diálogo e autoria',voiceStatus:'Localizar gravação e confirmar atendente'}]:[];
   return json(res,200,{ok:true,from,to,days,people,partial:listMode&&data.eligibleCount>data.list.length,coverage:'full-period',listLimit:5000,note:'Sorteio sobre todos os chats elegíveis do período. Confira a integridade do diálogo e a autoria antes de avaliar.',emailsSent:false});
  }
  const url=new URL(base+'/rest/v1/audit_direct_appointments');
  for(const [k,v] of Object.entries({select:'collaborator_name,ticket_id,appointment_date',sector:'eq.Suporte',appointment_date:'gte.'+from,and:'(appointment_date.lte.'+to+')',...(collaborator?{collaborator_name:'eq.'+collaborator}:{}),order:'appointment_date.desc',limit:'1000'}))url.searchParams.set(k,v);
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});
  if(!r.ok)return json(res,503,{ok:false,error:'Apontamentos indisponíveis'});
  const rows=await r.json();
  if(!Array.isArray(rows))throw Error('Formato inválido');
  const reviewed=new Set();
  if(collaborator){
   const history=new URL(base+'/rest/v1/audit_monitoria_reviews');
   for(const [k,v] of Object.entries({select:'source_id',channel:'eq.chat',collaborator_name:'eq.'+collaborator,limit:'5000'}))history.searchParams.set(k,v);
   const hr=await fetch(history,{headers,signal:AbortSignal.timeout(10000)});
   if(!hr.ok)return json(res,503,{ok:false,error:'Não foi possível conferir monitorias anteriores; sorteio suspenso'});
   const evaluated=await hr.json();if(!Array.isArray(evaluated)||evaluated.length>=5000)return json(res,409,{ok:false,error:'Histórico excedeu o limite de conferência'});
   for(const item of evaluated)reviewed.add(String(item.source_id));
  }
  const byName=new Map();
  for(const row of rows){
   const name=String(row.collaborator_name||'').trim().slice(0,160),ticket=String(row.ticket_id||'');
   if(!name||!/^\d{1,12}$/.test(ticket)||reviewed.has(ticket))continue;
   if(!byName.has(name))byName.set(name,[]);
   const list=byName.get(name);
   if(list.length<100&&!list.some(item=>item.ticketId===ticket))list.push({ticketId:ticket,date:row.appointment_date});
  }
  const ids=[...new Set([...byName.values()].flat().map(x=>x.ticketId))].slice(0,100);
  const actionCounts=new Map(),chatOwners=new Map(),excludedTicketIds=new Set();
  if(collaborator&&ids.length){
   const ownersUrl=new URL(base+'/rest/v1/audit_support_chat_times');
   ownersUrl.searchParams.set('select','ticket_id,owner_name');ownersUrl.searchParams.set('ticket_id','in.('+ids.join(',')+')');ownersUrl.searchParams.set('limit','100');
   const cr=await fetch(ownersUrl,{headers,signal:AbortSignal.timeout(10000)});
   if(!cr.ok)return json(res,503,{ok:false,error:'Não foi possível conferir o vínculo dos chats'});
   for(const item of await cr.json())chatOwners.set(String(item.ticket_id),String(item.owner_name||'').trim());
  }
  if(ids.length){
   const exclusionsUrl=new URL(base+'/rest/v1/audit_reporting_excluded_ticket_ids');
   exclusionsUrl.searchParams.set('select','ticket_id');
   exclusionsUrl.searchParams.set('ticket_id','in.('+ids.join(',')+')');
   exclusionsUrl.searchParams.set('limit',String(ids.length));
   const exclusionsResponse=await fetch(exclusionsUrl,{headers,signal:AbortSignal.timeout(10000)});
   if(!exclusionsResponse.ok)return json(res,503,{ok:false,error:'Não foi possível confirmar a lista de exclusões; seleção de monitoria suspensa'});
   const exclusions=await exclusionsResponse.json();
   if(!Array.isArray(exclusions))return json(res,503,{ok:false,error:'Lista de exclusões inválida; seleção de monitoria suspensa'});
   for(const item of exclusions){const id=String(item?.ticket_id||'').trim();if(id)excludedTicketIds.add(id);}
  }
  if(ids.length){
   const ticketsUrl=new URL(base+'/rest/v1/audit_direct_tickets');
   ticketsUrl.searchParams.set('select','ticket_id,payload');
   ticketsUrl.searchParams.set('ticket_id','in.('+ids.join(',')+')');
   ticketsUrl.searchParams.set('limit','100');
   const tr=await fetch(ticketsUrl,{headers,signal:AbortSignal.timeout(15000)});
   if(!tr.ok)return json(res,503,{ok:false,error:'Não foi possível confirmar a elegibilidade dos chamados'});
   {
    const tickets=await tr.json();
    if(Array.isArray(tickets))for(const t of tickets){
     if(t?.payload?.isDeleted===true||excludedTicketIds.has(String(t.ticket_id)))continue;
     const actions=Array.isArray(t.payload?.actions)?t.payload.actions:[];
     const usable=actions.filter(a=>a&&!a.isDeleted&&String(a.description||a.htmlDescription||'').trim());
     actionCounts.set(String(t.ticket_id),usable.length);
    }
   }
  }
  const people=[...byName.entries()].map(([name,list])=>{
   const eligible=list.filter(t=>(actionCounts.get(t.ticketId)||0)>=2&&(!collaborator||chatOwners.get(t.ticketId)===name));
   const candidate=eligible.length?eligible[crypto.getRandomValues(new Uint32Array(1))[0]%eligible.length]:null;
   return {name,chatCandidate:candidate?{...candidate,interactions:actionCounts.get(candidate.ticketId)||0}:null,
    ...(listMode?{chatCandidates:eligible.map(t=>({...t,interactions:actionCounts.get(t.ticketId)||0}))}:{}),
    eligibleChats:eligible.length,chatStatus:'Conferir diálogo e autoria',voiceStatus:'Localizar gravação e confirmar atendente'};
  }).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  return json(res,200,{ok:true,from,to,days,people,partial:rows.length===1000,
   note:'Candidatos extraídos de apontamentos do Suporte, não são monitorias nem chats comprovadamente completos. Voz requer correspondência autenticada com a Zenvia.',
   emailsSent:false});
 }catch{return json(res,503,{ok:false,error:'Não foi possível obter candidatos de monitoria'});}
}
