/**
 * Relatório exclusivo de entradas e saídas da Produção para Keila.
 * Não confundir encerramento com transferência; cada chamado é contado uma vez por tipo.
 * As datas dos históricos Movidesk são UTC mesmo quando vêm sem "Z".
 */
type Row = Record<string,unknown>;
export const KEILA_PRODUCTION_FLOW_RECIPIENT_ID='a5329710-dd63-4bfd-bbd3-dc23e0efc8f0';
const TZ='America/Sao_Paulo';
const norm=(v:unknown)=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const production=(v:unknown)=>/\bproducao\b|\bcpo\b/.test(norm(v));
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
const iso=(value:unknown)=>{
  let s=String(value||'');
  if(!/^\d{4}-\d\d-\d\dT/.test(s))return null;
  s=s.replace(/(\.\d{3})\d+/, '$1');
  if(!/(Z|[+-]\d\d:\d\d)$/i.test(s))s+='Z';
  const ms=Date.parse(s);return Number.isFinite(ms)?new Date(ms).toISOString():null;
};
const day=(v:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
const fmt=(v:string)=>new Date(v).toLocaleString('pt-BR',{timeZone:TZ});
const name=(v:unknown)=>String((v as Row)?.businessName||(v as Row)?.name||'Não identificado').slice(0,150);
export type FlowMovement={id:string;subject:string;client:string;direction:'entry'|'exit';at:string;fromTeam:string;toTeam:string;responsible:string;actor:string;url:string};
export function buildKeilaProductionFlow(rows:Row[],from:string,to:string){
 const movements:FlowMovement[]=[];
 for(const r of rows){
  const id=String(r.ticket_id||'');
  if(!/^\d{1,12}$/.test(id))continue;
  const raw=(Array.isArray(r.ownerHistories)?r.ownerHistories:[]) as Row[];
  const ordered=raw.map((h,i)=>({...h,ownerTeam:h.ownerTeam,owner:h.owner,changedBy:h.changedBy,at:iso(h.changedDate),order:i}))
   .filter(h=>h.at).sort((a,b)=>String(a.at).localeCompare(String(b.at))||a.order-b.order);
  let previous:Row|null=null;
  for(const h of ordered){
   const currentProduction=production(h.ownerTeam),previousProduction=production(previous?.ownerTeam);
   let direction:'entry'|'exit'|null=null;
   if(currentProduction&&!previousProduction)direction='entry';
   else if(previous&&previousProduction&&!currentProduction)direction='exit';
   if(direction&&day(String(h.at))>=from&&day(String(h.at))<=to){
    const client=(Array.isArray(r.clients)?r.clients[0]:null) as Row|null;
    const org=client?.organization as Row|null;
    movements.push({
     id,subject:String(r.subject||'Sem assunto').slice(0,240),
     client:String(org?.businessName||client?.businessName||'Não informado').slice(0,120),
     direction,at:String(h.at),
     fromTeam:String(previous?.ownerTeam||'Abertura / origem não registrada').slice(0,100),
     toTeam:String(h.ownerTeam||'Sem equipe').slice(0,100),
     responsible:name(h.owner),actor:name(h.changedBy),
     url:'https://arquem.movidesk.com/Ticket/Edit/'+id
    });
   }
   previous=h;
  }
 }
 movements.sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
 const entries=movements.filter(m=>m.direction==='entry');
 const exits=movements.filter(m=>m.direction==='exit');
 const unique=(items:FlowMovement[])=>new Set(items.map(m=>m.id)).size;
 return {from,to,entered:unique(entries),exited:unique(exits),
  entryMovements:entries.length,exitMovements:exits.length,movements};
}
/**
 * Email da Keila: somente duas métricas de fluxo.
 * A rastreabilidade completa permanece na fonte de dados do sistema,
 * nunca no e-mail ou nos anexos deste relatório.
 */
export function keilaProductionReport(
  data:ReturnType<typeof buildKeilaProductionFlow>,
  kind:'daily'|'weekly'|'monthly'
) {
  const labels={daily:'Diário',weekly:'Semanal',monthly:'Mensal'};
  const title='Rastreabilidade dos chamados da Produção';
  const period=data.from.split('-').reverse().join('/')+' a '+data.to.split('-').reverse().join('/');
  const entered=data.entered,exited=data.exited;
  const scale=Math.max(entered,exited,1);
  const width=(n:number)=>Math.round(n/scale*100);
  const tile=(label:string,value:number,bg:string)=>'<td width="50%" valign="top" style="padding:8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:'+bg+';border:1px solid #e0e7f2;border-radius:10px"><tr><td style="padding:17px 16px"><div style="font-size:11px;font-weight:700;letter-spacing:.7px;color:#65748b">'+label+'</div><div style="font-size:30px;font-weight:750;color:#102b51;margin-top:7px">'+value+'</div></td></tr></table></td>';
  const bar=(label:string,value:number,color:string)=>'<tr><td style="padding:11px 10px 5px 0;font-size:12px;color:#344d67">'+label+'</td><td width="65%" style="padding:11px 0 5px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eaf0f6;border-collapse:collapse"><tr><td width="'+width(value)+'%" height="12" bgcolor="'+color+'" style="height:12px;background:'+color+';font-size:1px;line-height:12px">&nbsp;</td><td height="12" style="height:12px;font-size:1px;line-height:12px">&nbsp;</td></tr></table></td><td width="42" align="right" style="padding:11px 0 5px 8px;font-size:13px;font-weight:700;color:#173b65">'+value+'</td></tr>';
  const text=[
    'ARQUEM SISTEMAS · CENTRAL DE AUDITORIA',
    title+' — '+labels[kind],
    'Período: '+period,
    'ENTRADAS: '+entered,
    'SAÍDAS: '+exited
  ].join('\\n');
  const html='<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'+
    '<body style="margin:0;padding:0;background:#edf2f9;font-family:Arial,Helvetica,sans-serif;color:#1e304a">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#edf2f9"><tr><td align="center" style="padding:32px 12px">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:650px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dbe5f2">'+
    '<tr><td align="center" style="background:#102c4f;padding:28px 30px;color:#fff;text-align:center">'+
    '<div style="font-size:13px;letter-spacing:2px;font-weight:750;color:#8fd5e7">ARQUEM SISTEMAS</div>'+
    '<div style="font-size:26px;font-weight:750;margin-top:12px">Central de Auditoria</div>'+
    '<div style="font-size:13px;color:#bed1e8;margin-top:8px">Relatório '+labels[kind].toLowerCase()+' · Rastreabilidade da Produção</div>'+
    '</td></tr><tr><td style="padding:26px 26px 12px">'+
    '<div style="font-size:11px;color:#3873ae;letter-spacing:1px;font-weight:700;text-align:center">RELATÓRIO EXECUTIVO · PRODUÇÃO</div>'+
    '<h1 style="font-size:23px;line-height:1.3;margin:10px 0 8px;color:#102b51;text-align:center">'+title+'</h1>'+
    '<div style="color:#5e718b;font-size:13px;text-align:center;line-height:1.6">Período: '+esc(period)+'</div>'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:23px -8px 5px"><tr>'+
    tile('ENTRADAS',entered,'#f2f6fc')+tile('SAÍDAS',exited,'#f2f6fc')+'</tr></table>'+
    '<div style="margin:24px 0;padding:20px;border:1px solid #dce7f2;border-radius:12px;background:#ffffff">'+
    '<div style="font-size:10px;letter-spacing:1.5px;font-weight:700;color:#218c89">VISÃO DO PERÍODO</div>'+
    '<h2 style="font-size:17px;line-height:1.4;color:#173b65;margin:7px 0">Comparativo de movimentações</h2>'+
    '<p style="margin:0 0 12px;color:#65758a;font-size:12px;line-height:1.6">Quantidade de chamados que entraram e saíram da fila da Produção no período.</p>'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">'+bar('Entradas',entered,'#315f95')+bar('Saídas',exited,'#218c89')+'</table></div>'+
    '<p style="font-size:11px;line-height:1.6;color:#64748b;margin:22px 0">Indicadores agregados de fluxo. Este relatório não apresenta chamados, clientes, responsáveis ou movimentações individualizadas.</p>'+
    '</td></tr><tr><td style="background:#f4f7fb;border-top:1px solid #dce5f0;padding:20px 26px;color:#718096;font-size:11px">ARQUEM SISTEMAS &nbsp;|&nbsp; Central de Auditoria &nbsp;|&nbsp; Mensagem automática, não responda</td></tr>'+
    '</table></td></tr></table></body></html>';
  const packet={
    schema:'arquem-mail-v1',
    title:title+' — '+labels[kind],
    from:data.from,to:data.to,partial:false,historicalIncomplete:false,
    metrics:{entered,exited},
    productionFlow:{entered,exited},
    collaborators:[],customers:[],activities:[],daily:[],tickets:[],forecastVariances:[]
  };
  return {title:text, text, html, packet, limited:false};
}
