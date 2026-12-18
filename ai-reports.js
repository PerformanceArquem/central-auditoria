(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const fmt=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
 let last=null,lastNarrative='',processing=false;
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const addDays=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 function post(role,message){
  const el=document.createElement('div');el.className='ai-report-message '+(role==='user'?'ai-report-user':'ai-report-assistant');
  const label=document.createElement('strong');label.textContent=role==='user'?'Você':'Ticket Manager · Relatórios';
  const content=document.createElement('div');content.style.whiteSpace='pre-wrap';content.textContent=message;
  el.append(label,content);$('aiReportConversation').append(el);el.scrollIntoView({block:'nearest',behavior:'smooth'});return el;
 }
 const normalized=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const sectorMatchers=[
  ['Treinamento',/\btreinamento\b/],['Qualidade',/\bqualidade\b/],
  ['Implantação',/\bimplantacao\b/],['Sucesso do Cliente',/\bsucesso(?: do cliente)?\b/],
  ['Testes (QA)',/\b(?:qa|testes)\b/]
 ];
 const namedSectors=value=>sectorMatchers.filter(([,pattern])=>pattern.test(normalized(value))).map(([name])=>name);
 const sectorRequest=prompt=>{
  const text=normalized(prompt);
  return /\bchamados?\b/.test(text)&&/\b(?:entrad[ao]s?|entra(?:ram|m|r)|recebid[oa]s?)\b/.test(text)&&
   (/\bsetor(?:es)?\b/.test(text)||namedSectors(prompt).length>0);
 };
 function renderSectorStats(rows){
  $('aiReportStats').replaceChildren();
  const ranking=$('aiReportRanking');ranking.replaceChildren();
  const heading=document.createElement('h4');heading.textContent='Chamados por setor';ranking.append(heading);
  const cap=Math.max(1,...rows.map(row=>row.entries));
  for(const {sector,entries,basis} of rows){
   const line=document.createElement('div'),label=document.createElement('strong'),bar=document.createElement('progress'),criterion=document.createElement('small');
   label.textContent=sector+' · '+fmt(entries);bar.max=cap;bar.value=entries;
   bar.setAttribute('aria-label',sector);bar.style.cssText='display:block;width:100%;margin:3px 0';
   criterion.textContent=basis;line.style.marginBottom='10px';line.append(label,bar,criterion);ranking.append(line);
  }
  $('aiReportExport').disabled=false;$('aiReportPrint').disabled=false;
 }
 const cols=[['Setores','bySector'],['Colaboradores','byCollaborator'],['Clientes','byClient'],['Atividades','byActivity']];
 function renderStats(data){
  const stats=$('aiReportStats');stats.replaceChildren();
  const {summary}=data;
  for(const [label,value] of [['Horas apontadas',fmt(summary.totalHours)+' h'],['Chamados',String(summary.tickets)],['Apontamentos',String(summary.records)],['Fora de dias úteis',fmt(summary.hoursOutsideBusinessDays)+' h']]){
   const box=document.createElement('div');box.className='card';box.style.padding='10px 14px';
   const caption=document.createElement('small');caption.textContent=label;const number=document.createElement('h3');number.style.margin='4px 0';number.textContent=value;box.append(caption,number);stats.append(box);
  }
  const table=$('aiReportRanking');table.replaceChildren();
  for(const [title,key] of cols){
   const rows=data[key]||[];if(!rows.length)continue;
   const section=document.createElement('section');section.style.marginTop='12px';
   const heading=document.createElement('h4');heading.textContent=title;section.append(heading);
   const list=document.createElement('ol');
   for(const r of rows.slice(0,6)){const li=document.createElement('li');li.textContent=r.name+' — '+fmt(r.hours)+' h / '+r.entries+' apontamentos';list.append(li)}
   section.append(list);table.append(section);
  }
  $('aiReportExport').disabled=false;$('aiReportPrint').disabled=false;
 }
 async function submit(e){
  e?.preventDefault();if(processing)return;
  const input=$('aiReportPrompt'),prompt=input.value.trim();
  if(!prompt){$('aiReportStatus').textContent='Descreva o relatório que deseja gerar.';input.focus();return}
  const from=$('aiReportFrom').value,to=$('aiReportTo').value;
  if(!from||!to||from>to){$('aiReportStatus').textContent='Confira as datas inicial e final.';return}
  const client=window.tmEmailAdminClient;
  if(!client){$('aiReportStatus').textContent='Faça login na Central para consultar os relatórios.';return}
  processing=true;$('aiReportSend').disabled=true;
  $('aiReportStatus').textContent='Calculando indicadores e preparando a resposta...';
  post('user',prompt);input.value='';
  try{
   const sectorMode=sectorRequest(prompt);
   const sector=$('aiReportSector').value.trim(),collaborator=$('aiReportCollaborator').value.trim(),customer=$('aiReportClient').value.trim();
   const requested=namedSectors(prompt),selected=sector?namedSectors(sector):requested;
   if(sectorMode&&(collaborator||customer))throw Error('Limpe os filtros de colaborador e cliente para consultar os totais por setor.');
   if(sectorMode&&sector&&!selected.length)throw Error('Setor indisponível neste relatório. Escolha Treinamento, Qualidade, Implantação, Sucesso do Cliente ou QA.');
   const {data,error}=sectorMode
    ? await client.functions.invoke('audit-email-dispatch',{body:{action:'sector_entries_report',from,to}})
    : await client.functions.invoke('audit-ai-reports',{body:{prompt,from,to,sector,collaborator,client:customer,externalAiConsent:$('aiReportConsent').checked}});
   if(error){let detail=error.message||'Falha na consulta';try{const body=await error.context?.json();if(body?.error)detail=body.error}catch{}throw Error(detail)}
   if(!data?.ok)throw Error(data?.error||'Não foi possível gerar o relatório');
   if(sectorMode){
    if(!Array.isArray(data.rows))throw Error('O serviço retornou um relatório inválido.');
    const rows=data.rows.filter(row=>!selected.length||selected.includes(row.sector));
    const total=rows.reduce((sum,row)=>sum+row.entries,0);
    const br=value=>value.split('-').reverse().join('/');
    lastNarrative=['Período de '+br(data.from)+' a '+br(data.to),
     ...rows.map(row=>row.sector+' · '+fmt(row.entries)+' · '+row.basis),
     'Soma por setor · '+fmt(total),'Cada chamado conta uma vez por setor.',
     ...(!data.historyComplete?['Histórico de entradas incompleto. Os números podem estar parciais.']:[])].join('\n');
    last={sectorRows:rows,summary:{periodFrom:data.from,periodTo:data.to}};
    renderSectorStats(rows);post('assistant',lastNarrative);
    $('aiReportStatus').textContent='Relatório por setor atualizado com os dados sincronizados.';
    return;
   }
   last=data;lastNarrative=data.answer;renderStats(data);post('assistant',data.answer);
   $('aiReportStatus').textContent='Relatório atualizado a partir dos dados sincronizados. '+(data.aiUsed?'Interpretação feita pelo Gemini.':'Interpretação automática externa não utilizada.');
  }catch(err){post('assistant','Não foi possível gerar este relatório: '+String(err?.message||err));$('aiReportStatus').textContent='Falha na consulta. Os relatórios anteriores foram preservados.'}
  finally{processing=false;$('aiReportSend').disabled=false}
 }
 async function runLocalInsight(intent,label){
  if(processing)return;
  processing=true;$('aiReportSend').disabled=true;
  $('aiReportStatus').textContent='Consultando indicadores locais...';
  post('user',label);
  try{
   const {localInsight}=await import('/lib/ticket-manager-insights.mjs');
   const source=window.managementDashboardSource?.();
   if(!source)throw Error('Base sincronizada indisponível.');
   let clientCriticality={},vipKnown=false;
   if(intent==='vip'){
    const client=window.tmEmailAdminClient;
    if(client){const {data,error}=await client.functions.invoke('audit-email-dispatch',{body:{action:'vip_config',mode:'list'}});
     if(!error&&data?.ok&&Array.isArray(data.names)){clientCriticality=Object.fromEntries(data.names.filter(n=>typeof n==='string'&&n.trim()).map(n=>[n.trim(),'Alta']));vipKnown=true;}}
   }
   const result=localInsight(intent,{...source,sector:$('aiReportSector').value.trim(),client:$('aiReportClient').value.trim(),collaborator:$('aiReportCollaborator').value.trim(),day:$('aiReportTo').value,clientCriticality,vipKnown});
   post('assistant',result.answer);
   last=null;lastNarrative='';$('aiReportStats').replaceChildren();$('aiReportRanking').replaceChildren();$('aiReportExport').disabled=true;$('aiReportPrint').disabled=true;
   $('aiReportStatus').textContent='Consulta local concluída. Nenhum dado enviado ao Gemini; resultados exibidos somente na Central.';
  }catch(err){post('assistant','Consulta indisponível: '+String(err?.message||err));$('aiReportStatus').textContent='Não foi possível concluir a consulta local.';}
  finally{processing=false;$('aiReportSend').disabled=false;}
 }
 async function addLocalInsights(){
  try{
   const {INSIGHT_OPTIONS}=await import('/lib/ticket-manager-insights.mjs');
   const group=document.createElement('div');group.className='row';
   const heading=document.createElement('p');heading.textContent='Consultas rápidas — situação atual da base (resumo diário usa a data final).';
   group.append(heading);
   for(const [intent,label] of INSIGHT_OPTIONS){const button=document.createElement('button');button.type='button';button.className='s';button.textContent=label;button.addEventListener('click',()=>runLocalInsight(intent,label));group.append(button);}
   const followUp=document.createElement('div');followUp.className='row';
   const ticket=document.createElement('input');ticket.type='text';ticket.inputMode='numeric';ticket.placeholder='Número do chamado';ticket.setAttribute('aria-label','Número do chamado para acompanhamento');
   const draftButton=document.createElement('button');draftButton.type='button';draftButton.className='s';draftButton.textContent='Gerar cobrança humanizada';
   const copyButton=document.createElement('button');copyButton.type='button';copyButton.className='s';copyButton.textContent='Copiar último rascunho';copyButton.disabled=true;
   let draftText='';
   draftButton.addEventListener('click',async()=>{
    if(processing)return;
    processing=true;draftButton.disabled=true;$('aiReportSend').disabled=true;copyButton.disabled=true;draftText='';
    try{
     const {draftTicketFollowUp}=await import('/lib/ticket-manager-insights.mjs');
     const source=window.managementDashboardSource?.();
     if(!source)throw Error('Base sincronizada indisponível.');
     const result=draftTicketFollowUp(ticket.value,{...source,sector:$('aiReportSector').value.trim(),client:$('aiReportClient').value.trim(),collaborator:$('aiReportCollaborator').value.trim()});
     post('user','Gerar rascunho de acompanhamento');
     post('assistant',result.answer+'\n\n'+result.notice);
     draftText=result.answer;copyButton.disabled=false;
     $('aiReportStatus').textContent=result.notice;
    }catch(err){$('aiReportStatus').textContent=String(err?.message||err);}
    finally{processing=false;draftButton.disabled=false;$('aiReportSend').disabled=false;}
   });
   copyButton.addEventListener('click',async()=>{
    if(!draftText)return;
    try{await navigator.clipboard.writeText(draftText);$('aiReportStatus').textContent='Rascunho copiado. Confira eventuais bloqueios antes de utilizar. Nenhum envio realizado.';}
    catch{$('aiReportStatus').textContent='Não foi possível copiar automaticamente. Selecione o texto no chat.';}
   });
   ticket.addEventListener('input',()=>{draftText='';copyButton.disabled=true;});
   followUp.append(ticket,draftButton,copyButton);group.append(followUp);
   $('aiReportForm').before(group);
  }catch{$('aiReportStatus').textContent='Consultas rápidas indisponíveis; relatórios existentes preservados.';}
 }
 function init(){
  if(!$('aiReportPanel'))return;
  const end=today();$('aiReportTo').value=end;$('aiReportFrom').value=addDays(end,-6);
  $('aiReportForm').addEventListener('submit',submit);
  addLocalInsights();
  $('aiReportExport').addEventListener('click',exportCsv);
  $('aiReportPrint').addEventListener('click',printReport);
  $('aiReportOpen').addEventListener('click',()=>{$('aiReportPanel').scrollIntoView({block:'start',behavior:'smooth'});$('aiReportPrompt').focus()});
  document.querySelectorAll('[data-ai-report-example]').forEach(b=>b.addEventListener('click',()=>{$('aiReportPrompt').value=b.dataset.aiReportExample||'';$('aiReportPrompt').focus()}));
  post('assistant','Olá! Peça um relatório, por exemplo: “Quais colaboradores apontaram mais horas no período?” ou “Compare horas por setor e destaque os apontamentos em feriados.” Escolha as datas e os filtros antes de enviar.');
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();