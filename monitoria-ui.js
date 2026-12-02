/* Mini Central de Monitoria — fluxo assistido, sem envio automático ou persistência de mídia. */
(()=>{
 const $=id=>document.getElementById(id);
 let localAudioUrl='',selectedAudio=null,lastAnalysis=null,channel='chat',lastSavedReview=null,reviewRequestId=null,reports=[],alerts=[],polling=false;
 let sourceEvidenceKind='manual', evidenceGeneration=0, originalChat=null, savedChatIdentity=null, selectedRecording=null;
 const status=(msg)=>{if($('monStatus'))$('monStatus').textContent=msg};
 const safeName=n=>String(n||'arquivo').replace(/[^\w.-]+/g,'_').slice(0,80);
 function download(name,text,type){
   const url=URL.createObjectURL(new Blob([text],{type}));
   const a=document.createElement('a');a.href=url;a.download=safeName(name);a.click();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 async function api(params,{binary=false}={}){
   const session=await window.tmAuth?.getSession?.();
   if(!session?.access_token)throw Error('Faça login como administrador autorizado.');
   const url='/api/ticket-manager?monitoria=zenvia&'+new URLSearchParams(params);
   const res=await fetch(url,{headers:{Authorization:'Bearer '+session.access_token},
      credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(35000)});
   if(binary){
     if(!res.ok){const d=await res.json().catch(()=>({}));throw Error((d.error||'Áudio indisponível')+(/^[a-z0-9.-]{1,253}$/.test(d.recordingHost||'')?' — servidor: '+d.recordingHost:''));}
     if((res.headers.get('content-type')||'').includes('application/json')){const d=await res.json();if(d.ok&&((d.mode==='provider_viewer'&&d.viewerUrl)||(d.mode==='provider_audio'&&d.audioUrl)))return d;throw Error('Gravação indisponível.');}
     const media=await res.blob();
     if(!media.size||!/^audio\//i.test(media.type))throw Error('A resposta não contém áudio reproduzível.');
     return media;
   }
   const body=await res.json().catch(()=>({}));
   if(!res.ok||body.ok!==true)throw Error(body.error||'Consulta indisponível');
   return body;
 }
 function providerRecordingUrl(raw){
   const u=new URL(raw);
   if(u.protocol!=='https:'||u.hostname!=='voice-app.zenvia.com'||u.port||u.username||u.password||!/^\/rec\/?$/.test(u.pathname))throw Error('Endereço da gravação não autorizado.');return u.href;
 }
 function providerLink(container,viewerUrl){
   const u=new URL(providerRecordingUrl(viewerUrl));
   const link=document.createElement('a');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';link.textContent='Abrir player da Zenvia';link.className='s';container.append(link);return link;
 }
 async function openProtectedRecording({id,kind,reviewId,inline=false}){
   document.dispatchEvent(new Event('monitoria-evidence-reset'));
   const generation=evidenceGeneration;
   if(!/^\d{1,14}$/.test(String(id))||!['outbound','inbound'].includes(kind))
      throw Error('Referência inválida de gravação');
   const media=await api({action:'audio',playback:'direct',kind,id,...(reviewId?{reviewId}:{})},{binary:true});
   if(generation!==evidenceGeneration)throw Error('Atendimento alterado durante a consulta.');
   if(localAudioUrl)URL.revokeObjectURL(localAudioUrl);
   localAudioUrl='';selectedAudio=null;selectedRecording={id,kind,reviewId};
   const player=$('monAudioPlayer'),link=$('monDownloadAudio'),row=player.parentElement;
   row.querySelector('[data-provider-viewer]')?.remove();
   player.pause();player.removeAttribute('src');player.hidden=true;link.hidden=true;link.removeAttribute('href');row.hidden=inline;
   $('monChannel').value='voice';channel='voice';
   $('monSourceId').value=id;$('monRecordingKind').value=kind;
   let result;
   if(media?.mode==='provider_viewer'){
    const external=providerLink(row,media.viewerUrl);external.dataset.providerViewer='true';
    result={viewerUrl:external.href};
    status('A Zenvia forneceu um player próprio. Abra a gravação pelo link autorizado.');
   }else if(media?.mode==='provider_audio'){
    const src=providerRecordingUrl(media.audioUrl);
    if(!inline){player.src=src;player.hidden=false;player.controls=true;player.load();}
    result={audioUrl:src};
    status('Gravação disponível para reprodução direta.');
   }else{
    selectedAudio=media;localAudioUrl=URL.createObjectURL(media);
    if(!inline){player.src=localAudioUrl;player.hidden=false;player.controls=true;player.load();}
    player.onerror=()=>status('O navegador não conseguiu decodificar esta gravação.');
    link.href=localAudioUrl;link.download='ligacao-'+id;link.hidden=inline;
    result={audioUrl:localAudioUrl};
    status('Gravação carregada. Use o player para ouvir.');
   }
   document.dispatchEvent(new Event('monitoria-workspace-update'));
   return result;
 }
 window.monitoriaOpenRecording=async(args)=>{
   try{await openProtectedRecording(args)}catch(e){status('Gravação: '+String(e.message||e))}
 };
 function resetSelectedEvidence(){
   document.dispatchEvent(new Event('monitoria-evidence-reset'));
   evidenceGeneration++;
   if(localAudioUrl){URL.revokeObjectURL(localAudioUrl);localAudioUrl='';}
   selectedAudio=null;selectedRecording=null;
   const player=$('monAudioPlayer');
   if(player){player.pause();player.removeAttribute('src');player.hidden=true;player.parentElement.querySelector('[data-provider-viewer]')?.remove();}
   const link=$('monDownloadAudio');if(link){link.hidden=true;link.removeAttribute('href');}
   $('monSourceId').value='';
   $('monTranscript').value='';
   $('monRecordingKind').value='';
   lastAnalysis=null;lastSavedReview=null;reviewRequestId=null;
   $('monSave').disabled=true;
   $('monExportReview').disabled=true;if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=true;
   resetChatCoverage();
   const results=$('monResults');if(results)results.replaceChildren();
   document.dispatchEvent(new Event('monitoria-workspace-update'));
 }
 let supportPeople=[];
 function showSupportPerson(index){
   const list=$('monSupportList'),select=$('monSupportSelect');
   if(!list||!select)return;
   list.replaceChildren();
   const person=supportPeople[index];
   if(!person){list.textContent='Selecione ou sorteie um colaborador.';return}
   select.value=String(index);
   resetSelectedEvidence();
   $('monCollaborator').value=person.name;
   $('monSector').value='Suporte';
   $('monChannel').value='chat';channel='chat';
   $('monTicketId').value=person.chatCandidate?.ticketId||'';
   const card=document.createElement('div');
   card.style.cssText='padding:12px;border:1px solid #dce5f0;border-radius:10px;background:#f8fbff';
   const title=document.createElement('strong');title.textContent=person.name;
   title.style.cssText='display:block;font-size:15px;margin-bottom:10px';
   const slots=document.createElement('div');slots.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px';
   const makeSlot=(heading,detail,buttonText,callback)=>{
     const box=document.createElement('div');
     box.style.cssText='background:#fff;padding:11px;border:1px solid #e2e8f0;border-radius:9px;display:flex;flex-direction:column;align-items:flex-start;gap:7px';
     const h=document.createElement('strong');h.textContent=heading;
     const p=document.createElement('span');p.textContent=detail;p.style.cssText='font-size:12px;color:#52637c;line-height:1.4';
     const button=document.createElement('button');button.type='button';button.className='s';button.textContent=buttonText;
     button.addEventListener('click',callback);
     box.append(h,p,button);return box;
   };
   const candidate=person.chatCandidate;
   slots.appendChild(makeSlot('Chat',candidate?'Chamado #'+candidate.ticketId+' · '+candidate.interactions+' ações; conversa não confirmada':'Sem chamado candidato','Conferir chat',async()=>{
     if(!candidate){status('Nenhum chamado candidato disponível para '+person.name);return}
     resetSelectedEvidence();
     $('monTicketId').value=candidate.ticketId;
     $('monCollaborator').value=person.name;
     $('monSector').value='Suporte';
     $('monChannel').value='chat';channel='chat';
     $('monReviewWorkspace').open=true;
     await loadChat();
     $('monTranscript').scrollIntoView({behavior:'smooth',block:'center'});
   }));
   slots.appendChild(makeSlot('Voz','Gravação ainda não vinculada ao colaborador','Localizar voz',async()=>{
     resetSelectedEvidence();
     $('monCollaborator').value=person.name;$('monSector').value='Suporte';
     $('monChannel').value='voice';channel='voice';
     $('monReviewWorkspace').open=true;
     $('monSearchCalls').scrollIntoView({behavior:'smooth',block:'center'});
     status('Consultando ligações: abra uma gravação da Zenvia para preencher automaticamente o ID. Confirme o atendente.');
     await listCalls();
   }));
   card.append(title,slots);list.appendChild(card);
   const current=evidenceGeneration;
   if(candidate){
     const flag=document.createElement('p');flag.style.cssText='margin:8px 0 0;font-size:12px;color:#52637c';
     flag.textContent='Carregando interações disponíveis do chamado #'+candidate.ticketId+'…';
     card.appendChild(flag);
     loadChat(current).then(ready=>{
       if(current!==evidenceGeneration)return;
       flag.textContent=ready
         ?'Chat consultado. Abra “Conferir atendimento e avaliar com IA” para revisar as evidências. Nota ainda não gerada.'
         :'Chat não disponível para análise automática. Confira o aviso na área de atendimento.';
     });
   }else status('Sem chamado de chat candidato para '+person.name+'. Selecione outro colaborador ou localize um atendimento.');
 }
 async function findSupportCandidates(){
   const button=$('monFindSupport'),list=$('monSupportList'),summary=$('monSupportSummary');
   const select=$('monSupportSelect'),draw=$('monSupportDraw');
   if(!button||!list||!summary||!select||!draw)return;
   button.disabled=true;draw.disabled=true;select.disabled=true;
   summary.textContent='Consultando apontamentos existentes do Suporte…';
   try{
     const session=await window.tmAuth?.getSession?.();
     if(!session?.access_token)throw Error('Faça login como administrador autorizado.');
     const res=await fetch('/api/ticket-manager?monitoria=candidates&days=30',{
       method:'GET',headers:{Authorization:'Bearer '+session.access_token},
       credentials:'same-origin',cache:'no-store'
     });
     const data=await res.json().catch(()=>({}));
     if(!res.ok||!data.ok)throw Error(data.error||'Consulta indisponível');
     supportPeople=Array.isArray(data.people)?data.people:[];
     select.replaceChildren();
     if(!supportPeople.length){
       list.textContent='Nenhum colaborador com apontamentos recentes.';
       const option=document.createElement('option');option.value='';option.textContent='Sem colaboradores';select.appendChild(option);
       summary.textContent='Nenhuma monitoria disponível neste período.';
       return;
     }
     for(const [i,person] of supportPeople.entries()){
       const option=document.createElement('option');option.value=String(i);option.textContent=person.name;
       select.appendChild(option);
     }
     select.disabled=false;draw.disabled=false;
     summary.textContent=supportPeople.length+' colaboradores · até '+(supportPeople.length*2)+
       ' monitorias possíveis (chat + voz). Notas pendentes de evidências.'+
       (data.partial?' Consulta parcial: limite de apontamentos atingido.':'');
     showSupportPerson(0);
   }catch(e){supportPeople=[];list.replaceChildren();list.textContent='Consulta não concluída.';summary.textContent='Consulta: '+String(e.message||e);}
   finally{button.disabled=false;}
 }
 async function listCalls(){
   const start=$('monFrom').value,end=$('monTo').value;
   status('Consultando chamadas na Zenvia…');
   try{
     const data=await api({action:'calls',from:start,to:end,limit:40});
     const list=$('monCalls');list.replaceChildren();
     if(!data.calls.length){list.textContent='Nenhuma chamada localizada para este período.';return}
     for(const call of data.calls){
       const row=document.createElement('div');
       row.style.cssText='border:1px solid #dae2ee;border-radius:8px;padding:10px;margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap';
       const description=document.createElement('span');
       description.textContent='#'+call.id+' · '+call.direction+' · '+call.started+' · '+call.status+' · '+call.durationSeconds+'s';
       const button=document.createElement('button');button.type='button';button.className='s';
       button.textContent='Ouvir / baixar';
       button.title=call.recordingAvailable?'Carregar gravação da chamada':'Consultar se existe gravação para esta chamada';
       button.addEventListener('click',async()=>{
         button.disabled=true;status('Baixando gravação autenticada da Zenvia…');
         try{
           await openProtectedRecording({id:call.id,kind:call.kind});
         }catch(e){status('Falha ao carregar gravação: '+String(e.message||e));}
         finally{button.disabled=false;}
       });
       row.append(description,button);list.appendChild(row);
     }
     status(data.calls.length+' chamadas consultadas. Nenhuma gravação foi enviada ao Gemini.');
   }catch(e){status('Consulta de ligações: '+String(e.message||e));}
 }
 function resetChatCoverage(){
   sourceEvidenceKind='manual';originalChat=null;savedChatIdentity=null;
   const area=$('monChatEvidenceWarning');
   if(area)area.hidden=true;
   const confirmation=$('monChatCoverageConfirm');if(confirmation)confirmation.hidden=true;
   const acknowledge=$('monChatCoverageAck');
   if(acknowledge)acknowledge.checked=false;
 }
 async function loadChat(expectedGeneration=evidenceGeneration){
   document.dispatchEvent(new Event('monitoria-evidence-reset'));
   const ticketId=$('monTicketId').value.trim();
   const button=$('monLoadChat'),near=$('monChatLoadStatus');
   if(button){button.disabled=true;button.textContent='Carregando…'}
   if(near){near.textContent='Consultando o Movidesk e, se necessário, o extrato já sincronizado…';near.style.color='#52637c'}
   status('Consultando interações do chamado no Movidesk…');
   try{
     if(!/^\d{1,12}$/.test(ticketId))throw Error('Informe o número do chamado Movidesk.');
     const session=await window.tmAuth?.getSession?.();
     if(!session?.access_token)throw Error('Faça login como administrador autorizado.');
     const res=await fetch('/api/ticket-manager?monitoria=movidesk&'+new URLSearchParams({ticketId}),{
       method:'GET',headers:{Authorization:'Bearer '+session.access_token},credentials:'same-origin',cache:'no-store'
     });
     const data=await res.json().catch(()=>({}));
     if(expectedGeneration!==evidenceGeneration||ticketId!==$('monTicketId').value.trim())return false;
     if(!res.ok||!data?.ok)throw Error(data.error||'Histórico indisponível');
     if(!Array.isArray(data.messages)||!data.messages.length)throw Error('Este chamado não retornou interações textuais. Escolha outro candidato.');
     resetChatCoverage();
     sourceEvidenceKind='movidesk_ticket_actions_unverified';
     $('monChatEvidenceWarning').hidden=false;
     $('monChatCoverageConfirm').hidden=false;
     const coverage=data.coverage||{};
     $('monChatEvidenceDetails').textContent=
       (coverage.activeActions??'?')+' ações ativas; '+(coverage.renderedInteractions??data.messages.length)+
       ' interações extraídas; origens: '+(coverage.actionOrigins||[]).join(', ')+
       '; tipos: '+(coverage.actionTypes||[]).join(', ')+
       '. Início, fim e integridade do chat NÃO foram confirmados.';
     const lines=data.messages.map(m=>'['+(m.at||'sem horário')+'] '+(m.sender||'Participante')+': '+m.text);
     originalChat=Object.freeze({ticket:ticketId,transcript:lines.join('\n'),details:$('monChatEvidenceDetails').textContent});
     $('monTranscript').value=originalChat.transcript;
     $('monChannel').value='chat';channel='chat';
     $('monSourceId').value=ticketId;
     lastAnalysis=null;$('monExportReview').disabled=true;if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=true;
     if(near){near.textContent=data.messages.length+' interações carregadas do '+(data.syncedFallback?'banco sincronizado':'Movidesk')+'. Confira a cobertura antes de avaliar.';near.style.color='#17603a'}
     status(data.messages.length+' interações do chamado #'+ticketId+' recuperadas do Movidesk. '+data.warning);
     document.dispatchEvent(new Event('monitoria-workspace-update'));
     return true;
   }catch(e){if(expectedGeneration===evidenceGeneration){const message=String(e.message||e);status('Consulta Movidesk: '+message);if(near){near.textContent='Falha ao abrir conversa: '+message;near.style.color='#a9231c'}}return false;}
   finally{if(button){button.disabled=false;button.textContent='Abrir conversa'}}
 }
 async function reviewsApi(params,body){
   const session=await window.tmAuth?.getSession?.();
   if(!session?.access_token)throw Error('Entre na Central para consultar monitorias');
   const url='/api/ticket-manager?monitoria=reviews'+(params?'&'+new URLSearchParams(params):'');
   const r=await fetch(url,{
    method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'
   });
   const data=await r.json().catch(()=>({}));
   if(!r.ok||!data.ok)throw Error(data.error||'Serviço de monitoria indisponível');
   return data;
 }
 function metadata(){
   const sourceId=$('monSourceId').value.trim();
   const sector=$('monSector').value.trim();
   const collaborator=$('monCollaborator').value.trim();
   const reviewer=$('monReviewer').value.trim();
   const monitoredAt=$('monMonitoredAt').value;
   const recordingKind=channel==='voice'?$('monRecordingKind').value:'';
   if(!reviewer||!monitoredAt)throw Error('Informe quem monitorou e a data da monitoria');
   if(!/^[A-Za-z0-9_-]{1,80}$/.test(sourceId)||!sector||!collaborator)
    throw Error('Preencha o ID da ligação/chamado, o setor e o colaborador antes da análise');
   return {sourceId,sector,collaborator,reviewer,monitoredAt,recordingKind};
 }
 function buildChatPdf(reviewId){
     if(channel!=='chat'||sourceEvidenceKind!=='movidesk_ticket_actions_unverified')throw Error('Carregue primeiro as interações do chamado Movidesk.');
     const ticket=$('monSourceId').value.trim(),transcript=originalChat?.transcript||'';
     if(originalChat?.ticket!==ticket)throw Error('Recarregue o extrato original do chamado.');
     if(reviewId&&(!savedChatIdentity||savedChatIdentity.id!==reviewId||savedChatIdentity.ticket!==ticket||savedChatIdentity.original!==originalChat||savedChatIdentity.collaborator!==$('monCollaborator').value.trim()))throw Error('O atendimento não corresponde à monitoria registrada.');
     if(!/^\d{1,12}$/.test(ticket)||ticket!==$('monTicketId').value.trim()||!transcript)throw Error('Confira o chamado e as interações vinculadas.');
     if(!window.jspdf?.jsPDF)throw Error('Biblioteca PDF indisponível');
     const doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'}),w=doc.internal.pageSize.getWidth(),h=doc.internal.pageSize.getHeight(),margin=16;
     let y=0;
     const header=()=>{doc.setFillColor(20,44,75);doc.rect(0,0,w,27,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(17);doc.text('ARQUEM | Monitoria de Qualidade',margin,12);doc.setFontSize(10);doc.text('Extrato de interações do Movidesk',margin,20);doc.setTextColor(35,45,60);y=36;};
     const paragraph=(value,size=10,bold=false)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);for(const line of doc.splitTextToSize(String(value),w-2*margin)){if(y>h-19){doc.addPage();header();doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);}doc.text(line,margin,y);y+=5;}y+=2;};
     header();paragraph('Chamado #'+ticket,14,true);
     paragraph('Colaborador informado: '+($('monCollaborator').value.trim()||'Não identificado'));
     paragraph('Monitoria: '+(reviewId||'Ainda não registrada'));
     paragraph('Exportado em: '+new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}));
     paragraph('Atenção: início, fim e integridade do chat NÃO confirmados. Extrato de interações recuperadas, não necessariamente conversa completa.',10,true);
     paragraph(originalChat.details||'');
     paragraph('Interações',12,true);for(const line of transcript.split('\n'))paragraph(line);
     const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(90);doc.text('Uso interno autorizado | Chamado '+ticket+' | '+i+'/'+pages,margin,h-9);}
     return {doc,ticket};
 }
 async function attachChatPdf(reviewId){
   const {doc,ticket}=buildChatPdf(reviewId);
   const blob=doc.output('blob');
   if(blob.size>3*1024*1024)throw Error('PDF acima de 3 MB.');
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});
   return reviewsApi({kind:'chatPdf',reviewId},{sourceId:ticket,pdfBase64:data});
 }
 async function saveReview(){
   if(!lastAnalysis)throw Error('Avalie o atendimento primeiro');
   const values=metadata();
   if(lastAnalysis.channel!==channel)throw Error('O canal mudou. Inicie outra avaliação.');
   if(lastAnalysis.critical.some(c=>c.suspected&&!String(c.evidence||'').trim()))throw Error('Registre a evidência de cada falha crítica sinalizada.');
   if(!$('monSaveConsent').checked)throw Error('Autorize o registro da monitoria e de possíveis alertas internos');
   const savedGeneration=evidenceGeneration;
   const attachEvidence=channel==='chat'&&sourceEvidenceKind==='movidesk_ticket_actions_unverified';
   const savedTranscript=$('monTranscript').value;
   const savedAnalysis=lastAnalysis;
   if(attachEvidence)buildChatPdf(null); // Validate evidence before registering the review.
   reviewRequestId=reviewRequestId||crypto.randomUUID();
   const result=await reviewsApi(null,{
      action:'submit',requestId:reviewRequestId,consent:true,channel,...values,analysis:lastAnalysis,
      evidenceScope:lastAnalysis.source==='manual'?'manual':channel==='chat'?sourceEvidenceKind:'voice_transcript',
      evidenceAcknowledged:sourceEvidenceKind==='movidesk_ticket_actions_unverified'?$('monChatCoverageAck').checked:true
   });
   const savedId=result.review?.id;
   if(savedGeneration!==evidenceGeneration||savedAnalysis!==lastAnalysis||channel!==savedAnalysis.channel||$('monSourceId').value.trim()!==values.sourceId||$('monCollaborator').value.trim()!==values.collaborator||$('monTranscript').value!==savedTranscript){
    status('Monitoria registrada, mas a tela mudou durante o salvamento. Confira o histórico antes de vincular o PDF.');
    await refreshAlerts();return result;
   }
   lastSavedReview=savedId;
   savedChatIdentity=attachEvidence?{id:savedId,ticket:values.sourceId,original:originalChat,collaborator:values.collaborator}:null;
   $('monSave').disabled=true;
   status(lastAnalysis.criticalFlag?
    'Ocorrência crítica registrada na fila interna. O gestor vinculado ao setor será alertado; se não houver vínculo, ficará para encaminhamento pela Qualidade.':
    'Monitoria provisória registrada. Aguarda validação da Qualidade.');
   if(attachEvidence&&savedId){
    try{await attachChatPdf(savedId);status('Monitoria registrada e PDF do chat vinculado com sucesso.');}
    catch(e){status('Monitoria registrada, mas o PDF não foi confirmado: '+String(e.message||e)+'. Utilize Vincular PDF à monitoria registrada para tentar novamente.');}
   }
   await refreshAlerts();
   return result;
 }
 async function refreshAlerts(){
   if(polling)return;
   polling=true;
   try{
    const data=await reviewsApi({kind:'alerts'});
    alerts=data.alerts||[];
    const pending=alerts.filter(a=>a.status==='unread'||a.status==='routing_pending');
    const badge=$('monNavAlertCount');
    if(badge){badge.textContent=String(pending.length);badge.hidden=!pending.length;}
    const banner=$('monGlobalCriticalBanner');
    if(banner){
      banner.hidden=!pending.length;
      banner.textContent=pending.length?'⚠ '+pending.length+' ocorrência(s) crítica(s) aguardando ciência/encaminhamento · Abrir Mini Central de Monitoria':'';
    }
    const list=$('monAlertList');if(!list)return;
    list.replaceChildren();
    for(const a of alerts.slice(0,50)){
      const div=document.createElement('div');div.style.cssText='border-bottom:1px solid #ddd;padding:10px 0';
      const review=a.audit_monitoria_reviews||{};
      const txt=document.createElement('span');
      txt.textContent=(a.status==='routing_pending'?'⚠ GESTOR NÃO VINCULADO':a.status==='unread'?'🚨 NÃO LIDO':'✓ '+a.status.toUpperCase())
       +' · '+a.sector+' · '+(review.collaborator_name||'Colaborador')+' · '+(review.channel||'')+' #'+(review.source_id||'');
      div.appendChild(txt);
      if(a.status==='unread'){
       const button=document.createElement('button');button.className='s';button.type='button';button.style.marginLeft='10px';button.textContent='Registrar ciência';
       button.onclick=async()=>{try{await reviewsApi(null,{action:'ack',alertId:a.id});await refreshAlerts()}catch(e){status(e.message)}};
       div.appendChild(button);
      }
      list.appendChild(div);
    }
   }catch(e){
    const el=$('monAlertCoverage');if(el)el.textContent='Alertas indisponíveis: '+String(e.message||e);
   }finally{polling=false;}
 }
 async function loadRoutes(){
   try{
    const data=await reviewsApi({kind:'routes'});
    const el=$('monRouteList');el.replaceChildren();
    for(const r of data.routes||[]){
     const div=document.createElement('p');
     div.textContent=r.sector+' → '+r.manager_user_id+(r.active?' (ativo)':' (inativo)');
     el.appendChild(div);
    }
    if(!data.routes?.length)el.textContent='Nenhum vínculo cadastrado. Alertas críticos ficam pendentes para a Qualidade.';
   }catch(e){status('Vínculos de gestores: '+String(e.message||e))}
 }
 async function saveRoute(){
   try{
    const sector=$('monRouteSector').value.trim(),managerUserId=$('monRouteUser').value.trim();
    const data=await reviewsApi(null,{action:'route',sector,managerUserId});
    status('Gestor vinculado a '+data.sector+'. '+data.assignedPending+' alerta(s) pendente(s) encaminhados internamente.');
    await loadRoutes();await refreshAlerts();
   }catch(e){status('Configuração do gestor: '+String(e.message||e))}
 }
 async function refreshReports(){
   const from=$('monReportFrom').value,to=$('monReportTo').value;
   status('Consultando monitorias registradas…');
   try{
    const data=await reviewsApi({kind:'reviews',from,to});
    reports=data.reviews||[];
    $('monReportSummary').textContent=reports.length+' monitorias no período'+(data.partial?' · cobertura limitada a 1.000 registros; reduza o período':'');
    $('monExcel').disabled=!reports.length||data.partial;
    const table=$('monReviewList');table.replaceChildren();
    for(const a of reports.slice(0,60)){
     const line=document.createElement('div');line.style.cssText='padding:8px;border-bottom:1px solid #ddd;display:flex;gap:10px;flex-wrap:wrap;align-items:center';
     const label=document.createElement('span');
     label.textContent=(a.collaborator_name||'Colaborador')+' · '+a.channel+' · '+a.source_id+' · nota '+(a.score_approved??a.score_suggested)+' · '+a.review_status;
     line.appendChild(label);
     if(a.channel==='voice'&&/^\d{1,14}$/.test(String(a.source_id))&&['inbound','outbound'].includes(a.recording_kind)){
      const listen=document.createElement('button');listen.type='button';listen.className='s';listen.textContent='Ouvir gravação vinculada';
      const player=document.createElement('audio');player.controls=true;player.preload='none';player.hidden=true;
      const info=document.createElement('span');info.setAttribute('role','status');
      let url='';
      listen.onclick=async()=>{listen.disabled=true;info.textContent='Carregando gravação vinculada…';try{
       const media=await api({action:'audio',playback:'direct',kind:a.recording_kind,id:a.source_id,reviewId:a.id},{binary:true});
       if(media?.mode==='provider_viewer'){line.querySelector('[data-provider-viewer]')?.remove();const l=providerLink(line,media.viewerUrl);l.dataset.providerViewer='true';info.textContent='Reproduza no player oficial da Zenvia.';return;}
       if(!line.isConnected)return;
       if(url)URL.revokeObjectURL(url);url=media?.mode==='provider_audio'?'':URL.createObjectURL(media);player.src=media?.mode==='provider_audio'?providerRecordingUrl(media.audioUrl):url;player.hidden=false;player.load();info.textContent='Gravação da monitoria carregada.';
       player.onemptied=()=>{};player.onerror=()=>{info.textContent='Formato de áudio não reproduzível.';};
       await player.play().catch(()=>{info.textContent='Use o Play do player para reproduzir.';});
      }catch(e){info.textContent=e.message||'Gravação indisponível';}finally{listen.disabled=false;}};
      const observer=new MutationObserver(()=>{if(!line.isConnected){if(url)URL.revokeObjectURL(url);observer.disconnect();}});
      observer.observe(table,{childList:true});
      line.append(listen,player,info);
     }
     if(a.channel==='chat'&&/^\d{1,12}$/.test(String(a.source_id))){
      const pdf=document.createElement('button');pdf.type='button';pdf.className='s';pdf.textContent='Baixar PDF vinculado';
      const feedback=document.createElement('span');feedback.setAttribute('role','status');
      pdf.onclick=async()=>{pdf.disabled=true;feedback.textContent='Consultando evidência privada…';try{
       const session=await window.tmAuth?.getSession?.();if(!session?.access_token)throw Error('Entre na Central.');
       const response=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:'reviews',kind:'chatPdf',reviewId:a.id}),{headers:{Authorization:'Bearer '+session.access_token},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(35000)});
       if(!response.ok){const d=await response.json().catch(()=>({}));throw Error(d.error||'PDF indisponível');}
       const blob=await response.blob();if(blob.type!=='application/pdf'||!blob.size)throw Error('Arquivo PDF inválido.');
       const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='Arquem_chat_'+a.source_id+'.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
       feedback.textContent='PDF vinculado recuperado.';
      }catch(e){feedback.textContent=String(e.message||e);}finally{pdf.disabled=false;}};
      line.append(pdf,feedback);
      const link=document.createElement('a');link.href='https://arquem.movidesk.com/Ticket/Edit/'+encodeURIComponent(a.source_id);link.target='_blank';link.rel='noopener noreferrer';link.textContent='Consultar chamado vinculado no Movidesk';line.append(link);
     }
     if(a.review_status==='provisional'){
      const b=document.createElement('button');b.type='button';b.className='s';b.textContent='Validar monitoria';
      b.onclick=async()=>{
       const confirms=a.critical_suspected?window.confirm('A Qualidade confirma a falha crítica? Se confirmar, a nota aprovada será zero.') : false;
       const raw=confirms?'0':window.prompt('Nota final aprovada (0 a 100):',String(a.score_suggested));
       if(raw===null)return;
       const score=Number(raw);if(!Number.isFinite(score)||score<0||score>100){status('Nota inválida');return}
       const notes=window.prompt('Observação da Qualidade:', '')||'';
       try{await reviewsApi(null,{action:'approve',reviewId:a.id,confirmCritical:confirms,score,notes});await refreshReports();await refreshAlerts()}
       catch(e){status('Aprovação: '+String(e.message||e))}
      };line.appendChild(b);
     }
     table.appendChild(line);
    }
    status('Relatórios atualizados. Notas provisórias e aprovadas permanecem identificadas.');
   }catch(e){status('Relatórios: '+String(e.message||e));}
 }
 function exportExcel(){
   if(!window.XLSX){status('Biblioteca Excel indisponível');return}
   const selected=$('monReportStatus').value==='approved'?reports.filter(r=>r.review_status==='approved'):reports;
   if(!selected.length){status('Nenhuma monitoria correspondente ao filtro');return}
   const wb=XLSX.utils.book_new();
   const add=(name,rows)=>{const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=rows[0].map((_,i)=>({wch:i===0?22:Math.min(55,Math.max(16,String(rows[0][i]||'').length+4))}));XLSX.utils.book_append_sheet(wb,ws,name)};
   const approved=selected.filter(r=>r.review_status==='approved');
   const average=approved.length?Math.round(approved.reduce((sum,r)=>sum+Number(r.score_approved||0),0)/approved.length*100)/100:null;
   add('Resumo',[['Indicador','Valor'],['Monitorias exportadas',selected.length],['Aprovadas',approved.length],['Provisórias',selected.length-approved.length],['Média notas aprovadas',average??'Sem avaliações aprovadas'],['Falhas críticas suspeitas',selected.filter(r=>r.critical_suspected).length],['Falhas críticas confirmadas',selected.filter(r=>r.critical_confirmed).length]]);
   add('Notas por Atendimento',[['Data da monitoria','Colaborador','Setor','Canal','ID atendimento','Monitor responsável','Tipo gravação','Fonte evidência','Cobertura reconhecida','Nota IA','Nota aprovada','Status','Crítica suspeita','Crítica confirmada','Versão normas','Observação Qualidade','Alerta interno','Gestor vinculado','Hora alerta','Ciência do gestor','Feedback gestor'],
    ...selected.map(r=>[r.monitored_at,r.collaborator_name,r.sector,r.channel,r.source_id,r.reviewer_name,r.recording_kind||'',r.evidence_scope||'',r.evidence_acknowledged?'Sim':'Não',r.score_suggested,r.score_approved??'',r.review_status,r.critical_suspected?'Sim':'Não',r.critical_confirmed===true?'Sim':r.critical_confirmed===false?'Não':'Pendente',r.ruleset_version,r.reviewer_notes||'',r.audit_monitoria_alerts?.status||'',r.audit_monitoria_alerts?.manager_user_id||'',r.audit_monitoria_alerts?.created_at||'',r.audit_monitoria_alerts?.acknowledged_at||'',r.audit_monitoria_alerts?.manager_feedback||''])]);
   // Export only authenticated navigation links, never provider signatures or media URLs.
   const evidenceRows=[['Colaborador','Data da monitoria','Canal','ID atendimento','Status','Evidência vinculada','Chamado original']];
   const evidenceLinks=[];
   for(const r of selected){
    let target='',original='';
    if(r.channel==='voice'&&/^\d{1,14}$/.test(String(r.source_id))&&['inbound','outbound'].includes(r.recording_kind)&&/^[0-9a-f-]{36}$/i.test(String(r.id))){
     const u=new URL('/',window.location.origin);
     u.search=new URLSearchParams({monitoria_voice:String(r.source_id),kind:r.recording_kind,review:String(r.id)}).toString();
     target=u.href;
    }else if(r.channel==='chat'&&/^\d{1,12}$/.test(String(r.source_id))){
     original='https://arquem.movidesk.com/Ticket/Edit/'+encodeURIComponent(r.source_id);
     if(/^[0-9a-f-]{36}$/i.test(String(r.id))){const u=new URL('/',window.location.origin);u.search=new URLSearchParams({monitoria_pdf:String(r.id)}).toString();target=u.href;}
    }
    evidenceRows.push([r.collaborator_name,r.monitored_at,r.channel,r.source_id,r.review_status,target?(r.channel==='voice'?'Ouvir gravação vinculada':'Consultar PDF vinculado (se armazenado)'):'Evidência sem link confirmado',original?'Consultar Movidesk':'']);
    if(target)evidenceLinks.push({row:evidenceRows.length-1,col:5,target});
    if(original)evidenceLinks.push({row:evidenceRows.length-1,col:6,target:original});
   }
   add('Evidências vinculadas',evidenceRows);
   const evidenceSheet=wb.Sheets['Evidências vinculadas'];
   for(const item of evidenceLinks){
    const cell=evidenceSheet[XLSX.utils.encode_cell({r:item.row,c:item.col})];
    if(cell)cell.l={Target:item.target,Tooltip:'Acesso sujeito às permissões do sistema'};
   }
   add('Critérios',[['Data da monitoria','ID atendimento','Colaborador','Monitor responsável','Canal','Código','Decisão','Desconto','Evidência','Justificativa'],
    ...selected.flatMap(r=>(r.criteria||[]).map(c=>[r.monitored_at,r.source_id,r.collaborator_name,r.reviewer_name,r.channel,c.id,c.decision,c.deducted,c.evidence,c.reason]))]);
   add('Não Conformidades',[['Data','Colaborador','Setor','Canal','ID atendimento','Código crítico','Evidência','Situação','Alerta','Gestor','Hora alerta','Hora ciência'],
    ...selected.flatMap(r=>(r.critical_findings||[]).filter(c=>c.suspected).map(c=>[r.monitored_at,r.collaborator_name,r.sector,r.channel,r.source_id,c.code,c.evidence,r.critical_confirmed===true?'Confirmada':r.critical_confirmed===false?'Descartada':'Aguardando Qualidade',r.audit_monitoria_alerts?.status||'',r.audit_monitoria_alerts?.manager_user_id||'',r.audit_monitoria_alerts?.created_at||'',r.audit_monitoria_alerts?.acknowledged_at||'']))]);
   const byPerson=new Map();
   for(const r of selected){const key=r.collaborator_name||'Não identificado';const value=byPerson.get(key)||[];value.push(r);byPerson.set(key,value);}
   const mean=rows=>{const valid=rows.filter(r=>r.review_status==='approved'&&r.score_approved!==null&&r.score_approved!==undefined&&Number.isFinite(Number(r.score_approved)));return valid.length?Math.round(valid.reduce((n,r)=>n+Number(r.score_approved),0)/valid.length*100)/100:'Sem nota aprovada';};
   add('Colaboradores',[['Colaborador','Total avaliações','Voz','Chat','Aprovadas','Provisórias','Média voz aprovada','Média chat aprovada','Média geral aprovada','Falhas críticas confirmadas'],
    ...[...byPerson.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')).map(([person,rows])=>{const voice=rows.filter(r=>r.channel==='voice'),chat=rows.filter(r=>r.channel==='chat');return [person,rows.length,voice.length,chat.length,rows.filter(r=>r.review_status==='approved').length,rows.filter(r=>r.review_status==='provisional').length,mean(voice),mean(chat),mean(rows),rows.filter(r=>r.critical_confirmed===true).length];})]);
   const filename='Monitoria_Arquem_'+$('monReportFrom').value+'_a_'+$('monReportTo').value+'.xlsx';
   XLSX.writeFile(wb,filename,{compression:true});
   status('Excel gerado com notas aprovadas e/ou provisórias identificadas, critérios e falhas críticas.');
 }
 function refreshEvidenceViewer(matchText=''){
   const viewer=$('monEvidenceViewer');
   if(!viewer)return;
   const text=String($('monTranscript')?.value||'');
   viewer.replaceChildren();
   const sourceNote=$('monEvidenceSourceNotice');
   if(sourceNote)sourceNote.textContent=(channel==='voice'?'Transcrição de telefonia · ':'Interações de chat · ')+
     (sourceEvidenceKind==='movidesk_ticket_actions_unverified'?'Extrato Movidesk: cobertura NÃO confirmada.':
      'Confira a integridade, o início e o encerramento do atendimento antes de confirmar achados.');
   if(!text){viewer.textContent='Carregue ou cole o atendimento para confrontar as evidências.';return false}
   const pos=matchText?text.indexOf(matchText):-1;
   if(pos<0){viewer.textContent=text;return false}
   viewer.append(document.createTextNode(text.slice(0,pos)));
   const mark=document.createElement('mark');
   mark.textContent=text.slice(pos,pos+matchText.length);
   mark.style.background='#ffdf7d';mark.style.color='#5c3904';mark.style.padding='2px';
   viewer.append(mark,document.createTextNode(text.slice(pos+matchText.length)));
   mark.scrollIntoView({behavior:'smooth',block:'center'});
   return true;
 }
 function evidenceButton(textValue,label){
   const button=document.createElement('button');
   button.type='button';button.className='s';button.textContent=label||'Ver no atendimento';
   button.style.fontSize='12px';button.style.marginTop='5px';
   button.addEventListener('click',()=>{
     if(!refreshEvidenceViewer(textValue))status('Trecho literal não encontrado no atendimento apresentado. Confirme a fonte.');
   });
   return button;
 }
 function render(analysis){
   const result=$('monResults');result.replaceChildren();
   refreshEvidenceViewer();
   const criteria=Array.isArray(analysis.criteria)?analysis.criteria:[];
   const critical=Array.isArray(analysis.critical)?analysis.critical:[];
   const unverified=criteria.filter(r=>r.decision==='nao_verificavel');
   const title=document.createElement('h3');
   title.textContent=(analysis.source==='manual'?'Avaliação manual · ':'IA × Atendimento · ')+analysis.scoreSuggestion+'/100 ('+(analysis.incomplete?'provisória, incompleta':'sujeita à aprovação')+')';
   result.appendChild(title);
   const overview=document.createElement('p');overview.className='subtle';
   overview.textContent='Modelo oficial do Excel · '+criteria.length+'/'+analysis.totalCriteria+' critérios analisados · '+
     (analysis.verifiedCriteria||0)+' comprovados · '+unverified.length+' sem comprovação · Chat/voz têm pesos próprios · Qualidade decide a nota final.';
   result.appendChild(overview);
   const warning=document.createElement('p');
   warning.style.cssText='padding:10px;border:1px solid #c5d4e7;border-radius:8px;background:#f8fbff;font-size:13px';
   warning.textContent='Nota de partida: 100. Descontos automáticos só com evidência textual válida; critérios não verificáveis NÃO significam conformidade. Falhas zeradoras exigem confirmação humana.';
   result.appendChild(warning);

   const criticalTitle=document.createElement('h4');
   criticalTitle.textContent='🚨 Fatores zeradores — Z1 a Z4';criticalTitle.style.marginTop='15px';
   result.appendChild(criticalTitle);
   const criticalBox=document.createElement('div');
   criticalBox.style.cssText='display:grid;gap:8px;margin-bottom:14px';
   for(const c of critical){
     const card=document.createElement('div');
     card.style.cssText='border:1px solid '+(c.suspected?'#e3a1a1':'#d8e2ec')+';border-radius:8px;padding:9px;background:'+(c.suspected?'#fff5f5':'#f8fbff');
     const heading=document.createElement('strong');
     heading.textContent=c.code+' — '+c.name+' · '+(c.suspected?'POSSÍVEL FALHA CRÍTICA — conferir':'Não confirmada pelo material');
     card.append(heading);
     const detail=document.createElement('div');detail.style.marginTop='5px';detail.style.fontSize='12px';
     detail.textContent=c.evidence||'Sem evidência suficiente para confirmar ou afastar a falha.';
     card.append(detail);
     if(c.evidence&&String($('monTranscript')?.value||'').includes(c.evidence))card.append(evidenceButton(c.evidence,'Localizar trecho crítico'));
     criticalBox.append(card);
   }
   result.appendChild(criticalBox);
   const sectionTitle=document.createElement('h4');sectionTitle.textContent='Comparação dos critérios e descontos';
   result.append(sectionTitle);
   for(const rule of criteria){
     const card=document.createElement('article');
     const flagged=rule.decision==='nao_conforme'||rule.decision==='parcial';
     card.style.cssText='border-left:4px solid '+(flagged?'#bb4b4b':rule.decision==='conforme'?'#3b8062':'#a6b4c4')+';border-top:1px solid #e0e5ed;border-right:1px solid #e0e5ed;border-bottom:1px solid #e0e5ed;border-radius:7px;padding:11px;margin-bottom:10px';
     const head=document.createElement('div');head.style.cssText='display:flex;gap:8px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap';
     const name=document.createElement('strong');name.textContent=rule.code+' · '+rule.name;head.append(name);
     const grade=document.createElement('span');grade.style.fontSize='12px';grade.style.fontWeight='700';
     grade.textContent=(rule.decision==='conforme'?'Conforme':rule.decision==='parcial'?'Parcial':rule.decision==='nao_conforme'?'Não conforme':rule.decision==='nao_aplicavel'?'Não aplicável':'Não verificável')+
      ' · desconto '+Number(rule.deducted||0).toLocaleString('pt-BR')+' / '+Number(rule.maxDeduction||0).toLocaleString('pt-BR');
     head.append(grade);card.append(head);
     const context=document.createElement('p');context.style.cssText='font-size:13px;margin:8px 0 5px';
     context.textContent=rule.reason||'Necessário conferir a justificativa e os dados do atendimento.';card.append(context);
     const evidence=document.createElement('div');evidence.style.cssText='font-size:12px;color:#52637c';
     evidence.textContent='Evidência: '+(rule.evidence||'não comprovada no atendimento fornecido');card.append(evidence);
     if(rule.evidence&&String($('monTranscript')?.value||'').includes(rule.evidence))card.append(evidenceButton(rule.evidence,'Localizar evidência ao lado'));
     if(rule.decision==='nao_verificavel'){
       const pending=document.createElement('p');pending.style.cssText='font-size:12px;margin:7px 0 0;font-weight:600';
       pending.textContent='Pendente: conferir dados necessários antes de aprovar ou aplicar desconto.';
       card.append(pending);
     }
     result.append(card);
   }
   if(unverified.length){
     const reminder=document.createElement('p');reminder.style.cssText='padding:10px;border:1px solid #d1ad6e;border-radius:7px;background:#fff9ed';
     reminder.textContent='⚠ '+unverified.length+' critério(s) pendente(s). Antes da aprovação, confronte a conversa integral e o ticket (cadastro, título, ações, horário, tabulação e escalação).';
     result.append(reminder);
   }
   $('monExportReview').disabled=false;
   if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=false;
 }
 async function geminiFailure(error,data){
   let message=typeof data?.error==='string'?data.error:'';
   let httpStatus=error?.context?.status||null;
   if(error?.context&&typeof error.context.json==='function'){
     try{
       const details=await error.context.clone().json();
       if(typeof details?.error==='string')message=details.error;
       httpStatus=httpStatus||details?.status||null;
     }catch{/* Retain non-sensitive fallback message. */}
   }
   if(message)return message+(httpStatus?' (HTTP '+httpStatus+')':'');
   if(httpStatus===503)return 'A função de IA está indisponível (HTTP 503). Verifique se GEMINI_API_KEY está configurada nos segredos do Supabase e se a API Gemini está acessível.';
   if(httpStatus===401||httpStatus===403)return 'Sessão ou autorização da Qualidade inválida. Entre novamente na Central.';
   return String(error?.message||'Não foi possível comunicar com a IA')+
     '. Confirme a configuração e disponibilidade da função monitoria-ai no Supabase.';
 }
 async function transcribe(){
   if(!$('monConsent')?.checked){status('Autorize o processamento do áudio pelo Gemini antes de transcrever.');return}
   if(!selectedAudio&&selectedRecording){
    const chosen=selectedRecording,g=evidenceGeneration;try{status('Obtendo arquivo para transcrição…');const media=await api({action:'audio',kind:chosen.kind,id:chosen.id,...(chosen.reviewId?{reviewId:chosen.reviewId}:{})},{binary:true});if(g!==evidenceGeneration||chosen!==selectedRecording)return;if(!(media instanceof Blob))throw Error('O fornecedor não disponibilizou arquivo de áudio para transcrição.');selectedAudio=media;}catch(e){status('Transcrição: '+String(e.message||e));return;}
   }
   if(!selectedAudio){status('Selecione uma gravação para transcrever.');return}
   if(selectedAudio.size>3*1024*1024){status('Transcrição direta limitada a 3 MB. Divida ou compacte o áudio antes de enviar.');return}
   const mimeType=selectedAudio.type||'audio/mpeg';
   if(!['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/mp4','audio/m4a'].includes(mimeType)){
     status('Formato não suportado para transcrição. Converta para MP3, WAV, OGG, M4A ou WebM.');return
   }
   const button=$('monTranscribe');button.disabled=true;
   status('Transcrevendo áudio com Gemini. Revise o texto antes de avaliar.');
   try{
     const client=window.tmEmailAdminClient;
     const session=await window.tmAuth?.getSession?.();
     if(!client?.functions||!session?.access_token)throw Error('Faça login como administrador autorizado.');
     const audioBase64=await new Promise((resolve,reject)=>{
       const r=new FileReader();
       r.onload=()=>resolve(String(r.result||'').split(',')[1]||'');
       r.onerror=()=>reject(Error('Não foi possível ler o áudio'));
       r.readAsDataURL(selectedAudio);
     });
     const {data,error}=await client.functions.invoke('monitoria-ai',{
       body:{action:'transcribe',consent:true,mimeType,audioBase64}
     });
     if(error||!data?.ok)throw Error(error?await geminiFailure(error,data):data?.error||'Transcrição indisponível');
     $('monTranscript').value=data.transcript||'';
     $('monChannel').value='voice';channel='voice';
     lastAnalysis=null;$('monExportReview').disabled=true;if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=true;
     status('Transcrição sugerida. Confira palavras, falantes e horários antes de solicitar a avaliação.');
   }catch(e){status('Transcrição: '+String(e.message||e));}
   finally{button.disabled=false;}
 }
 async function analyse(){
   if(!($('monConsent')?.checked)){status('Autorize explicitamente o processamento da conversa pelo Gemini.');return}
   if(!($('monSaveConsent')?.checked)){status('Para garantir o alerta imediato ao gestor em caso crítico, autorize o registro da monitoria antes da análise.');return}
   if(!$('monSourceId').value.trim()){
     $('monReviewWorkspace').open=true;
     status(channel==='voice'
       ?'Nenhuma ligação selecionada. Clique em Localizar voz, escolha uma chamada da Zenvia e abra a gravação; o ID será preenchido automaticamente.'
       :'Nenhum chamado selecionado. Clique em Conferir chat ou informe um chamado Movidesk e abra a conversa.');
     return;
   }
   try{metadata()}catch(e){status(e.message);return}
   if(sourceEvidenceKind==='movidesk_ticket_actions_unverified'&&!$('monChatCoverageAck').checked){
     const box=$('monChatCoverageConfirm');
     if(box){box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'center'});}
     $('monChatCoverageAck').focus();
     status('Marque a confirmação de conferência do extrato, logo acima da autorização do Gemini.');
     return;
   }
   const transcript=$('monTranscript').value.trim();
   if(transcript.length<60){status('Informe uma transcrição completa ou consulte as interações do chamado.');return}
   const button=$('monRun');button.disabled=true;status('Conferindo sessão e solicitando avaliação ao Gemini…');
   try{
     const client=window.tmEmailAdminClient;
     const session=await window.tmAuth?.getSession?.();
     if(!client?.functions||!session?.access_token)throw Error('Faça login com um usuário administrador autorizado.');
     const {data,error}=await client.functions.invoke('monitoria-ai',{body:{channel,transcript,consent:true}});
     if(error)throw Error(await geminiFailure(error,data));
     if(!data?.ok||!data.analysis)throw Error(data?.error||'Análise não disponibilizada');
     lastAnalysis=data.analysis;lastSavedReview=null;reviewRequestId=null;render(lastAnalysis);
     $('monSave').disabled=false;
     if(lastAnalysis.criticalFlag){
       try{await saveReview()}
       catch(e){status('URGENTE: possível falha crítica identificada, mas o alerta NÃO foi registrado: '+String(e.message||e));}
     }else status('Avaliação sugerida pronta. Registre-a para entrar nos relatórios e revisão da Qualidade.');
   }catch(e){status('Falha na análise: '+String(e.message||e));}
   finally{button.disabled=false}
 }
 function init(){
   if(!$('monTranscript'))return;
   const recordingParams=new URL(location.href).searchParams;
   const linkedPdf=recordingParams.get('monitoria_pdf');
   if(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(linkedPdf||'')){
     const button=document.createElement('button');button.type='button';button.className='s';button.textContent='Baixar PDF vinculado ao relatório';button.dataset.monDeeplink='true';
     $('monSupportCandidates').before(button);
     button.onclick=async()=>{button.disabled=true;try{const session=await window.tmAuth?.getSession?.();if(!session?.access_token)throw Error('Faça login na Central.');const res=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:'reviews',kind:'chatPdf',reviewId:linkedPdf}),{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(35000)});if(!res.ok){const data=await res.json().catch(()=>({}));throw Error(data.error||'PDF indisponível');}const blob=await res.blob();if(blob.type!=='application/pdf'||!blob.size)throw Error('PDF inválido');const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='Arquem_monitoria_'+linkedPdf+'.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);status('PDF vinculado recuperado.');}catch(e){status(String(e.message||e));}finally{button.disabled=false;}};
     window.addEventListener('load',()=>window.showTab?.('monitoria'),{once:true});
   }
   const linkedId=recordingParams.get('monitoria_voice'),linkedKind=recordingParams.get('kind'),linkedReview=recordingParams.get('review');
   if(/^\d{1,14}$/.test(linkedId||'')&&['inbound','outbound'].includes(linkedKind||'')){
     const linkButton=document.createElement('button');linkButton.type='button';linkButton.className='s';
     linkButton.textContent='Ouvir ligação do relatório #'+linkedId;linkButton.dataset.monDeeplink='true';
     $('monSupportCandidates').before(linkButton);
     linkButton.onclick=async()=>{try{await openProtectedRecording({id:linkedId,kind:linkedKind,reviewId:linkedReview});$('monReviewWorkspace').open=true;$('monUnifiedAudio')?.scrollIntoView({behavior:'smooth'});}catch(e){status(e.message);}};
     window.addEventListener('load',()=>window.showTab?.('monitoria'),{once:true});
   }
   const selectionReady=import('./monitoria-selection.js').then(({mountSelection})=>mountSelection($('monSupportCandidates'),async({channel:next,name,sample})=>{
     resetSelectedEvidence();
     channel=next;$('monChannel').value=next;
     $('monCollaborator').value=name||'';$('monSector').value='Suporte';
     $('monReviewWorkspace').open=true;
     if($('monPackageCollaborator'))$('monPackageCollaborator').value=name||'';
     let recording=null;
     if(next==='chat'){
       $('monTicketId').value=sample.ticketId;
       if(!(await loadChat()))throw Error('Não foi possível carregar o chat selecionado');
     }else recording=await openProtectedRecording({id:sample.id,kind:sample.kind,inline:true});
     document.dispatchEvent(new Event('monitoria-workspace-update'));
     if(next==='chat')$('monUnifiedTranscript')?.setAttribute('open','');
     manualButton.click();
     if(next==='voice')return recording;
     $('monSourceId').scrollIntoView({behavior:'smooth',block:'center'});
   })).catch(e=>status('Seleção de atendimentos: '+e.message));

   const manualArea=document.createElement('section');manualArea.hidden=true;
   const manualButton=document.createElement('button');manualButton.type='button';manualButton.className='s';manualButton.textContent='Abrir ficha manual — modelo da planilha';
   $('monRun').after(manualArea);
   $('monSupportCandidates').before(manualButton);
   manualButton.style.cssText='display:block;margin:14px 0;padding:14px 20px;background:#2457d6;color:white;border:0;border-radius:8px;font-weight:700';
   manualButton.onclick=async()=>{
     try{
       const session=await window.tmAuth?.getSession?.();
       if(!session?.access_token)throw Error('Entre com o usuário autorizado da Qualidade.');
       const {mountManual}=await import('./monitoria-manual.js');
       $('monReviewWorkspace').open=true;
       manualArea.hidden=false;manualButton.hidden=true;
       document.dispatchEvent(new Event('monitoria-workspace-update'));
       mountManual(manualArea,channel,analysis=>{
         lastAnalysis=analysis;lastSavedReview=null;reviewRequestId=null;
         $('monComparison').style.display='none'; $('monExportReview').disabled=false; if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=false; $('monSave').disabled=false;
         status('Ficha manual atualizada: '+Number(analysis.scoreSuggestion).toLocaleString('pt-BR')+'/100. Registre para revisão da Qualidade.');
       });
       
     }catch(e){status('Monitoria manual: '+String(e.message||e));}
   };
   const clearManual=()=>{
     manualArea.hidden=true;manualButton.hidden=false;manualArea.replaceChildren();$('monComparison').style.display='none';lastAnalysis=null;lastSavedReview=null;reviewRequestId=null;
     $('monSave').disabled=true;$('monExportReview').disabled=true;
     if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=true;
     $('monResults').replaceChildren();
   };
   document.addEventListener('monitoria-evidence-reset',clearManual);
   for(const id of ['monChannel']){
     $(id)?.addEventListener('change',clearManual);
   }
   $('monRun').addEventListener('click',()=>{manualArea.hidden=true;manualArea.replaceChildren();$('monComparison').style.display='grid';});

   $('monChannel').addEventListener('change',e=>{
      channel=e.target.value==='voice'?'voice':'chat';
      status(channel==='voice'?'Consulte uma ligação na Zenvia e forneça a transcrição para análise.':'Consulte o chamado Movidesk ou cole o histórico do chat.');
   });
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   $('monFrom').value=today;$('monTo').value=today;
   $('monMonitoredAt').value=today;
   $('monReportTo').value=today;$('monReportFrom').value=today.slice(0,7)+'-01';
   window.monitoriaRefreshAlerts=refreshAlerts;
   setInterval(()=>{if(!document.hidden&&window.tmAuth)refreshAlerts()},15000);
   refreshAlerts();
   $('monFindSupport')?.addEventListener('click',findSupportCandidates);
   $('monSupportSelect')?.addEventListener('change',e=>{
     const i=Number(e.target.value);if(Number.isInteger(i)&&i>=0&&i<supportPeople.length)showSupportPerson(i);
   });
   $('monSupportDraw')?.addEventListener('click',()=>{
     if(!supportPeople.length)return;
     const random=new Uint32Array(1);crypto.getRandomValues(random);
     const selected=Number($('monSupportSelect').value);
     let index=random[0]%supportPeople.length;
     if(supportPeople.length>1&&index===selected)index=(index+1)%supportPeople.length;
     showSupportPerson(index);
     status('Colaborador sorteado: '+supportPeople[index].name+'. Confira chat e voz antes da avaliação.');
   });
   $('monSearchCalls')?.addEventListener('click',listCalls);
   $('monLoadChat')?.addEventListener('click',()=>loadChat());
   $('monTranscribe')?.addEventListener('click',transcribe);
   $('monTranscript')?.addEventListener('input',()=>refreshEvidenceViewer());
   $('monEvidenceSync')?.addEventListener('click',()=>refreshEvidenceViewer());
   $('monRun').addEventListener('click',analyse);
   $('monSave').addEventListener('click',async()=>{try{await saveReview()}catch(e){status('Registro: '+String(e.message||e))}});
   $('monReportReload').addEventListener('click',refreshReports);
   $('monExcel').addEventListener('click',exportExcel);
   $('monRefreshAlerts').addEventListener('click',refreshAlerts);
   $('monSaveRoute').addEventListener('click',saveRoute);
   $('monReloadRoutes').addEventListener('click',loadRoutes);
   $('monExportChat').addEventListener('click',()=>download('chat_monitoria.txt',$('monTranscript').value,'text/plain;charset=utf-8'));
   const pdfButton=document.createElement('button');pdfButton.id='monChatPdfExport';pdfButton.type='button';pdfButton.className='s';pdfButton.textContent='Baixar evidência do chat em PDF';
   $('monExportChat').after(pdfButton);
   pdfButton.onclick=()=>{try{const {doc,ticket}=buildChatPdf(lastSavedReview);doc.save('Arquem_chat_'+ticket+'.pdf');status('PDF do extrato gerado. Confira a cobertura das interações.');}catch(e){status('PDF do chat: '+String(e.message||e));}};
   const attachButton=document.createElement('button');attachButton.id='monChatPdfAttach';attachButton.type='button';attachButton.className='s';attachButton.textContent='Vincular PDF à monitoria registrada';
   pdfButton.after(attachButton);
   attachButton.onclick=async()=>{attachButton.disabled=true;try{if(!lastSavedReview)throw Error('Salve a monitoria antes de vincular o PDF.');await attachChatPdf(lastSavedReview);status('PDF vinculado à monitoria.');}catch(e){status('Vínculo do PDF: '+String(e.message||e));}finally{attachButton.disabled=false;}};

   $('monExportReview').addEventListener('click',()=>{if(lastAnalysis)download('avaliacao_monitoria.json',JSON.stringify(lastAnalysis,null,2),'application/json')});
   $('monExportOfficialExcel')?.addEventListener('click',async()=>{
     try{
       if(!lastAnalysis)throw Error('Primeiro avalie o atendimento');
       const filename=await window.monitoriaOfficialExcel?.({
         analysis:lastAnalysis,
         channel,
         collaborator:$('monCollaborator').value.trim(),
         reviewer:$('monReviewer').value.trim(),
         sourceId:$('monSourceId').value.trim(),
         monitoredAt:$('monMonitoredAt').value,
         transcript:$('monTranscript').value
       });
       if(!filename)throw Error('Exportador do modelo oficial não carregado');
       status('Planilha '+filename+' gerada com nota provisória, descontos, fatores críticos e atendimento para revisão da Qualidade.');
     }catch(e){status('Exportação do formulário: '+String(e.message||e))}
   });
   $('monResults').textContent='Selecione um canal e informe a conversa para iniciar.';
   Promise.all([selectionReady,import('./monitoria-unified-layout.js')]).then(([, {arrangeMonitoria}])=>{
     if(!$('monSelectionControls'))throw Error('Seleção indisponível; os controles originais foram preservados.');
     arrangeMonitoria($('t-monitoria'),manualArea,manualButton);
   }).catch(e=>status('Organização da tela: '+e.message));

 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
 else init();
})();
