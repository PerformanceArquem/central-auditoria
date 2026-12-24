// Consulta protegida de ligações e áudio TotalVoice. Chats são atendidos exclusivamente pelo Movidesk.
// Não responde tokens, números de telefone, URLs de mídia ou mensagens para usuários não autorizados.
// Consultas GET e cadastro administrativo POST; sem alterar gravações ou configurações da Zenvia.
const VOICE='https://voice-api.zenvia.com';
const MAX_AUDIO=16*1024*1024;
const send=(res,status,data)=>res.status(status).json(data);
const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const idOK=s=>/^\d{1,14}$/.test(s);
const days=(a,b)=>(Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000;
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const initialKey=value=>{const parts=norm(value).split(' ').filter(Boolean);return parts.length>=2?parts[0]+' '+parts[parts.length-1][0]:'';};
const MOVEDESK='https://api.movidesk.com/public/v1';

async function authorize(req,env){
 const base=(env.SUPABASE_URL||'').replace(/\/$/,'');
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const jwt=/^Bearer\s+(.+)$/i.exec(req.headers.authorization||'')?.[1];
 if(!/^https:\/\//.test(base)||!key||!jwt)return {error:'Autenticação indisponível',status:401};
 const h={apikey:key,Authorization:'Bearer '+key};
 const u=await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+jwt},signal:AbortSignal.timeout(12000)});
 if(!u.ok)return {error:'Sessão inválida',status:401};
 const user=await u.json();
 if(!user?.id)return {error:'Sessão inválida',status:401};
 const url=new URL(base+'/rest/v1/audit_users');
 url.searchParams.set('select','role,is_active');
 url.searchParams.set('user_id','eq.'+user.id);url.searchParams.set('limit','1');
 const response=await fetch(url,{headers:h,signal:AbortSignal.timeout(12000)});
 if(!response.ok)return {error:'Não foi possível validar permissões',status:503};
 const acl=await response.json();
 if(!Array.isArray(acl)||!acl.some(r=>r.is_active===true))
  return {error:'Usuário sem acesso ativo à Central',status:403};
 const admin=acl.some(r=>String(r.role).toLowerCase()==='admin'&&r.is_active===true);
 if(admin)return {ok:true,admin:true,userId:user.id};
 // Managers may open only an approved recording for their own sector.
 // Never grant bulk call searches or access to arbitrary call identifiers.
 if(req.query.action!=='audio')return {error:'Listagem de chamadas restrita à Qualidade',status:403};
 const callId=String(req.query.id||''),kind=String(req.query.kind||'');
 const reviewId=String(req.query.reviewId||'');
 if(!idOK(callId)||!['outbound','inbound'].includes(kind)||
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewId))
  return {error:'Identificação da monitoria ou gravação inválida',status:400};
 // Route must match the user's verified account and the review's sector.
 // Query only approved records of the requested call, then check manager routing.
 const reviews=new URL(base+'/rest/v1/audit_monitoria_reviews');
 reviews.searchParams.set('select','id,sector,source_id,recording_kind');
 reviews.searchParams.set('id','eq.'+reviewId);
 reviews.searchParams.set('source_id','eq.'+callId);
 reviews.searchParams.set('recording_kind','eq.'+kind);
 reviews.searchParams.set('channel','eq.voice');
 reviews.searchParams.set('review_status','eq.approved');
 reviews.searchParams.set('limit','1');
 const matches=await fetch(reviews,{headers:h,signal:AbortSignal.timeout(12000)});
 if(!matches.ok)return {error:'Não foi possível conferir o acesso à gravação',status:503};
 const allowedReviews=await matches.json();
 if(!Array.isArray(allowedReviews)||allowedReviews.length!==1||
   String(allowedReviews[0].id)!==reviewId||String(allowedReviews[0].source_id)!==callId)
  return {error:'Gravação sem esta monitoria aprovada vinculada',status:403};
 const routes=new URL(base+'/rest/v1/audit_monitoria_manager_routes');
 routes.searchParams.set('select','sector,manager_user_id,active');
 routes.searchParams.set('manager_user_id','eq.'+user.id);
 routes.searchParams.set('active','eq.true');
 routes.searchParams.set('limit','100');
 const routeRes=await fetch(routes,{headers:h,signal:AbortSignal.timeout(12000)});
 if(!routeRes.ok)return {error:'Não foi possível conferir vínculo do gestor',status:503};
 const rows=await routeRes.json();
 const assigned=new Set(Array.isArray(rows)?rows.filter(r=>r.active===true).map(r=>r.sector):[]);
 if(!allowedReviews.some(r=>assigned.has(r.sector)))
  return {error:'Gravação não atribuída a este gestor',status:403};
 return {ok:true,admin:false,scoped:true};
}
function normalizeCall(call,kind){
 const id=String(call?.id||'');
 if(!idOK(id))return null;
 const direction=kind==='outbound'?'Efetuada':'Recebida';
 const started=String(call?.data_criacao||call?.data_inicio||'').slice(0,32);
 const leg=kind==='outbound'?call.destino||{}:call;
 const length=Number(leg.duracao_falada_segundos??leg.duracao_segundos??0);
 return {id,kind,direction,started,status:String(leg.status||call.status_geral||'').slice(0,50),
  durationSeconds:Number.isFinite(length)&&length>=0?Math.round(length):0,
  extensionId:String(kind==='outbound'?call.ramal_id_origem||'':call.ramal_id||''),recordingAvailable:!!call.url_gravacao};
}
async function provider(url,token,accept='application/json'){
 return fetch(url,{method:'GET',headers:{'Access-Token':token,Accept:accept},redirect:'manual',signal:AbortSignal.timeout(25000)});
}
// Zenvia exige intervalo e paginação no relatório de ramais. A consulta histórica
// evita perder ramais criados antes do período das ligações selecionado.
async function listExtensions(token){
 const collected=[],start='2000-01-01',end=new Date().toISOString().slice(0,10),pageSize=200;
 for(let page=0;page<10;page++){
  const url=new URL(VOICE+'/ramal/relatorio');
  for(const [k,v] of Object.entries({data_inicio:start,data_fim:end,posicao:String(page*pageSize),limite:String(pageSize)}))url.searchParams.set(k,v);
  const response=await provider(url,token);
  if(!response.ok)throw Error('Cadastro de ramais indisponível');
  const data=await response.json().catch(()=>null),rows=data?.dados?.relatorio;
  if(data?.sucesso===false||!Array.isArray(rows)||rows.length>pageSize)throw Error('Cadastro de ramais incompleto');
  collected.push(...rows.filter(x=>idOK(String(x?.id||''))));
  if(rows.length<pageSize)return collected;
 }
 throw Error('Cadastro de ramais excede o limite seguro de paginação');
}

async function listQueueOperators(token,queueId,strictConfiguredQueue=false){
 const configured=queueId&&idOK(String(queueId));
 const endpoints=configured?(strictConfiguredQueue?[VOICE+'/fila/'+encodeURIComponent(String(queueId))]:[VOICE+'/fila/'+encodeURIComponent(String(queueId)),VOICE+'/fila']):[VOICE+'/fila'];
 let lastError=null;
 for(const endpoint of endpoints){
  try{
   const response=await provider(endpoint,token);
   if(!response.ok)throw Error('Consulta de filas indisponível');
   const data=await response.json().catch(()=>null);
   if(data?.sucesso===false)throw Error('Zenvia recusou a consulta de filas');
   const payload=data?.dados;
   const queues=Array.isArray(payload)?payload:Array.isArray(payload?.filas)?payload.filas:Array.isArray(payload?.relatorio)?payload.relatorio:payload&&Array.isArray(payload.ramais)?[payload]:[];
   if(!queues.length)throw Error('Zenvia não retornou filas com ramais');
   const rows=queues.flatMap(queue=>Array.isArray(queue?.ramais)?queue.ramais:[]);
   if(rows.length>2000)throw Error('Lista de operadores excede o limite seguro');
   return rows.map(x=>({id:String(x?.id||'').trim(),number:String(x?.ramal||x?.numero||'').trim().slice(0,40),login:String(x?.login||'').trim().toLowerCase(),name:String(x?.nome||x?.name||'').trim().slice(0,160)})).filter(x=>x.name&&(x.id||x.number||x.login));
  }catch(error){lastError=error;}
 }
 throw lastError||Error('Lista de operadores da Zenvia indisponível');
}
function indexQueueOperators(rows){
 const indexes={id:new Map(),number:new Map(),login:new Map()};
 for(const row of rows){
  for(const [field,value] of [['id',row.id],['number',row.number],['login',row.login]]){
   if(!value)continue;
   if(!indexes[field].has(value))indexes[field].set(value,new Map());
   indexes[field].get(value).set(row.id||row.number||row.login,row);
  }
 }
 return indexes;
}
function uniqueQueueOperator(index,extension){
 const candidates=[
  extension?.id&&index.id.get(String(extension.id)),
  extension?.ramal&&index.number.get(String(extension.ramal)),
  extension?.numero&&index.number.get(String(extension.numero)),
  extension?.login&&index.login.get(String(extension.login).trim().toLowerCase())
 ].filter(Boolean);
 const matches=new Map();
 for(const group of candidates)for(const [key,row] of group)matches.set(key,row);
 return matches.size===1?[...matches.values()][0]:null;
}
// A resposta de ramais contém login (e-mail), não o nome do colaborador.
// O nome e os e-mails são obtidos somente do cadastro de agentes do Movidesk.
let movideskAgentDirectoryPromise=null;
async function listMovideskAgents(token){
 if(!token)throw Object.assign(Error('Movidesk não configurado para identificação automática'),{code:'token_missing'});
 const cache=typeof caches!=='undefined'?caches.default:null;
 const cacheKey=cache?new Request('https://central-auditoria-cache.invalid/movidesk/agents/v1'):null;
 if(cache&&cacheKey){
  try{
   const hit=await cache.match(cacheKey);
   if(hit){const rows=await hit.json();if(Array.isArray(rows))return rows;}
  }catch{}
 }
 if(movideskAgentDirectoryPromise)return movideskAgentDirectoryPromise;
 movideskAgentDirectoryPromise=(async()=>{
  const collected=[],pageSize=1000;
  for(let page=0;page<10;page++){
   const url=new URL(MOVEDESK+'/persons');
   for(const [k,v] of Object.entries({
    // "email" is a nested field under emails[], not a top-level Person property.
    // Selecting it at the root makes Movidesk reject the entire OData request.
    '$select':'id,businessName,isActive,personType,profileType,userName',
    '$expand':'emails',
    '$filter':'profileType eq 1 or profileType eq 3',
    '$orderby':'businessName asc',
    '$top':String(pageSize),
    '$skip':String(page*pageSize)
   }))url.searchParams.set(k,v);
   url.searchParams.set('token',token);
   const response=await fetch(url,{method:'GET',headers:{Accept:'application/json'},cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Object.assign(Error('Cadastro de agentes do Movidesk indisponível'),{
    code:response.status===429?'rate_limited':'upstream_error',
    status:response.status,
    retryAfter:response.headers?.get?.('retry-after')||null
   });
   const rows=await response.json().catch(()=>null);
   if(!Array.isArray(rows)||rows.length>pageSize)throw Object.assign(Error('Cadastro de agentes do Movidesk incompleto'),{code:'invalid_response'});
   collected.push(...rows.filter(p=>p&&p.isActive===true&&Number(p.personType)===1&&[1,3].includes(Number(p.profileType)))
    .map(p=>({id:String(p.id||''),businessName:String(p.businessName||''),isActive:p.isActive,personType:p.personType,profileType:p.profileType,userName:p.userName,emails:Array.isArray(p.emails)?p.emails.filter(e=>e&&typeof e.email==='string').map(e=>({email:e.email})):[]})));
   if(rows.length<pageSize){
    if(cache&&cacheKey){
     try{await cache.put(cacheKey,new Response(JSON.stringify(collected),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=600'}}));}catch{}
    }
    return collected;
   }
  }
  throw Object.assign(Error('Cadastro de agentes do Movidesk excede o limite seguro de paginação'),{code:'pagination_limit'});
 })();
 try{return await movideskAgentDirectoryPromise;}
 finally{movideskAgentDirectoryPromise=null;}
}
function indexMovideskAgents(agents){
 const byLogin=new Map(),byName=new Map(),byInitial=new Map();
 for(const person of agents){
  const id=String(person?.id||'').trim(),name=String(person?.businessName||'').trim(),key=norm(name);
  if(!id||!name)continue;
  const agent={id,name,key};
  if(!byName.has(key))byName.set(key,new Set());
  byName.get(key).add(id);
  const initial=initialKey(name);
  if(initial){if(!byInitial.has(initial))byInitial.set(initial,new Set());byInitial.get(initial).add(id);}
  const emails=Array.isArray(person.emails)?person.emails:[];
  // A Zenvia extension login may be the Movidesk username (userName),
  // rather than one of the person's email addresses. Index both exact
  // identifiers; duplicate identifiers across different agents remain ambiguous.
  const logins=[person.userName,person.email,...emails.map(item=>item?.email)];
  for(const value of logins){
   const login=String(value||'').trim().toLowerCase();
   if(!login)continue;
   if(!byLogin.has(login))byLogin.set(login,new Map());
   byLogin.get(login).set(id,agent);
  }
 }
 return {byLogin,byName,byInitial};
}
function uniqueAgentForLogin(index,login){
 const key=String(login||'').trim().toLowerCase();
 const matches=index.byLogin?.get(key);
 return matches?.size===1?[...matches.values()][0]:null;
}
// Directory metadata only; never expose provider logins or credentials.
async function extensionDirectory(req,res,env){
 const token=env.ZENVIA_VOICE_ACCESS_TOKEN||env.ZENVIA_ACCESS_TOKEN;
 if(!token)return send(res,503,{ok:false,error:'Conexão Zenvia Voice não configurada'});
 // A fila é a fonte primária: diferente do relatório histórico de ramais,
 // ela já entrega número e nome do operador e não exige intervalo de datas.
 let queueRows=[],queueWarning='',reportRows=[],reportWarning='';
 const queueId=String(env.ZENVIA_VOICE_QUEUE_ID||'').trim();
 try{queueRows=await listQueueOperators(token,queueId);}
 catch(error){queueWarning=String(error?.message||'Consulta das filas indisponível').slice(0,180);}
 // O relatório de ramais fica como complemento/fallback para ramais fora de fila.
 try{reportRows=await listExtensions(token);}
 catch(error){reportWarning=String(error?.message||'Relatório de ramais indisponível').slice(0,180);}
 if(!queueRows.length&&!reportRows.length)
  return send(res,503,{ok:false,error:'A Zenvia não retornou ramais. '+(queueWarning||reportWarning||'Verifique a permissão do token.')});
 let index={byLogin:new Map()};
 const movideskToken=String(env.MOVIDESK_TOKEN||'').trim();
 if(movideskToken){
  try{index=indexMovideskAgents(await listMovideskAgents(movideskToken));}
  catch{ /* A associação pela fila Zenvia continua disponível. */ }
 }
 const merged=new Map();
 const keyFor=x=>String(x?.id||'').trim()||String(x?.ramal||x?.numero||'').trim()||String(x?.login||'').trim().toLowerCase();
 for(const x of reportRows)merged.set(keyFor(x),{...x});
 for(const x of queueRows){
  const key=keyFor(x),current=merged.get(key)||{};
  merged.set(key,{...current,...x,id:String(x.id||current.id||''),ramal:String(x.number||current.ramal||current.numero||''),login:String(x.login||current.login||''),queueName:String(x.name||'')});
 }
 const queueIndex=indexQueueOperators(queueRows);
 let matchedNames=0;
 const extensions=[...merged.values()].map(x=>{
  const person=uniqueAgentForLogin(index,x.login),queuePerson=uniqueQueueOperator(queueIndex,x);
  const name=String(person?.name||queuePerson?.name||x.queueName||x.name||'').trim().slice(0,160);
  if(name)matchedNames++;
  return {id:String(x.id||x.ramal||''),number:String(x.ramal||x.numero||x.number||'').trim().slice(0,40),name};
 }).filter(x=>x.id||x.number);
 return send(res,200,{ok:true,extensions,matchedNames,queueOperators:queueRows.length,warning:[queueWarning,reportWarning].filter(Boolean).join(' · ')||undefined});
}
async function extensionLinks(req,res,granted,env){
 const base=(env.SUPABASE_URL||'').replace(/\/$/,'');
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const url=new URL(base+'/rest/v1/audit_monitoria_extension_links');
 if(req.method==='GET'){
  url.searchParams.set('select','extension_id,collaborator_name,active,confirmed_at,updated_at');
  url.searchParams.set('limit','1000');
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(10000)});
  if(!r.ok)return send(res,503,{ok:false,error:'Cadastro de vínculos indisponível'});
  const links=await r.json();
  if(!Array.isArray(links)||links.length>=1000)return send(res,503,{ok:false,error:'Cadastro incompleto'});
  return send(res,200,{ok:true,links});
 }
 const body=req.body;
 if(!body||typeof body!=='object'||Array.isArray(body))return send(res,400,{ok:false,error:'Corpo inválido'});
 const id=String(body.extensionId||'');
 if(!idOK(id)||typeof body.active!=='boolean')return send(res,400,{ok:false,error:'Vínculo inválido'});
 const now=new Date().toISOString();
 if(!body.active){
  url.searchParams.set('extension_id','eq.'+id);
  const r=await fetch(url,{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({active:false,updated_at:now}),signal:AbortSignal.timeout(10000)});
  if(!r.ok)return send(res,503,{ok:false,error:'Falha ao desativar vínculo'});
  const rows=await r.json();
  if(!Array.isArray(rows)||rows.length!==1)return send(res,404,{ok:false,error:'Vínculo não encontrado'});
  return send(res,200,{ok:true});
 }
 const name=String(body.collaborator||'').trim();
 if(!name||name.length>160||body.confirmed!==true)return send(res,400,{ok:false,error:'Confirme o colaborador e o ramal'});
 const people=new URL(base+'/rest/v1/audit_direct_appointments');
 people.searchParams.set('select','collaborator_name');people.searchParams.set('collaborator_name','eq.'+name);people.searchParams.set('sector','eq.Suporte');people.searchParams.set('limit','1');
 const pr=await fetch(people,{headers,signal:AbortSignal.timeout(10000)});
 if(!pr.ok)return send(res,503,{ok:false,error:'Cadastro de colaboradores indisponível'});
 const persons=await pr.json();
 if(!Array.isArray(persons)||!persons.some(p=>p.collaborator_name===name))return send(res,400,{ok:false,error:'Colaborador não localizado'});
 const token=env.ZENVIA_VOICE_ACCESS_TOKEN||env.ZENVIA_ACCESS_TOKEN;
 if(!token)return send(res,503,{ok:false,error:'Conexão Zenvia indisponível'});
 let rows;
 try{rows=await listExtensions(token);}catch{return send(res,503,{ok:false,error:'Cadastro de ramais incompleto ou indisponível'});}
 if(rows.filter(x=>String(x.id)===id).length!==1)return send(res,400,{ok:false,error:'Ramal não confirmado na Zenvia'});
 // Insert only: never silently reassign an existing extension.
 const r=await fetch(url,{method:'POST',headers:{...headers,Prefer:'return=minimal'},body:JSON.stringify({extension_id:id,collaborator_name:name,active:true,confirmed_by:granted.userId,confirmed_at:now,updated_at:now}),signal:AbortSignal.timeout(10000)});
 if(r.status===409)return send(res,409,{ok:false,error:'Ramal já cadastrado; alteração exige revisão do vínculo existente'});
 if(!r.ok)return send(res,503,{ok:false,error:'Falha ao salvar vínculo'});
 return send(res,200,{ok:true});
}
async function calls(req,res,env){
 const token=env.ZENVIA_VOICE_ACCESS_TOKEN||env.ZENVIA_ACCESS_TOKEN;
 if(!token)return send(res,503,{ok:false,error:'Conexão Zenvia Voice não configurada'});
 const from=String(req.query.from||''),to=String(req.query.to||'');
 if(!validDate(from)||!validDate(to)||from>to||days(from,to)>31)
  return send(res,400,{ok:false,error:'Informe um período válido de até 31 dias'});
 const limit=Number(req.query.limit||50),page=Number(req.query.page||1);
 if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(page)||page<1||page>20)
  return send(res,400,{ok:false,error:'Paginação inválida'});
 const collaborator=String(req.query.collaborator||'').trim();
 const result=[];
 let partial=false;
 for(const [kind,path] of [['outbound','/chamada/relatorio'],['inbound','/did/relatorio']]){
  const u=new URL(VOICE+path);
  for(const [k,v] of [['data_inicio',from],['data_fim',to],['posicao',String((page-1)*limit)],['limite',String(limit)]])u.searchParams.set(k,v);
  const r=await provider(u,token);
  if(!r.ok)return send(res,502,{ok:false,error:'Não foi possível consultar a lista de chamadas da Zenvia'});
  const data=await r.json().catch(()=>null);
  if(data?.sucesso===false||!Array.isArray(data?.dados?.relatorio))
    return send(res,502,{ok:false,error:'Formato do relatório de chamadas não reconhecido'});
  partial=partial||data.dados.relatorio.length>=limit;
  result.push(...data.dados.relatorio.map(x=>normalizeCall(x,kind)).filter(Boolean));
 }
 
 let selected=result;
 if(collaborator){
  if(collaborator.length>160)return send(res,400,{ok:false,error:'Colaborador inválido'});
  let extensions;
  try{extensions=await listExtensions(token);}catch{return send(res,503,{ok:false,error:'Cadastro de ramais incompleto ou indisponível'});}
  const base=(env.SUPABASE_URL||'').replace(/\/$/,'');
  const key=env.SUPABASE_SERVICE_ROLE_KEY,headers={apikey:key,Authorization:'Bearer '+key};
  const linksUrl=new URL(base+'/rest/v1/audit_monitoria_extension_links');
  linksUrl.searchParams.set('select','extension_id,collaborator_name,active');
  linksUrl.searchParams.set('limit','1000');
  const lr=await fetch(linksUrl,{headers,signal:AbortSignal.timeout(10000)});
  if(!lr.ok)return send(res,503,{ok:false,error:'Não foi possível conferir os vínculos manuais; sorteio suspenso'});
  const links=await lr.json();
  if(!Array.isArray(links)||links.length>=1000)return send(res,503,{ok:false,error:'Cadastro de vínculos incompleto'});
  const manual=new Map();
  for(const link of links){
   const id=String(link.extension_id||'');
   if(!idOK(id)||manual.has(id)||typeof link.active!=='boolean'||typeof link.collaborator_name!=='string')
    return send(res,503,{ok:false,error:'Cadastro de vínculos inconsistente'});
   manual.set(id,link);
  }
  let agents=[],agentLookupError=null;
  try{agents=await listMovideskAgents(String(env.MOVIDESK_TOKEN||'').trim());}
  catch(error){agentLookupError=error;}
  // The configured Zenvia Support queue can independently identify its operators.
  // Keep the Movidesk failure available as a fallback error, but do not block a
  // positively matched queue operator from being listed.
  const agentIndex=indexMovideskAgents(agents);
  // Calls must use the same verified Support queue directory as the extension screen.
  // Restrict this association to the explicitly configured queue; never infer Support
  // membership from an arbitrary queue returned by the account-wide directory.
  let queueIndex={id:new Map(),number:new Map(),login:new Map()},supportQueueRows=[];
  const supportQueueId=String(env.ZENVIA_VOICE_QUEUE_ID||'').trim();
  if(supportQueueId&&idOK(supportQueueId)){
   try{
    supportQueueRows=await listQueueOperators(token,supportQueueId,true);
    queueIndex=indexQueueOperators(supportQueueRows);
   }catch{ /* Movidesk/manual identity remains available when the configured queue is unavailable. */ }
  }
  const ids=new Set();
  // Use the same authoritative Support roster that feeds the 90-day collaborator selector.
  const rosterNames=[];
  for(let page=0;page<10;page++){
   const rosterUrl=new URL(base+'/rest/v1/audit_direct_appointments');
   for(const [k,v] of Object.entries({
    select:'collaborator_name',
    sector:'eq.Suporte',
    appointment_date:'gte.'+new Date(Date.now()-90*86400000).toISOString().slice(0,10),
    order:'collaborator_name.asc',
    limit:'1000',
    offset:String(page*1000)
   }))rosterUrl.searchParams.set(k,v);
   const rosterResponse=await fetch(rosterUrl,{headers,signal:AbortSignal.timeout(10000)});
   if(!rosterResponse.ok)return send(res,503,{ok:false,error:'Não foi possível validar o cadastro de colaboradores do Suporte'});
   const rosterRows=await rosterResponse.json();
   if(!Array.isArray(rosterRows))return send(res,503,{ok:false,error:'Cadastro de colaboradores inválido'});
   for(const row of rosterRows){const name=String(row.collaborator_name||'').trim();if(name)rosterNames.push(name);}
   if(rosterRows.length<1000)break;
   if(page===9)return send(res,503,{ok:false,error:'Cadastro de colaboradores incompleto; consulta de voz suspensa'});
  }
  const queueOperatorsByName=new Map();
  for(const operator of supportQueueRows){
   const key=norm(operator.name);
   const identityKey=String(operator.id||operator.number||operator.login||'');
   if(!key||!identityKey)continue;
   if(!queueOperatorsByName.has(key))queueOperatorsByName.set(key,new Set());
   queueOperatorsByName.get(key).add(identityKey);
  }
  const rosterByName=new Map(),rosterByInitial=new Map();
  for(const name of rosterNames){
   const key=norm(name),initial=initialKey(name);
   if(!rosterByName.has(key))rosterByName.set(key,new Set());
   rosterByName.get(key).add(key);
   if(initial){if(!rosterByInitial.has(initial))rosterByInitial.set(initial,new Set());rosterByInitial.get(initial).add(key);}
  }
  const requested=norm(collaborator),requestedInitial=initialKey(collaborator);
  const identity=new Map();
  for(const ext of extensions){
   const id=String(ext?.id||'');
   if(!idOK(id)||extensions.filter(x=>String(x?.id||'')===id).length!==1)continue;
   if(manual.has(id)&&manual.get(id).active===true){
    const link=manual.get(id);
    if(link.collaborator_name===collaborator){ids.add(id);identity.set(id,'confirmed_manual');}
    continue;
   }
   const queuePerson=uniqueQueueOperator(queueIndex,ext);
   if(queuePerson){
    const queueName=norm(queuePerson.name);
    // Exact name plus a unique active Support roster entry is required. Ambiguous
    // names or duplicate queue matches are deliberately not auto-associated.
    if(queueName===requested&&rosterByName.get(requested)?.size===1&&
       queueOperatorsByName.get(requested)?.size===1){
     ids.add(id);identity.set(id,'zenvia_support_queue_unique_name');continue;
    }
   }
   const person=uniqueAgentForLogin(agentIndex,ext.login);
   if(!person)continue;
   const personKey=norm(person.name),personInitial=initialKey(person.name);
   if(personKey===requested){
    if(rosterByName.get(requested)?.size!==1||agentIndex.byName.get(requested)?.size!==1)continue;
    ids.add(id);identity.set(id,'movidesk_unique_email_and_name');continue;
   }
   const rosterMatches=rosterByInitial.get(personInitial);
   const agentMatches=agentIndex.byInitial.get(personInitial);
   if(personInitial&&personInitial===requestedInitial&&rosterMatches?.size===1&&
      agentMatches?.size===1&&agentMatches.has(person.id)){
    ids.add(id);identity.set(id,'movidesk_unique_email_and_abbreviated_name');
   }
  }
  if(!ids.size&&agentLookupError){
   if(agentLookupError?.code==='rate_limited')return send(res,503,{ok:false,error:'A API do Movidesk atingiu o limite de consultas. Aguarde '+(Number(agentLookupError.retryAfter)||60)+' segundos e tente novamente.'});
   if(agentLookupError?.code==='token_missing'||agentLookupError?.status===401||agentLookupError?.status===403)return send(res,503,{ok:false,error:'A credencial do Movidesk não está configurada ou foi recusada pelo serviço.'});
   return send(res,503,{ok:false,error:'Não foi possível consultar o cadastro de agentes do Movidesk. A consulta foi interrompida para não associar ligações sem confirmação.'});
  }
  if(!ids.size)return send(res,200,{ok:true,from,to,calls:[],partial:false,reason:'Não foi possível associar automaticamente o login de um ramal a este colaborador de forma única no cadastro de agentes do Movidesk'});
  // Check only calls in the current page, in bounded batches. Avoid PostgREST's global row cap.
  const used=new Set();
  const eligible=result.filter(c=>ids.has(c.extensionId)&&c.durationSeconds>0);
  if(req.query.includeReviewed!=='true'){
   for(const kind of ['outbound','inbound']){
    const candidates=[...new Set(eligible.filter(c=>c.kind===kind).map(c=>c.id))];
    for(let i=0;i<candidates.length;i+=50){
     const batch=candidates.slice(i,i+50);
     const history=new URL(base+'/rest/v1/audit_monitoria_reviews');
     for(const [k,value] of Object.entries({select:'source_id,recording_kind',channel:'eq.voice',recording_kind:'eq.'+kind,source_id:'in.('+batch.join(',')+')',limit:'1000'}))history.searchParams.set(k,value);
     const hr=await fetch(history,{headers,signal:AbortSignal.timeout(10000)});
     if(!hr.ok)return send(res,503,{ok:false,error:'Não foi possível conferir monitorias anteriores; sorteio suspenso'});
     const reviews=await hr.json();
     if(!Array.isArray(reviews)||reviews.length>=1000)return send(res,409,{ok:false,error:'Histórico da amostra incompleto; sorteio suspenso'});
     for(const review of reviews)used.add(review.recording_kind+':'+review.source_id);
    }
   }
  }
  selected=result.filter(c=>ids.has(c.extensionId)&&c.durationSeconds>0&&(req.query.includeReviewed==='true'||!used.has(c.kind+':'+c.id))).map(c=>({...c,identitySource:identity.get(c.extensionId)}));
 }
 return send(res,200,{ok:true,from,to,page,limit,partial,calls:selected.map(({extensionId,...call})=>call).sort((a,b)=>b.started.localeCompare(a.started))});

}
// Return a short-lived provider recording reference only after authenticated authorization.
function officialRecording(raw){
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&u.hostname==='voice-app.zenvia.com'&&/^\/rec\/?$/.test(u.pathname)?u:null;}catch{return null;}
}
async function directPlayback(req,res,token,id,kind){
 const detail=await provider(VOICE+(kind==='inbound'?'/did/chamada/':'/chamada/')+id,token);
 if(!detail.ok)return false;
 const body=await detail.json().catch(()=>null),record=body?.dados;
 if(body?.sucesso===false||String(record?.id||'')!==id)return false;
 const u=officialRecording(record.url_gravacao);
 if(!u)return false;
 let media;
 try{media=await fetch(u,{headers:{Accept:'audio/*',Range:'bytes=0-63'},redirect:'manual',signal:AbortSignal.timeout(12000)});}
 catch{return false;}
 const type=(media.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 const isAudio=media.ok&&['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/aac','audio/webm'].includes(type);
 if(media.body)await media.body.cancel().catch(()=>{});
 if(isAudio){send(res,200,{ok:true,mode:'provider_audio',audioUrl:u.href});return true;}
 if(media.ok&&type==='text/html'||media.status>=300&&media.status<400){send(res,200,{ok:true,mode:'provider_viewer',viewerUrl:u.href});return true;}
 return false;
}
async function audio(req,res,env){
 const token=env.ZENVIA_VOICE_ACCESS_TOKEN||env.ZENVIA_ACCESS_TOKEN;
 if(!token)return send(res,503,{ok:false,error:'Zenvia Voice não configurada'});
 const id=String(req.query.id||''),kind=String(req.query.kind||'outbound');
 if(!idOK(id)||!['outbound','inbound'].includes(kind))return send(res,400,{ok:false,error:'Chamada inválida'});
 if(req.query.playback==='direct'&&await directPlayback(req,res,token,id,kind))return;
 let result, viewer=null;
 const viewerResponse=()=>send(res,200,{ok:true,mode:'provider_viewer',viewerUrl:viewer.href});
 if(kind==='inbound'){
  // A URL da gravação vem da resposta autenticada por ID, nunca de parâmetro do usuário.
  const detail=await provider(VOICE+'/did/chamada/'+id,token);
  if(!detail.ok)return send(res,502,{ok:false,error:'Detalhes da chamada recebida indisponíveis'});
  const body=await detail.json().catch(()=>null);
  const record=body?.dados;
  if(body?.sucesso===false||String(record?.id||'')!==id)
   return send(res,502,{ok:false,error:'Chamada não confirmada pela Zenvia'});
  const recording=String(record.url_gravacao||'');
  if(!recording)return send(res,404,{ok:false,error:'Esta ligação não possui gravação disponível'});
  let u;
  try{u=new URL(recording)}catch{return send(res,502,{ok:false,error:'Endereço da gravação inválido'})}
  // Allow only documented recording hosts; block arbitrary hosts, ports and redirects.
  if(u.protocol!=='https:'||u.port!==''||
     !['api.evoline.com.br','voice-api.zenvia.com','voice-app.zenvia.com'].includes(u.hostname)||
     (u.hostname==='voice-app.zenvia.com'&&!/^\/rec\/?$/.test(u.pathname))||
     u.username||u.password)
   return send(res,409,{ok:false,error:'Hospedagem da gravação ainda não homologada',recordingHost:/^[a-z0-9.-]{1,253}$/.test(u.hostname)?u.hostname:'indisponível'});
  if(u.hostname==='voice-app.zenvia.com')viewer=u;
  try{result=await fetch(u,{method:'GET',headers:{Accept:'audio/*'},redirect:'manual',signal:AbortSignal.timeout(25000)});}catch(e){if(viewer)return viewerResponse();throw e;}
  // Official /rec page may be HTML or redirect to media rather than an audio file.
  // Do not follow arbitrary redirects or relay the page markup.
  if(viewer&&(result.status>=300&&result.status<400||/^text\/html/i.test(result.headers.get('content-type')||'')))return viewerResponse();
 }else{
  result=await provider(VOICE+'/chamada/'+id+'/gravacao',token,'audio/mpeg');
 }
 if(!result.ok)return send(res,result.status===404?404:502,{ok:false,error:'Gravação não disponível para esta chamada'});
 const type=(result.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/aac','audio/webm','application/octet-stream'].includes(type)){
  if(viewer)return viewerResponse();return send(res,502,{ok:false,error:'A Zenvia não retornou um áudio reconhecido'});
 }
 const length=Number(result.headers.get('content-length')||'0');
 if(viewer&&length>4*1024*1024)return viewerResponse();
 if(length>MAX_AUDIO)return send(res,413,{ok:false,error:'Gravação acima do limite de 16 MB'});
 // Read at most MAX_AUDIO+1; never blindly buffer unbounded remote content.
 const reader=result.body?.getReader();if(!reader)return send(res,502,{ok:false,error:'Áudio indisponível'});
 const chunks=[];let size=0;
 try{
  for(;;){
   const part=await reader.read();if(part.done)break;
   size+=part.value.byteLength;
   if(viewer&&size>4*1024*1024){await reader.cancel();return viewerResponse();}
   if(size>MAX_AUDIO){await reader.cancel();return send(res,413,{ok:false,error:'Gravação excede 16 MB'});}
   chunks.push(part.value);
  }
 }finally{reader.releaseLock();}
 if(size<16){if(viewer)return viewerResponse();return send(res,502,{ok:false,error:'A gravação está vazia ou incompleta'});}
 res.setHeader('Content-Type',type==='application/octet-stream'?'audio/mpeg':type);
 res.setHeader('Content-Disposition',`attachment; filename="ligacao-${id}.mp3"`);
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 return res.status(200).send(Buffer.concat(chunks.map(x=>Buffer.from(x)),size));
}
export default async function handler(req,res,runtimeEnv={}){
 const env={...(globalThis.process?.env||{}),...runtimeEnv};
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET'&&!(req.method==='POST'&&req.query.action==='extensionLinks'))return send(res,405,{ok:false,error:'Método não permitido'});
 try{
  const granted=await authorize(req,env);
  if(!granted.ok)return send(res,granted.status,{ok:false,error:granted.error});
  const action=String(req.query.action||'');
  if(action==='extensionLinks'&&granted.admin)return await extensionLinks(req,res,granted,env);
  if(action==='extensions'&&granted.admin)return await extensionDirectory(req,res,env);
  if(action==='calls')return await calls(req,res,env);
  if(action==='audio')return await audio(req,res,env);
  return send(res,400,{ok:false,error:'Consulta desconhecida'});
 }catch{return send(res,502,{ok:false,error:'Não foi possível consultar a Zenvia'});}
}
