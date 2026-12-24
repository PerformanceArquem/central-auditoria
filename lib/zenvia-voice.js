// Zenvia Voice (TotalVoice): somente leitura, métricas agregadas e acesso administrativo.
// Os números de telefone, gravações e o Access-Token nunca são retornados ao navegador.
const BASE='https://voice-api.zenvia.com';
const PAGE=200,MAX_PAGES=20,MAX_DAYS=31;
const fail=(res,status,error)=>res.status(status).json({ok:false,error});
const day=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s||'')))return false;
 const ms=Date.parse(s+'T12:00:00Z');
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===s;};
const utcDay=s=>Date.parse(s+'T12:00:00Z');
const seconds=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?Math.round(n):0};
const measuredSeconds=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)&&n>=0?Math.round(n):null};
const talkSeconds=leg=>{const seconds=measuredSeconds(leg?.duracao_falada_segundos);if(seconds!==null)return seconds;const text=leg?.duracao_falada;if(typeof text!=='string'||!/^\d{1,3}:[0-5]\d:[0-5]\d$/.test(text))return null;const [h,m,s]=text.split(':').map(Number);return h*3600+m*60+s;};
const status=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const attended=x=>['atendida','atendido','answered','completada'].includes(status(x));
const missed=x=>['sem resposta','nao atendida','nao atendido','nao_atendida','ocupado','ocupada','congestionado','falha','cancelada','cancelado','nao existe','failed','busy','no answer'].includes(status(x));
const dateOf=x=>String(x.data_inicio||x.data_criacao||x.destino?.data_inicio||'').slice(0,10);
export default async function handler(req,res,runtimeEnv={}){
  const env={...(typeof process!=='undefined'?process.env:{}),...(runtimeEnv||{})};
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET')return fail(res,405,'Método não permitido');
  const base=(env.SUPABASE_URL||'').replace(/\/$/,'');
  const key=env.SUPABASE_SERVICE_ROLE_KEY;
  if(!/^https:\/\//.test(base)||!key)return fail(res,503,'Autenticação da Central indisponível');
  const match=/^Bearer\s+(.+)$/i.exec(req.headers.authorization||'');
  if(!match)return fail(res,401,'É necessário entrar na Central de Auditoria');
  const ctrl=new AbortController();
  const timeout=setTimeout(()=>ctrl.abort(),45000);
  try{
    // A mesma chave privada já usada pelos dois serviços autentica consultas internas somente leitura.
    let trustedService=match[1]===key;
    if(!trustedService){
      // Aceitar somente um JWT service_role confirmado pelo próprio Supabase deste projeto.
      let claims=null;try{claims=JSON.parse(Buffer.from(match[1].split('.')[1]||'','base64url').toString('utf8'));}catch(_){/* sessão de usuário segue o fluxo normal */}
      if(claims?.role==='service_role'||match[1].startsWith('sb_secret_')){
        const verified=await fetch(base+'/rest/v1/audit_users?select=user_id&limit=0',{headers:match[1].startsWith('sb_secret_')?{apikey:match[1]}:{apikey:key,Authorization:'Bearer '+match[1]},signal:ctrl.signal});
        if(!verified.ok)return fail(res,401,'Credencial interna recusada');
        trustedService=true;
      }
    }
    if(!trustedService){
    const userResponse=await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+match[1]},signal:ctrl.signal});
    if(!userResponse.ok)return fail(res,401,'Sessão inválida ou expirada');
    const user=await userResponse.json();
    if(!user?.id)return fail(res,401,'Sessão inválida');
    const acl=new URL(base+'/rest/v1/audit_users');
    acl.searchParams.set('select','role,is_active');
    acl.searchParams.set('user_id','eq.'+user.id);
    acl.searchParams.set('limit','1');
    const profile=await fetch(acl,{headers:{apikey:key,Authorization:'Bearer '+key},signal:ctrl.signal});
    if(!profile.ok)return fail(res,503,'Não foi possível validar o perfil');
    const permissions=await profile.json();
    if(!Array.isArray(permissions)||!permissions.some(x=>String(x.role).toLowerCase()==='admin'&&x.is_active!==false))
      return fail(res,403,'Somente administradores podem consultar indicadores de voz');
    }
    const start=Array.isArray(req.query?.start)?'':String(req.query?.start||'');
    const end=Array.isArray(req.query?.end)?'':String(req.query?.end||'');
    if(!day(start)||!day(end)||utcDay(end)<utcDay(start)||utcDay(end)-utcDay(start)>MAX_DAYS*86400000)
      return fail(res,400,'Informe um período válido de até 31 dias');
    const token=env.ZENVIA_VOICE_ACCESS_TOKEN||env.ZENVIA_ACCESS_TOKEN;
    if(!token)return fail(res,503,'Zenvia Voice não configurada no servidor');
    // Descobre possíveis filas a partir da configuração das URAs, sem gravar nada.
    // Apenas IDs/nomes de URA (não retorna estrutura, falas TTS, telefones ou ramais).
    if(req.query?.check==='queues'){
      const response=await fetch(BASE+'/ura/relatorio',{method:'GET',
        headers:{'Access-Token':token,Accept:'application/json'},signal:ctrl.signal});
      if(!response.ok)return fail(res,502,'Não foi possível consultar as URAs da Zenvia');
      const body=await response.json();
      const uras=body?.dados?.relatorio;
      if(body?.sucesso===false||!Array.isArray(uras)||uras.length>500)
        return fail(res,502,'Formato de URAs não reconhecido');
      const found=new Map();
      for(const ura of uras){
        const uraName=String(ura?.nome||'URA sem nome').slice(0,70);
        // Algumas contas recebem a estrutura como string JSON; nunca
        // tratar estrutura ausente/inválida como prova de ausência de filas.
        let actions=ura?.dados;
        if(typeof actions==='string'){
          try{actions=JSON.parse(actions);}catch(_){
            return fail(res,502,'Estrutura de URA incompatível; descoberta incompleta');
          }
        }
        if(!Array.isArray(actions)||actions.length>200)
          return fail(res,502,'Estrutura de URA incompatível; descoberta incompleta');
        for(const item of actions){
          if(String(item?.acao||'').toLowerCase()!=='fila')continue;
          const queueId=String(item?.acao_dados?.fila_id||'');
          if(!/^[1-9]\d{0,11}$/.test(queueId))continue;
          if(!found.has(queueId))found.set(queueId,new Set());
          found.get(queueId).add(uraName);
        }
      }
      // Consultar o nome oficial da fila ajuda a distinguir Suporte de outras URAs.
      // Limite baixo de consultas e resposta restrita a ID/nome para não vazar ramais.
      const candidates=[...found];
      if(candidates.length>25)
        return fail(res,502,'Muitas filas candidatas; valide diretamente na Zenvia');
      // Comparação limitada aos números de ramal aprovados, configurados no servidor.
      // Não devolve nomes, logins, chaves webphone ou outros ramais da conta.
      const approvedRaw=String(env.ZENVIA_SUPPORT_EXTENSION_NUMBERS||'').trim();
      const approved=approvedRaw?approvedRaw.split(',').map(x=>x.trim()):[];
      const approvedValid=approved.length>0&&approved.length<=100&&
        approved.every(x=>/^\d{1,12}$/.test(x))&&new Set(approved).size===approved.length;
      const supportQueue=String(env.ZENVIA_VOICE_QUEUE_ID||'').trim();
      let supportDiscovery=null;
      const queues=await Promise.all(candidates.map(async([id,names])=>{
        let name=null,verified=false;
        try{
          const r=await fetch(BASE+'/fila/'+id,{method:'GET',
            headers:{'Access-Token':token,Accept:'application/json'},signal:ctrl.signal});
          if(r.ok){
            const d=await r.json();
            if(d?.sucesso!==false&&String(d?.dados?.id||'')===id){
              name=String(d.dados.nome||'').slice(0,80)||null;
              verified=true;
              if(approvedValid&&id===supportQueue){
                const rows=d.dados.ramais;
                if(Array.isArray(rows)&&rows.length<=500){
                  const matches=approved.map(number=>{
                    const ids=[...new Set(rows.filter(row=>String(row?.ramal||'').trim()===number)
                      .map(row=>String(row?.id||'')).filter(value=>/^[1-9]\d{0,11}$/.test(value)))];
                    return {number,id:ids.length===1?ids[0]:null,ambiguous:ids.length>1};
                  });
                  const ids=matches.map(x=>x.id).filter(Boolean);
                  supportDiscovery={queueId:id,matches,
                    complete:ids.length===approved.length&&new Set(ids).size===ids.length};
                }
              }
            }
          }
        }catch(_){ /* Fila candidata permanece sem confirmação. */ }
        return {id,name,verified,uras:[...names].slice(0,10)};
      }));
      return res.status(200).json({ok:true,discovery:true,queues,supportDiscovery,
        requiresConfirmation:true,note:'IDs candidatos extraídos das URAs; confirme a fila do Suporte antes de configurar.'});
    }
    // Escopo de entrada: somente DIDs explicitamente autorizados para a URA do Suporte.
    const configuredDidRaw=String(env.ZENVIA_URA_DID_NUMBERS||'').trim();
    const normalizeDid=value=>{
      let digits=String(value??'').replace(/\D/g,'');
      if((digits.length===12||digits.length===13)&&digits.startsWith('55'))digits=digits.slice(2);
      return digits;
    };
    const configuredDids=configuredDidRaw?configuredDidRaw.split(',').map(x=>normalizeDid(x.trim())):[];
    const didConfigValid=configuredDids.length>0&&configuredDids.length<=20&&
      configuredDids.every(x=>/^\d{10,11}$/.test(x))&&new Set(configuredDids).size===configuredDids.length;
    const configuredExtensions=String(env.ZENVIA_SUPPORT_EXTENSION_IDS||'').trim();
    const ids=configuredExtensions?configuredExtensions.split(',').map(x=>x.trim()):[];
    const supportMappingValid=ids.length>0&&ids.length<=100&&
      ids.every(x=>/^[0-9]{1,12}$/.test(x))&&new Set(ids).size===ids.length;
    if(!didConfigValid||!supportMappingValid)
      return fail(res,503,'Escopo de Suporte não homologado: configure DIDs e ramais aprovados.');
    const didDirectoryResponse=await fetch(BASE+'/did',{method:'GET',
      headers:{'Access-Token':token,Accept:'application/json'},signal:ctrl.signal});
    if(!didDirectoryResponse.ok)return fail(res,502,'Não foi possível validar os DIDs autorizados');
    const didDirectory=await didDirectoryResponse.json();
    const didRows=Array.isArray(didDirectory?.dados)?didDirectory.dados:
      Array.isArray(didDirectory?.dados?.relatorio)?didDirectory.dados.relatorio:null;
    if(didDirectory?.sucesso===false||!didRows||didRows.length>500)
      return fail(res,502,'Formato do cadastro de DIDs não reconhecido');
    const supportDids=[];
    for(const number of configuredDids){
      const matches=didRows.filter(row=>normalizeDid(row?.numero)===number&&/^[1-9]\d{0,11}$/.test(String(row?.id||'')));
      if(matches.length!==1)return fail(res,503,'Escopo de Suporte não homologado: DID ausente ou ambíguo.');
      supportDids.push({id:String(matches[0].id),number});
    }
    if(new Set(supportDids.map(x=>x.id)).size!==supportDids.length)
      return fail(res,503,'Escopo de Suporte não homologado: IDs de DID duplicados.');
    const supportSet=new Set(ids);
    const probeOnly=req.query?.check==='1';
    if(probeOnly){
      const queueId=String(env.ZENVIA_VOICE_QUEUE_ID||'').trim();
      const queueConfigured=/^[1-9]\d{0,11}$/.test(queueId);
      const endpoints=[
        {channel:'outbound',path:'/chamada/relatorio'},
        ...supportDids.map(did=>({channel:'inbound',path:'/did/'+did.id+'/relatorio'}))
      ];
      if(queueConfigured)endpoints.push({channel:'queue',path:'/fila/'+queueId+'/relatorio'});
      const checks=await Promise.all(endpoints.map(async item=>{
        const u=new URL(BASE+item.path);
        u.searchParams.set('data_inicio',start);
        u.searchParams.set('data_fim',end);
        u.searchParams.set('posicao','0');
        u.searchParams.set('limite','1');
        try{
          const response=await fetch(u,{method:'GET',
            headers:{'Access-Token':token,Accept:'application/json'},signal:ctrl.signal});
          if(!response.ok){
            return {channel:item.channel,status:response.status===401||response.status===403?'unauthorized':
              response.status===429?'rate_limited':'provider_error'};
          }
          const body=await response.json();
          return {channel:item.channel,status:body?.sucesso!==false&&
            Array.isArray(body?.dados?.relatorio)&&Number.isInteger(Number(body?.dados?.total))?
            'ok':'invalid_schema'};
        }catch(_){return {channel:item.channel,status:'unreachable'};}
      }));
      const voiceReady=checks.filter(x=>x.channel!=='queue').every(x=>x.status==='ok')&&didConfigValid&&supportMappingValid;
      const queueReady=queueConfigured&&checks.some(x=>x.channel==='queue'&&x.status==='ok');
      // Não anunciar integração pronta enquanto o TME da fila não foi validado.
      return res.status(200).json({ok:true,diagnostic:true,provider:'Zenvia Voice',
        queueConfigured,checks,voiceReady,queueReady,ready:voiceReady&&queueReady,
        note:'Diagnóstico não contém números, gravações, chamadas ou credenciais.'});
    }
    const fetchAll=async path=>{
      let all=[],offset=0;
      for(let page=0;page<MAX_PAGES;page++){
        const url=new URL(BASE+path);
        url.searchParams.set('data_inicio',start);
        url.searchParams.set('data_fim',end);
        url.searchParams.set('posicao',String(offset));
        url.searchParams.set('limite',String(PAGE));
        const r=await fetch(url,{method:'GET',headers:{'Access-Token':token,Accept:'application/json'},signal:ctrl.signal});
        if(!r.ok)throw Error('Resposta não disponível da Zenvia Voice');
        const body=await r.json();
        if(body?.sucesso===false||!Array.isArray(body?.dados?.relatorio))
          throw Error('Formato de relatório Zenvia não reconhecido');
        const rows=body.dados.relatorio;
        all.push(...rows);
        const total=body.dados.total==null?NaN:Number(body.dados.total);
        if(!Number.isFinite(total)||total<0||!Number.isInteger(total))
          throw Error('Total de registros invalido na paginacao Zenvia');
        if(total>PAGE*MAX_PAGES)throw Error('Relatorio supera o limite seguro de paginacao');
        if(offset+rows.length>=total)return all;
        // A API pode devolver pagina menor que o limite solicitado.
        // Nunca concluir o relatório enquanto o total da origem indicar mais registros.
        if(!rows.length)throw Error('Paginacao incompleta da Zenvia');
        offset+=rows.length;
      }
      throw Error('Relatório excede limite de consulta; reduza o período');
    };
    // Nunca consultar /did/relatorio global: mistura departamentos da conta.
    const queueConfigured=false; // TME fica indisponível até homologar a fila contra a URA.
    const queueCalls=null;
    const [allOutbound,didReports]=await Promise.all([
      fetchAll('/chamada/relatorio'),
      Promise.all(supportDids.map(did=>fetchAll('/did/'+did.id+'/relatorio')))
    ]);
    const outbound=allOutbound.filter(call=>supportSet.has(String(call.ramal_id_origem||'').trim()));
    const inbound=didReports.flat();
    const days=new Map(),extensions=new Map();
    const summary={total:0,inbound:0,outbound:0,answered:0,unanswered:0,
      durationSeconds:0,talkSeconds:0,tmaSeconds:null,tmeSeconds:null,unclassified:0,inProgress:0};
    const seen=new Set();
    let validTalkSamples=0,missingTalkSamples=0;
    const supportMetrics={total:0,inbound:0,outbound:0,answered:0,unanswered:0,inProgress:0,
      unclassified:0,talkSeconds:0,tmaSeconds:null,tmaSamples:0,tmaMissingSamples:0};
    for(const [direction,list] of [['outbound',outbound],['inbound',inbound]]){
      for(const call of list){
        const identity=String(call.id??'');
        if(identity){const key=direction+':'+identity;if(seen.has(key))continue;seen.add(key);}
        const date=dateOf(call);
        if(!day(date)||date<start||date>end)continue;
        const leg=direction==='outbound'?call.destino||{}:call;
        const ok=attended(leg.status);
        const inProgress=call.ativa===true||call.ativa===1||call.ativo===true||call.ativo===1||status(call.status_geral)==='curso';
        const kind=inProgress?'inProgress':ok?'answered':missed(leg.status)?'unanswered':'unclassified';
        const duration=seconds(leg.duracao_segundos);
        const talk=talkSeconds(leg);
        summary.total++;summary[direction]++;
        summary[kind]++;
        if(kind==='answered'){
          summary.durationSeconds+=duration;
          if(talk===null)missingTalkSamples++;
          else {validTalkSamples++;summary.talkSeconds+=talk;}
        }
        const d=days.get(date)||{date,total:0,answered:0,unanswered:0,inProgress:0,unclassified:0};
        d.total++;d[kind]++;days.set(date,d);
        const ext=String(direction==='outbound'?call.ramal_id_origem||'':call.ramal_id||'').trim();
        if(supportSet.has(ext)||direction==='inbound'){
          supportMetrics.total++;supportMetrics[direction]++;supportMetrics[kind]++;
          if(kind==='answered'){
            if(talk===null)supportMetrics.tmaMissingSamples++;
            else {supportMetrics.tmaSamples++;supportMetrics.talkSeconds+=talk;}
          }
        }
        if(/^\d{1,12}$/.test(ext)){
          const e=extensions.get(ext)||{extension:ext,total:0,answered:0,unanswered:0,inProgress:0,unclassified:0,talkSeconds:0,missingTalkSamples:0};
          e.total++;e[kind]++;if(kind==='answered'){if(talk===null)e.missingTalkSamples++;else e.talkSeconds+=talk;}extensions.set(ext,e);
        }
      }
    }
    const queueSummary={configured:queueConfigured,queueId:queueConfigured?queueId:null,
      calls:null,waitSampleCount:0,waitTotalSeconds:null,tmeSeconds:null,missingWaitSamples:null,waitCoverageComplete:false};
    if(queueCalls){
      const queueSeen=new Set(),unique=[];
      for(const row of queueCalls){
        const id=String(row.id??'');
        if(id&&queueSeen.has(id))continue;
        if(id)queueSeen.add(id);
        const date=dateOf(row);
        if(day(date)&&date>=start&&date<=end)unique.push(row);
      }
      queueSummary.calls=unique.length;
      let waitSum=0,missing=0;
      for(const row of unique){
        const raw=row.tempo_espera;
        // A API pode retornar null: nao transformar campo ausente em 0 nem inventar TME.
        if(raw==null||raw===''){missing++;continue;}
        const n=Number(raw);
        if(!Number.isFinite(n)||n<0){missing++;continue;}
        waitSum+=n;queueSummary.waitSampleCount++;
      }
      queueSummary.missingWaitSamples=missing;
      queueSummary.waitTotalSeconds=waitSum;
      // Calcular apenas com tempos de espera efetivamente medidos.
      // Sem amostras válidas, manter indisponível; com lacunas, marcar média parcial.
      queueSummary.tmeSeconds=queueSummary.waitSampleCount>0?
        Math.round(waitSum/queueSummary.waitSampleCount):null;
      queueSummary.waitCoverageComplete=unique.length>0&&missing===0;
      summary.tmeSeconds=queueSummary.tmeSeconds;
    }
    // Tempo medio de atendimento (conversa), sem incluir tentativa/chamada nao atendida.
    // Only recorded talk times form the sample mean. Missing samples must never count as zero.
    // The sum below is an observed partial sum when coverage is incomplete, NOT a full total.
    summary.tmaSeconds=validTalkSamples>0?Math.round(summary.talkSeconds/validTalkSamples):null;
    summary.talkCoverageComplete=summary.answered>0&&missingTalkSamples===0;
    summary.tmaSamples=validTalkSamples;
    summary.tmaMissingSamples=missingTalkSamples;
    supportMetrics.tmaSeconds=supportMetrics.tmaSamples>0?
      Math.round(supportMetrics.talkSeconds/supportMetrics.tmaSamples):null;
    supportMetrics.talkCoverageComplete=supportMetrics.answered>0&&supportMetrics.tmaMissingSamples===0;
    const names=await extensionNames(base,key,token,ctrl.signal).catch(()=>new Map());
    for(const row of extensions.values()){row.name=names.get(row.extension)||'Nome não cadastrado';row.talkCoverageComplete=row.answered>0&&row.missingTalkSamples===0;}
    // TME exige timestamps de fila, que não constam deste extrato.
    return res.status(200).json({ok:true,provider:'Zenvia Voice',from:start,to:end,summary,
      support:{configured:true,scope:'DIDs e ramais do Suporte homologados',metrics:supportMetrics},
      queue:queueSummary,
      byDay:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),
      byExtension:[...extensions.values()].filter(row=>supportSet.has(row.extension)).sort((a,b)=>b.total-a.total).slice(0,100),
      limitations:['TME indisponível: fila do Suporte ainda não homologada contra a URA','TMA calculado somente sobre chamadas atendidas com duração falada disponível; cobertura parcial explicitada por amostras',
        'Chamadas em andamento e com status desconhecido não são classificadas como não atendidas',
        'Nenhum número, áudio ou gravação é exposto']});
  }catch(error){
    return fail(res,error?.name==='AbortError'?504:502,
      error?.name==='AbortError'?'Tempo limite na consulta Zenvia':'Não foi possível consolidar os dados de voz');
  }finally{clearTimeout(timeout);}
}

async function extensionNames(base,key,token,signal){
 const [directoryResponse,peopleResponse]=await Promise.all([
  fetch(BASE+'/ramal/relatorio',{method:'GET',headers:{'Access-Token':token,Accept:'application/json'},signal}),
  fetch(base+'/rest/v1/audit_email_recipients?select=email,name,collaborator_name&limit=500',{headers:{apikey:key,Authorization:'Bearer '+key},signal})
 ]);
 if(!directoryResponse.ok)throw Error('Cadastro Zenvia indisponível');
 const raw=await directoryResponse.json(),people=peopleResponse.ok?await peopleResponse.json():[];
 if(raw?.sucesso===false||!Array.isArray(raw?.dados?.relatorio)||raw.dados.relatorio.length>500)throw Error('Cadastro incompatível');
 const names=new Map();
 for(const row of raw.dados.relatorio){
  const id=String(row.id||'');if(!/^\d{1,12}$/.test(id))continue;
  const login=String(row.login||'').trim().toLowerCase();
  const person=Array.isArray(people)?people.find(x=>String(x.email||'').trim().toLowerCase()===login):null;
  const named=String(row.nome||row.nome_exibicao||row.name||person?.collaborator_name||person?.name||'').trim();
  // O identificador de login é a alternativa cadastral; nunca retornar email completo, telefone ou chave webphone.
  const label=named||login.split('@')[0].replace(/[._-]+/g,' ').replace(/\b\p{L}/gu,c=>c.toUpperCase());
  if(label)names.set(id,label.replace(/[\r\n\t]/g,' ').slice(0,80));
 }
 return names;
}
