// Read-only, bounded selection of support chat candidates from existing synchronized data.
// Never persists media, transcripts or marks a monitoring review as completed.
const json=(res,status,data)=>{res.setHeader('Cache-Control','private, no-store');return res.status(status).json(data)};
export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{ok:false,error:'Método não permitido'});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
 const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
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

  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
  const from=String(req.query.from||''),to=String(req.query.to||'');
  if(!valid(from)||!valid(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>366)return json(res,400,{ok:false,error:'Informe datas válidas em um período de até 366 dias'});
  const start=new Date(from+'T00:00:00-03:00').toISOString();
  const end=new Date(Date.parse(to+'T00:00:00-03:00')+86400000).toISOString();
  const u=new URL(base+'/rest/v1/audit_direct_tickets');
  const select='ticket_id,created_at_source,source_synced_at,subject:payload->>subject,status:payload->>status,owner:payload->owner,team:payload->>ownerTeam,service:payload->>serviceFirstLevel,clients:payload->clients';
  for(const [k,v] of Object.entries({select,created_at_source:'gte.'+start,and:'(created_at_source.lt.'+end+')',or:'(payload->>ownerTeam.eq.Suporte,payload->>serviceFirstLevel.eq.Suporte)',order:'created_at_source.desc,ticket_id.desc',limit:'1001'}))u.searchParams.set(k,v);
  const result=await fetch(u,{headers,signal:AbortSignal.timeout(20000)});
  if(!result.ok)return json(res,503,{ok:false,error:'Não foi possível consultar os chamados criados'});
  const raw=await result.json();if(!Array.isArray(raw))throw Error('Formato inválido');
  const rows=raw.slice(0,1000).map(t=>({
    id:String(t.ticket_id),createdAt:t.created_at_source,
    subject:String(t.subject||'Sem assunto'),status:String(t.status||'Não informado'),
    owner:String(t.owner?.businessName||t.owner?.fullName||'Sem responsável'),
    client:Array.isArray(t.clients)?t.clients.map(c=>c.businessName||c.organization?.businessName||'').filter(Boolean).join(', '):'',
    team:String(t.team||''),service:String(t.service||''),syncedAt:t.source_synced_at
  }));
  return json(res,200,{ok:true,from,to,rows,partial:raw.length>1000,scope:'Suporte atual ou serviço Suporte',dateBasis:'Data de criação do chamado',source:'Base sincronizada do Movidesk'});
 }catch{return json(res,503,{ok:false,error:'Consulta de chamados indisponível'});}
}
