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
 function workbook(rows){
   const XLSX=window.XLSX;if(!XLSX)throw Error('Biblioteca Excel indisponível');
   const book=XLSX.utils.book_new();
   const add=(name,data)=>{const ws=XLSX.utils.aoa_to_sheet(data);ws['!cols']=data[0].map((h,i)=>({wch:Math.min(65,Math.max(18,String(h).length+4,i>4?25:18))}));XLSX.utils.book_append_sheet(book,ws,name);};
   add('Desempenho por bloco',[['Bloco','Pontos possíveis verificados','Descontos','Pontos mantidos (%)','Critérios verificados','Pendentes','Não aplicáveis'],...blockStats(rows).map(b=>[b.name,b.possible,b.discount,b.percent===null?'':Number(b.percent.toFixed(2)),b.verified,b.pending,b.notApplicable]),[],[blockNote]]);
   add('Pontos de melhoria',[['Critério','Parciais','Não conformes','Desconto acumulado'],...improvementStats(rows).map(b=>[b.name,b.partial,b.nonconforming,b.deduction]),[],['Somente avaliações aprovadas; critérios pendentes e não aplicáveis não são incluídos.']]);
   add('Notas',[['Data','Avaliado','Setor','Canal','Ticket ou ligação','Avaliador','Nota da avaliação','Nota aprovada','Situação','Crítica confirmada','Parecer','Fonte','Cobertura reconhecida'],...rows.map(r=>[r.monitored_at,r.collaborator_name,r.sector,r.channel,r.source_id,r.reviewer_name,r.score_suggested,r.score_approved??'',statusLabel(r),r.critical_confirmed===true?'Sim':r.critical_confirmed===false?'Não':'Pendente',r.reviewer_notes||'',r.evidence_scope||'',r.evidence_acknowledged?'Sim':'Não'])]);
   add('Critérios',[['Data','Atendimento','Avaliado','Avaliador','Código','Critério','Avaliação','Desconto','Evidência','Justificativa'],...rows.flatMap(r=>(r.criteria||[]).map(c=>[r.monitored_at,r.source_id,r.collaborator_name,r.reviewer_name,c.id,ruleName(c),decisionLabel(c.decision),c.deducted,c.evidence||'',c.reason||'']))]);
   add('Fatores zeradores',[['Data','Avaliado','Atendimento','Avaliador','Código','Fator','Ocorreu?','Evidência','Justificativa','Crítica confirmada'],...rows.flatMap(r=>(r.critical_findings||[]).map(c=>[r.monitored_at,r.collaborator_name,r.source_id,r.reviewer_name,c.code,criticalName(c),criticalLabel(c),c.evidence||'',c.reason||'',r.critical_confirmed===true?'Sim':r.critical_confirmed===false?'Não':'Pendente']))]);
   const evidence=rows.map(r=>[r.source_id,r.channel,r.collaborator_name,audioLink(r)||chatLink(r)||'']);
   add('Evidências',[['Atendimento','Canal','Avaliado','Link autorizado (se disponível)'],...evidence]);
   const sheet=book.Sheets['Evidências'];evidence.forEach((r,i)=>{if(r[3]&&sheet['D'+(i+2)])sheet['D'+(i+2)].l={Target:r[3]};});
   return XLSX.write(book,{type:'array',bookType:'xlsx',compression:true});
 }
 function finalReportPDF(rows,period){
   const ctor=window.jspdf?.jsPDF;if(!ctor)throw Error('Biblioteca de PDF indisponível');
   const approved=rows.filter(isApproved);
   if(!rows.length)throw Error('Relatório sem monitorias');
   const pdf=new ctor({unit:'mm',format:'a4'});const width=210;
   let y=39,page=1;
   const baseHeader=()=>{
    pdf.setFillColor(20,33,61);pdf.rect(0,0,width,30,'F');
    pdf.setTextColor(255,255,255);pdf.setFontSize(15);pdf.setFont('helvetica','bold');
    pdf.text('ARQUEM | RELATORIO DE MONITORIA',12,14);
    pdf.setFontSize(9);pdf.setFont('helvetica','normal');
    pdf.text(period.label.toUpperCase()+' | '+fmt(period.from)+' a '+fmt(period.to),12,23);
    pdf.setTextColor(22,40,68);
   };
   const newPage=()=>{pdf.addPage();page++;baseHeader();y=39};
   const clean=v=>String(v??'').replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[–—]/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/…/g,'...').replace(/[\uFE0E\uFE0F]/g,'').replace(/[^\x00-\xFF\n\t]/gu,c=>'[U+'+c.codePointAt(0).toString(16).toUpperCase()+']');
   const linesFor=(str,weight='normal')=>{pdf.setFont('helvetica',weight);pdf.setFontSize(9);return pdf.splitTextToSize(clean(str),184);};
   const keep=(items)=>{const height=items.reduce((n,[text,weight])=>n+linesFor(text,weight).length*5,0);if(height<=235&&y+height>279)newPage();};
   const block=(str,weight='normal')=>{
    const lines=linesFor(str,weight);
    for(const line of lines){
      if(y>274){newPage();pdf.setFont('helvetica',weight);pdf.setFontSize(9);}
      pdf.text(line,13,y);y+=5;
    }
   };
   baseHeader();
   const sum=approved.reduce((n,r)=>n+Number(r.score_approved),0);
   block('Colaborador: '+rows[0].collaborator_name,'bold');
   block('Monitorias: '+rows.length+' | Aprovadas: '+approved.length+' | Provisorias: '+(rows.length-approved.length)+' | Media aprovada: '+(approved.length?(sum/approved.length).toFixed(2):'Pendente'));
   block('Ocorrencias criticas confirmadas: '+approved.filter(r=>r.critical_confirmed).length);
   block('Relatorio de evidencias e notas. Os extratos de chat acompanham o pacote quando disponiveis.');
   y+=4;block('Desempenho por bloco','bold');
   for(const b of blockStats(rows)){
     if(y>250)newPage();
     block(b.name+' | '+percentText(b.percent),'bold');
     pdf.setFillColor(227,233,242);pdf.rect(13,y,160,4,'F');
     if(b.percent!==null&&b.percent>0){pdf.setFillColor(49,90,149);pdf.rect(13,y,160*b.percent/100,4,'F');}
     y+=8;block('Verificados: '+b.verified+' | Pendentes: '+b.pending+' | Nao aplicaveis: '+b.notApplicable);
   }
   block(blockNote);y+=5;
   block('Pontos de melhoria — avaliações aprovadas','bold');
   const improvements=improvementStats(rows);
   if(!improvements.length)block('Nenhum ponto de melhoria registrado nas avaliações aprovadas.');
   for(const b of improvements)block(b.name+' | Parciais: '+b.partial+' | Não conformes: '+b.nonconforming+' | Desconto acumulado: '+b.deduction);
   y+=5;
   for(const r of rows){
     // Keep each evaluation on a fresh page; keep criteria with their evidence.
     if(y>39)newPage();
     pdf.setDrawColor(190,202,222);pdf.line(12,y,198,y);y+=7;
     block('Data: '+fmt(r.monitored_at)+' | Canal: '+(r.channel==='voice'?'Ligacao':'Chat')+' | Atendimento: '+r.source_id,'bold');
     block('Monitor responsavel: '+r.reviewer_name+' | Setor: '+r.sector);
     block('Evidencia: '+(r.evidence_scope||'nao informada')+' | Ciencia da cobertura: '+(r.evidence_acknowledged?'sim':'nao'));
     block('Nota da avaliacao: '+r.score_suggested+' / 100 | Nota aprovada: '+(r.score_approved??'Pendente')+' | '+statusLabel(r)+(r.critical_confirmed?' | CRITICO CONFIRMADO':''));
     if(r.reviewer_notes)block('Parecer da Qualidade: '+r.reviewer_notes);
     if(r.channel==='voice'){
       const link=audioLink(r);
       if(link){
         block('Gravacao: link privado exige login na Central de Auditoria');
         if(y>272)newPage();
         pdf.setTextColor(30,70,165);pdf.textWithLink('Abrir gravacao autorizada',13,y,{url:link});
         pdf.setTextColor(22,40,68);y+=7;
       }else block('Gravacao: origem/numero nao confirmados');
     }
     const critical=r.critical_findings||[];
     for(const c of critical){const items=[[c.code+' - '+criticalName(c)+': '+criticalLabel(c),'bold']];if(c.evidence)items.push(['Evidencia: '+c.evidence]);if(c.reason)items.push(['Justificativa: '+c.reason]);keep(items);for(const [text,weight] of items)block(text,weight);}
     for(const c of r.criteria||[]){const items=[[c.id+' - '+ruleName(c)+' | '+decisionLabel(c.decision)+' | Desconto: '+c.deducted,'bold']];if(c.evidence)items.push(['Evidencia: '+c.evidence]);if(c.reason)items.push(['Justificativa: '+c.reason]);keep(items);for(const [text,weight] of items)block(text,weight);}
     y+=6;
   }
   pdf.setProperties({title:'Relatorio de Monitoria Arquem '+period.label,subject:'Monitoria manual e evidencias'});
   return pdf.output('arraybuffer');
 }
 async function chatPDF(review,messages,subject=''){
   const {makeChatPdf}=await import('./monitoria-chat-pdf.js?v=20261203-split-monitoria-r2');
   return makeChatPdf({ticket:review.source_id,subject,collaborator:review.collaborator_name,reviewer:review.reviewer_name,date:review.monitored_at,reviewId:review.id,score:review.score_approved??null,messages}).output('arraybuffer');
 }
 let previewRows=[],previewPeriod=null,availableRows=[],availablePeriod=null,selectedNames=new Set(),selectionVersion=0;
 const groupRows=rows=>{const groups=new Map();for(const r of rows){const name=String(r.collaborator_name||'').trim();if(!name)continue;if(!groups.has(name))groups.set(name,[]);groups.get(name).push(r);}return groups;};
 function invalidate(){selectionVersion++;previewRows=[];previewPeriod=null;$('monPackageDownload').disabled=true;$('monPackagePreviewChoice').hidden=true;$('monPackagePreview').srcdoc='';}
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
   $('monPackageDownload').disabled=false;
   $('monPackageSummary').textContent=rows.length+' avaliações · '+selectedNames.size+' colaboradores · '+range.label+' · '+range.from+' a '+range.to+'. Relatórios individuais, sem envio.';
 }
 function consolidatedWorkbook(groups,range){
   const XLSX=window.XLSX;if(!XLSX)throw Error('Biblioteca Excel indisponível');
   const rows=[['Colaborador','Período de','Período até','Canal','Monitorias','Chats','Ligações','Aprovadas','Provisórias','Média aprovada','Críticas confirmadas']];
   for(const [name,reviews] of groups){const k=stats(reviews);rows.push([name,range.from,range.to,range.channel,reviews.length,reviews.filter(r=>r.channel==='chat').length,reviews.filter(r=>r.channel==='voice').length,k.approved,k.pending,k.approved?Number(k.average):'',k.critical]);}
   const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=rows[0].map((h,i)=>({wch:i===0?32:Math.max(15,h.length+3)}));
   const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,ws,'Resumo por colaborador');
   return XLSX.write(book,{type:'array',bookType:'xlsx',compression:true});
 }
 async function downloadPackage(){
   if(!previewRows.length||!previewPeriod)throw Error('Gere uma prévia antes de preparar o pacote');
   const version=selectionVersion,rangeSnapshot={...previewPeriod},chosen=new Set(selectedNames),fingerprint=reviewFingerprint(previewRows);
   const rowsSnapshot=selectedRows(await fetchPeriodRows(rangeSnapshot),chosen);
   const stillCurrent=()=>version===selectionVersion&&!!previewPeriod;
   if(!stillCurrent())throw Error('Seleção alterada. Gere uma nova prévia.');
   if(reviewFingerprint(rowsSnapshot)!==fingerprint){invalidate();throw Error('As monitorias foram atualizadas. Gere uma nova prévia antes de baixar.');}
   if(rowsSnapshot.filter(r=>r.channel==='chat').length>60)throw Error('Mais de 60 chats no pacote. Reduza o período ou a seleção.');
   if(!window.JSZip)throw Error('Biblioteca de compactação indisponível');
   const bundle=new window.JSZip(),groups=groupRows(rowsSnapshot);
   bundle.file('Resumo_Geral_Monitorias.xlsx',consolidatedWorkbook(groups,rangeSnapshot));
   let index=0;
   for(const [name,rows] of groups){if(!stillCurrent())throw Error('Seleção alterada durante a preparação.');const folder=bundle.folder(String(++index).padStart(2,'0')+'_'+safe(name));await writeIndividual(folder,rows,rangeSnapshot);}
   const blob=await bundle.generateAsync({type:'blob'});
   if(!stillCurrent())throw Error('Seleção alterada. Gere uma nova prévia.');
   const latest=selectedRows(await fetchPeriodRows(rangeSnapshot),chosen);
   if(!stillCurrent()||reviewFingerprint(latest)!==fingerprint){invalidate();throw Error('As avaliações mudaram durante a geração. Gere uma nova prévia. Nenhum arquivo foi baixado.');}
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;
   a.download='Monitorias_'+(rangeSnapshot.channel||'all')+'_'+groups.size+'_colaboradores_'+rangeSnapshot.from+'_a_'+rangeSnapshot.to+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
   $('monPackageSummary').textContent='Pacote preparado com '+groups.size+' pastas individuais. Confira pendências em cada pasta. Nenhum e-mail enviado.';
 }
 async function writeIndividual(zip,previewRows,previewPeriod){
   const chats=previewRows.filter(r=>r.channel==='chat'&&/^\d{1,12}$/.test(r.source_id));
   if(chats.length>60)throw Error('Mais de 60 chats neste pacote. Divida o período para anexar todos os PDFs.');
   zip.file('Email_Corporativo_Previa.html',emailHtml(previewRows,previewPeriod));
   zip.file('Notas_Monitoria.xlsx',workbook(previewRows));
   zip.file('Relatorio_Final_Monitoria.pdf',finalReportPDF(previewRows,previewPeriod));
   if(typeof window.monitoriaOfficialExcel!=='function')throw Error('Exportador do formulário indisponível');
   for(const r of previewRows){
     const criteria=r.criteria||[],critical=r.critical_findings||[];
     const analysis={version:r.ruleset_version,channel:r.channel,source:'manual',criteria,critical,scoreSuggestion:r.score_suggested,totalCriteria:criteria.length,verifiedCriteria:criteria.filter(c=>!['nao_verificavel','nao_aplicavel'].includes(c.decision)).length,incomplete:criteria.some(c=>c.decision==='nao_verificavel')};
     const {blob}=await window.monitoriaOfficialExcel({analysis,channel:r.channel,collaborator:r.collaborator_name,reviewer:r.reviewer_name,sourceId:r.source_id,monitoredAt:r.monitored_at,sector:r.sector,approvedScore:r.score_approved??null,reviewerNotes:r.reviewer_notes||'',transcript:'',download:false});
     zip.file('Formularios/Monitoria_'+safe(r.source_id)+'_'+safe(r.id)+'.xlsx',blob);
   }
   const missing=[];
   const included=[];
   for(const r of chats){
    try{
     const session=await window.tmAuth?.getSession?.();if(!session?.access_token)throw Error('Sessão indisponível');
     const stored=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:'reviews',kind:'chatPdf',reviewId:r.id}),{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',credentials:'same-origin'});
     if(stored.ok){const blob=await stored.blob();if(blob.type==='application/pdf'&&blob.size){zip.file('Interacoes_Movidesk/PDF_vinculado_'+safe(r.source_id)+'_'+safe(r.id)+'.pdf',blob);included.push({reviewId:r.id,sourceId:r.source_id,stored:true,fullChatVerified:false});continue;}}
     const result=await fetchJson('/api/ticket-manager?monitoria=movidesk&'+new URLSearchParams({ticketId:r.source_id}));
     if(result.partial||!result.messages?.length){missing.push(r.source_id);continue}
     zip.file('Interacoes_Movidesk/Extrato_'+safe(r.source_id)+'_'+safe(r.id)+'.pdf',await chatPDF(r,result.messages,result.subject));
     included.push({reviewId:r.id,sourceId:r.source_id,interactions:result.messages.length,fullChatVerified:false});
    }catch{missing.push(r.source_id);}
   }
   const manifest={
     generatedAt:new Date().toISOString(),period:previewPeriod,collaborator:previewRows[0].collaborator_name,
     approvedReviews:previewRows.filter(isApproved).length,provisionalReviews:previewRows.filter(r=>!isApproved(r)).length,pdfReportIncluded:true,excelIncluded:true,
     chatExtractsIncluded:included,chatExtractsMissing:missing,
     chatFullHistoryValidated:false,
     evidenceScopes:previewRows.map(r=>({reviewId:r.id,scope:r.evidence_scope||'não informado',acknowledged:r.evidence_acknowledged===true})),
     emailsSent:false,recordingsEmbedded:false,
     recordingLinksRequireExistingCentralLogin:true
   };
   zip.file('MANIFESTO_MONITORIA.json',JSON.stringify(manifest,null,2));
   if(missing.length)zip.file('PENDENCIAS_CHAT.txt','Os seguintes extratos Movidesk NÃO foram anexados devido a histórico insuficiente ou falha de consulta:\n'+missing.join('\n'));
   zip.file('LEIA_ANTES_DE_ENVIAR.txt','PACOTE GERADO SEM ENVIO DE EMAIL.\nOs links para gravações exigem login e permissões da Central de Auditoria.\nAvaliações provisórias estão identificadas e não compõem a média aprovada.\nOs PDFs são EXTRATOS de interações retornadas pelo Movidesk; NÃO garantem o chat integral.\nNão envie este pacote a destinatários sem autorização de acesso.\n');
 }
 function bind(){
  if(!$('monPackagePeriod'))return;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());$('monPackageAnchor').value=today;
  $('monPackagePreviewButton').onclick=async()=>{try{await load()}catch(e){$('monPackageSummary').textContent=e.message}};
  $('monPackageDownload').onclick=async()=>{const button=$('monPackageDownload');button.disabled=true;try{await downloadPackage()}catch(e){$('monPackageSummary').textContent=e.message}finally{button.disabled=!previewRows.length}};
  $('monPackagePeriod').onchange=resetPeriod;
  $('monPackageChannel').onchange=resetPeriod;
  $('monPackageAnchor').onchange=resetPeriod;
  $('monPackageLoadPeople').onclick=loadPeople;
  $('monPackageSelectAll').onclick=()=>{selectedNames=new Set(groupRows(availableRows).keys());invalidate();drawPeople();};
  $('monPackageClearPeople').onclick=()=>{selectedNames.clear();invalidate();drawPeople();};
  $('monPackagePreviewPerson').onchange=showPreview;
  document.addEventListener('monitoria-reviews-changed',()=>{invalidate();$('monPackageSummary').textContent='Monitorias atualizadas. Gere uma nova prévia para baixar os dados atuais.';});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
})();

