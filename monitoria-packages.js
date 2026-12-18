/* Pacotes corporativos da Mini Central — preparação local, sem qualquer envio. */
(()=>{
 const $=id=>document.getElementById(id);
 const host=location.origin;
 const fmt=d=>{const value=String(d||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):value;};
 const safe=(x)=>String(x||'').replace(/[\\/:*?"<>|]+/g,'_').slice(0,85);
 const escapeHtml=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const iso=d=>{const x=new Date(d+'T12:00:00Z');return Number.isNaN(x.getTime())?null:x};
 const dateString=d=>d.toISOString().slice(0,10);
 const addDays=(d,offset)=>{const x=new Date(d.getTime());x.setUTCDate(x.getUTCDate()+offset);return dateString(x)};
 function periods(period,anchor){
   const value=iso(anchor);if(!value)throw Error('Selecione uma data válida');
   const year=value.getUTCFullYear(),month=String(value.getUTCMonth()+1).padStart(2,'0');
   if(period==='weekly'){
     const monday=addDays(value,-((value.getUTCDay()+6)%7));
     return {from:monday,to:addDays(iso(monday),6),label:'Semanal'};
   }
   if(period==='monthly')return {from:year+'-'+month+'-01',to:dateString(new Date(Date.UTC(year,value.getUTCMonth()+1,0))),label:'Mensal'};
   if(period==='annual')return {from:year+'-01-01',to:year+'-12-31',label:'Anual'};
   throw Error('Tipo de período inválido');
 }
 async function fetchJson(path,opts={}){
   const session=await window.tmAuth?.getSession?.();
   if(!session?.access_token)throw Error('Faça login na Central de Auditoria');
   const response=await fetch(path,{...opts,headers:{
    ...(opts.headers||{}),Authorization:'Bearer '+session.access_token
   },cache:'no-store',credentials:'same-origin'});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.ok!==true)throw Error(data.error||'Consulta indisponível');
   return data;
 }
 const audioLink=r=>
   r.channel==='voice'&&['inbound','outbound'].includes(r.recording_kind)&&/^\d{1,14}$/.test(String(r.source_id))&&
   /^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(String(r.id||''))?
     host+'/?monitoria_voice='+encodeURIComponent(r.source_id)+'&kind='+r.recording_kind+'&review='+encodeURIComponent(r.id):null;
 const decisionLabel=d=>({conforme:'Conforme',parcial:'Parcial',nao_conforme:'Não conforme',nao_verificavel:'Pendente',nao_aplicavel:'Não aplicável'})[d]||'Não informado';
 const statusLabel=r=>r.review_status==='approved'?'Aprovada':'Provisória — aguarda validação';
 const criticalLabel=c=>c.suspected?'Sim':c.reviewed===true?'Não':'Pendente / não informado';
 let labels=null;
 const ruleName=c=>labels?.rules?.get(c.id)?.name||c.id;
 const criticalName=c=>labels?.critical?.get(c.code)?.name||c.code;
 const isApproved=r=>r.review_status==='approved'&&r.score_approved!=null&&Number.isFinite(Number(r.score_approved));
 const chatLink=r=>r.channel==='chat'&&/^\d{1,12}$/.test(String(r.source_id))&&/^[0-9a-f-]{36}$/i.test(String(r.id))?host+'/?monitoria_pdf='+encodeURIComponent(r.id):null;
 const stats=rows=>{const approved=rows.filter(isApproved);return {approved:approved.length,pending:rows.length-approved.length,average:approved.length?(approved.reduce((n,r)=>n+Number(r.score_approved),0)/approved.length).toFixed(2):'—',critical:approved.filter(r=>r.critical_confirmed).length};};
 // Weighted points retained on verified applicable criteria only; pending and N/A are excluded.
 const BLOCK_NAMES=['Recepção e identificação','Condução do atendimento','Finalização do atendimento','Registro e tabulação'];
 function blockStats(rows){
   const blocks=BLOCK_NAMES.map((name,i)=>({block:i+1,name,possible:0,discount:0,verified:0,pending:0,notApplicable:0}));
   for(const r of rows.filter(isApproved)){
     if(!['chat','voice'].includes(r.channel))continue;
     const decisions=new Map((r.criteria||[]).map(c=>[c.id,c]));
     for(const rule of labels?.rules.values()||[]){
       const max=rule[r.channel]?.points;if(typeof max!=='number'||max<=0)continue;
       const b=blocks[rule.block-1];if(!b)continue;
       const c=decisions.get(rule.id);
       if(c?.decision==='nao_aplicavel'){b.notApplicable++;continue;}
       if(!['conforme','parcial','nao_conforme'].includes(c?.decision)){b.pending++;continue;}
       const deduction=Number(c.deducted);
       if(!Number.isFinite(deduction)||deduction<0||deduction>max){b.pending++;continue;}
       b.possible+=max;b.discount+=deduction;b.verified++;
     }
   }
   return blocks.map(b=>({...b,percent:b.possible>0?100*(b.possible-b.discount)/b.possible:null}));
 }
 function improvementStats(rows){
   const grouped=new Map();
   for(const r of rows.filter(isApproved)){
    for(const c of r.criteria||[]){
     if(!['parcial','nao_conforme'].includes(c.decision))continue;
     const key=String(c.id||'');if(!key)continue;
     const entry=grouped.get(key)||{id:key,name:ruleName(c),partial:0,nonconforming:0,deduction:0};
     if(c.decision==='parcial')entry.partial++;else entry.nonconforming++;
     const deduction=Number(c.deducted);if(Number.isFinite(deduction)&&deduction>0)entry.deduction+=deduction;
     grouped.set(key,entry);
    }
   }
   return [...grouped.values()].sort((a,b)=>b.deduction-a.deduction||b.nonconforming-a.nonconforming||b.partial-a.partial||a.id.localeCompare(b.id));
 }
 const percentText=n=>n===null?'Sem base':n.toFixed(1).replace('.',',')+'%';
 const blockNote='Percentual de pontos mantidos nos critérios aplicáveis e verificados de avaliações aprovadas. Itens pendentes e não aplicáveis ficam fora do cálculo. Não representa a nota final quando há fator zerador.';
 function emailHtml(rows,period){
   const e=escapeHtml,k=stats(rows),collaborator=e(rows[0]?.collaborator_name||'');
   const td=x=>'<td style="padding:8px;border-bottom:1px solid #dce5f0;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere">'+e(x)+'</td>';
   const table=(headers,lines)=>'<table style="width:100%;border-collapse:collapse;font-size:12px;margin:10px 0 20px"><thead><tr style="background:#eaf0fa">'+headers.map(h=>'<th style="padding:8px;text-align:left;border-bottom:2px solid #cbd5e1">'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+lines.map(line=>'<tr>'+line.map(td).join('')+'</tr>').join('')+'</tbody></table>';
   const details=rows.map(r=>{
    const href=audioLink(r)||chatLink(r);
    const ref=href?'<a href="'+e(href)+'" style="color:#1d4ed8">'+(r.channel==='voice'?'Ouvir gravação':'Consultar PDF vinculado, se armazenado')+' (acesso autorizado)</a>':'Evidência sem link confirmado';
    const criteria=(r.criteria||[]).map(c=>[c.id,ruleName(c),decisionLabel(c.decision),c.deducted??0,c.evidence||'—',c.reason||'—']);
    const critical=(r.critical_findings||[]).map(c=>[c.code,criticalName(c),criticalLabel(c),c.evidence||'—',c.reason||'—']);
    return '<div style="border-top:3px solid #203b68;margin-top:26px;padding-top:16px"><h3 style="color:#203b68">Atendimento #'+e(r.source_id)+' · '+e(r.channel==='voice'?'Telefonia':'Chat')+'</h3><p><b>Avaliado:</b> '+e(r.collaborator_name)+' · <b>Avaliador:</b> '+e(r.reviewer_name)+' · <b>Setor:</b> '+e(r.sector)+' · <b>Data:</b> '+e(fmt(r.monitored_at))+'</p><p style="background:#f0f4fa;padding:12px"><b>Nota da avaliação:</b> '+e(r.score_suggested)+' / 100 · <b>Nota aprovada:</b> '+e(r.score_approved??'Pendente')+' · '+e(statusLabel(r))+'</p><p><b>Parecer:</b> '+e(r.reviewer_notes||'Não informado')+' · <b>Cobertura reconhecida:</b> '+(r.evidence_acknowledged?'Sim':'Não')+' · <b>Crítica confirmada:</b> '+(r.critical_confirmed===true?'Sim':r.critical_confirmed===false?'Não':'Pendente')+'</p><p>'+ref+'</p><h4>Fatores zeradores</h4>'+table(['Código','Fator','Ocorreu?','Evidência','Justificativa'],critical)+'<h4>Critérios da ficha</h4>'+table(['Código','Critério','Avaliação','Desconto','Evidência','Justificativa'],criteria)+'</div>';
   }).join('');
   const metrics=[['Monitorias',rows.length],['Aprovadas',k.approved],['Provisórias',k.pending],['Média aprovada',k.average]].map(([l,v])=>'<td style="padding:14px;background:#f1f5fa;border:4px solid white;width:25%"><div style="font-size:12px;color:#52637c">'+e(l)+'</div><strong style="font-size:23px;color:#203b68">'+e(v)+'</strong></td>').join('');
   const performance=blockStats(rows).map(b=>'<tr><td style="padding:8px 0;width:45%">'+e(b.name)+'</td><td style="padding:8px;width:40%"><table role="presentation" style="width:100%;height:9px;background:#e3e9f2;border-collapse:collapse"><tr>'+(b.percent===null?'':b.percent>0?'<td style="background:#315a95;width:'+b.percent.toFixed(2)+'%;height:9px"></td>':'')+'<td style="height:9px"></td></tr></table></td><td style="padding:8px;text-align:right;font-weight:bold">'+e(percentText(b.percent))+'</td></tr>').join('');
   const performanceHtml='<h3>Desempenho por bloco</h3><table role="presentation" style="width:100%;font-size:13px">'+performance+'</table><p style="font-size:11px;color:#586c87">'+e(blockNote)+'</p>';
   const improvements=improvementStats(rows);
   const improvementHtml='<h3>Pontos de melhoria</h3><p>Critérios parciais ou não conformes em avaliações aprovadas, ordenados pelo desconto acumulado.</p>'+(improvements.length?table(['Critério','Parciais','Não conformes','Desconto acumulado'],improvements.map(b=>[b.name,b.partial,b.nonconforming,b.deduction])):'<p>Nenhum ponto de melhoria registrado nas avaliações aprovadas.</p>');
   const summary=rows.map(r=>[fmt(r.monitored_at),r.channel==='voice'?'Telefonia':'Chat',r.source_id,r.reviewer_name,r.score_suggested,r.score_approved??'Pendente',statusLabel(r)]);
   return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font:14px Arial,sans-serif;color:#14213d;background:#f5f7fc;padding:16px"><div style="max-width:1000px;background:white;margin:auto"><div style="background:#203b68;color:white;padding:24px"><strong style="font-size:21px">ARQUEM | MONITORIA DE QUALIDADE</strong><div style="margin-top:7px">Relatório '+e(period.label)+' · '+e(period.from)+' a '+e(period.to)+'</div></div><div style="padding:20px"><h2>'+collaborator+'</h2><table style="width:100%;border-collapse:collapse"><tr>'+metrics+'</tr></table><p>Ocorrências críticas confirmadas: <b>'+k.critical+'</b></p>'+performanceHtml+improvementHtml+'<h3>Resumo dos atendimentos</h3>'+table(['Data','Canal','Ticket/ligação','Avaliador','Nota inicial','Nota aprovada','Situação'],summary)+'<h3>Detalhamento das avaliações</h3>'+details+'<p style="font-size:12px;color:#586c87">Notas provisórias não são definitivas. Evidências exigem acesso autorizado. Extratos Movidesk podem não conter a conversa integral.</p></div><div style="padding:16px;background:#edf2fa">ARQUEM · Gestão de Qualidade | Prévia sem envio automático</div></div></body></html>';
 }
 let previewRows=[],previewPeriod=null,availableRows=[],availablePeriod=null,selectedNames=new Set(),selectionVersion=0;
 const groupRows=rows=>{const groups=new Map();for(const r of rows){const name=String(r.collaborator_name||'').trim();if(!name)continue;if(!groups.has(name))groups.set(name,[]);groups.get(name).push(r);}return groups;};
 function invalidate(){selectionVersion++;previewRows=[];previewPeriod=null;$('monPackagePreviewChoice').hidden=true;$('monPackagePreview').srcdoc='';}
 const channelRows=(rows,channel)=>rows.filter(r=>channel==='all'||r.channel===channel);
 function drawPeople(){
   const names=[...groupRows(availableRows).keys()].sort((a,b)=>a.localeCompare(b,'pt-BR'));
   const root=$('monPackagePeople');root.replaceChildren();
   for(const name of names){
     const label=document.createElement('label');label.style.cssText='display:flex;gap:8px;align-items:center;padding:5px 2px';
     const box=document.createElement('input');box.type='checkbox';box.checked=selectedNames.has(name);
     box.onchange=()=>{if(box.checked)selectedNames.add(name);else selectedNames.delete(name);invalidate();$('monPackageSelectedCount').textContent=selectedNames.size+' selecionados';};
     label.append(box,document.createTextNode(name));root.append(label);
   }
   if(!names.length)root.textContent='Nenhuma monitoria registrada no período.';
   $('monPackageSelectAll').disabled=!names.length;$('monPackageClearPeople').disabled=!names.length;
   $('monPackageSelectedCount').textContent=selectedNames.size+' selecionados de '+names.length;
 }
 function resetPeriod(){availableRows=[];availablePeriod=null;selectedNames.clear();invalidate();drawPeople();$('monPackagePeople').textContent='Carregue os colaboradores do novo período.';}
 async function fetchPeriodRows(range){
   const data=await fetchJson('/api/ticket-manager?monitoria=reviews&'+new URLSearchParams({kind:'reviews',from:range.from,to:range.to}));
   if(data.partial||!Array.isArray(data.reviews))throw Error('Consulta incompleta. Reduza o período ou tente novamente.');
   return channelRows(data.reviews,range.channel).filter(r=>r.monitored_at>=range.from&&r.monitored_at<=range.to);
 }
 const selectedRows=(rows,names)=>rows.filter(r=>names.has(String(r.collaborator_name||'').trim()));
 const reviewFingerprint=rows=>JSON.stringify(rows.slice().sort((a,b)=>String(a.id).localeCompare(String(b.id))).map(r=>[r.id,r.collaborator_name,r.channel,r.source_id,r.monitored_at,r.reviewer_name,r.sector,r.recording_kind,r.review_status,r.score_suggested,r.score_approved,r.critical_confirmed,r.critical_findings,r.criteria,r.reviewer_notes,r.evidence_scope,r.evidence_acknowledged,r.ruleset_version]));
 async function loadPeople(){
   const range={...periods($('monPackagePeriod').value,$('monPackageAnchor').value),channel:$('monPackageChannel').value};
   availableRows=[];availablePeriod=null;selectedNames.clear();invalidate();const version=selectionVersion;drawPeople();$('monPackagePeople').textContent='Consultando colaboradores…';
   try{
    const rows=await fetchPeriodRows(range);
    if(version!==selectionVersion)return;
    availableRows=rows;availablePeriod=range;
    drawPeople();$('monPackageSummary').textContent='Selecione um ou vários colaboradores com monitorias registradas no período.';
   }catch(e){if(version===selectionVersion){$('monPackagePeople').textContent='Falha na consulta. Tente novamente.';$('monPackageSummary').textContent=e.message;}}
 }
 function showPreview(){
   const rows=groupRows(previewRows).get($('monPackagePreviewPerson').value);
   if(rows&&previewPeriod)$('monPackagePreview').srcdoc=emailHtml(rows,previewPeriod);
 }
 async function load(){
   if(!availablePeriod||!selectedNames.size)throw Error('Carregue e selecione pelo menos um colaborador.');
   const chosen=new Set(selectedNames),range={...availablePeriod};invalidate();const version=selectionVersion;
   const fresh=await fetchPeriodRows(range);
   const m=await import('./monitoria-manual.js?v=20261203-split-monitoria-r2');
   if(version!==selectionVersion||chosen.size!==selectedNames.size||[...chosen].some(n=>!selectedNames.has(n)))return;
   labels={rules:new Map(m.RULES.map(x=>[x.id,x])),critical:new Map(m.CRITICAL.map(x=>[x.code,x]))};
   availableRows=fresh;const groups=groupRows(fresh);selectedNames=new Set([...chosen].filter(name=>groups.has(name)));drawPeople();
   const rows=selectedRows(fresh,selectedNames);
   if(!rows.length)throw Error('Nenhuma monitoria registrada para a seleção atual.');
   previewRows=rows;previewPeriod=range;
   const picker=$('monPackagePreviewPerson');picker.replaceChildren();
   for(const name of groupRows(rows).keys()){const option=document.createElement('option');option.value=name;option.textContent=name;picker.append(option);}
   $('monPackagePreviewChoice').hidden=false;showPreview();
   
   $('monPackageSummary').textContent=rows.length+' avaliações · '+selectedNames.size+' colaboradores · '+range.label+' · '+range.from+' a '+range.to+'. Relatórios individuais, sem envio.';
 }
 function bind(){
  if(!$('monPackagePeriod'))return;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());$('monPackageAnchor').value=today;
  $('monPackagePreviewButton').onclick=async()=>{try{await load()}catch(e){$('monPackageSummary').textContent=e.message}};
  
  $('monPackagePeriod').onchange=resetPeriod;
  $('monPackageChannel').onchange=resetPeriod;
  $('monPackageAnchor').onchange=resetPeriod;
  $('monPackageLoadPeople').onclick=loadPeople;
  $('monPackageSelectAll').onclick=()=>{selectedNames=new Set(groupRows(availableRows).keys());invalidate();drawPeople();};
  $('monPackageClearPeople').onclick=()=>{selectedNames.clear();invalidate();drawPeople();};
  $('monPackagePreviewPerson').onchange=showPreview;
  document.addEventListener('monitoria-reviews-changed',()=>{invalidate();$('monPackageSummary').textContent='Monitorias atualizadas. Gere uma nova prévia para visualizar os dados atuais.';});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
})();

