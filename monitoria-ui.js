/* Mini Central de Monitoria — fluxo assistido, sem envio automático ou persistência de mídia. */
(()=>{
 const $=id=>document.getElementById(id);
 let localAudioUrl='',selectedAudio=null,lastAnalysis=null,channel='chat',lastSavedReview=null,reviewRequestId=null,reports=[],alerts=[],polling=false;
 let sourceEvidenceKind='manual', evidenceGeneration=0, originalChat=null, savedChatIdentity=null, selectedRecording=null;
 const status=(msg)=>{if($('monStatus'))$('monStatus').textContent=msg};
 function saveNotice(message,kind='status'){
   let notice=$('monSaveNotice');
   if(!notice){
     notice=document.createElement('div');notice.id='monSaveNotice';
     $('monSave').after(notice);
   }
   notice.hidden=!message;
   notice.setAttribute('role',kind==='error'?'alert':'status');
   notice.setAttribute('aria-live',kind==='error'?'assertive':'polite');
   const colors=kind==='error'?['#fff1f2','#9f1239','#fda4af']:kind==='success'?['#ecfdf5','#065f46','#6ee7b7']:['#eff6ff','#1e40af','#93c5fd'];
   notice.style.cssText='margin:12px 0;padding:14px 16px;border:1px solid '+colors[2]+';border-radius:8px;background:'+colors[0]+';color:'+colors[1]+';font-weight:600';
   notice.textContent=message;
 }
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
 async function openProtectedRecording({id,kind,reviewId,inline=false,preparedMedia=null}){
   document.dispatchEvent(new Event('monitoria-evidence-reset'));
   const generation=evidenceGeneration;
   if(!/^\d{1,14}$/.test(String(id))||!['outbound','inbound'].includes(kind))
      throw Error('Referência inválida de gravação');
   const media=preparedMedia||await api({action:'audio',playback:'direct',kind,id,...(reviewId?{reviewId}:{})},{binary:true});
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
   lastAnalysis=null;lastSavedReview=null;reviewRequestId=null;saveNotice('');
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
 let callSearchPage=0,callSearchKey='',callSearchLoaded=0,callSearchBusy=false;
 async function listCalls({append=false}={}){
   const startDate=$('monFrom').value,endDate=$('monTo').value;
   const collaborator=$('monCollaborator').value.trim();
   const key=JSON.stringify([startDate,endDate,collaborator]);
   const list=$('monCalls'),searchButton=$('monSearchCalls');
   if(!list||callSearchBusy)return;
   if(!append||key!==callSearchKey){
     callSearchPage=0;callSearchLoaded=0;callSearchKey=key;
     list.replaceChildren();
   }
   if(callSearchPage>=20){
     status('Limite de 20 páginas atingido. Reduza o período para consultar mais ligações.');
     return;
   }
   callSearchPage++;
   callSearchBusy=true;
   if(searchButton)searchButton.disabled=true;
   list.querySelector('[data-call-pagination]')?.remove();
   const loading=document.createElement('p');
   loading.setAttribute('role','status');
   loading.textContent='Consultando a Zenvia…';
   list.appendChild(loading);
   status('Consultando ligações na Zenvia'+(collaborator?' para '+collaborator:'')+'…');
   try{
     const params={action:'calls',from:startDate,to:endDate,limit:100,page:callSearchPage};
     if(collaborator)params.collaborator=collaborator;
     const data=await api(params);
     loading.remove();
     const calls=Array.isArray(data.calls)?data.calls:[];
     if(!calls.length){
       const empty=document.createElement('p');
       empty.setAttribute('role','status');
       empty.textContent=data.reason||
         (callSearchLoaded?'Não há mais ligações neste período.':'Nenhuma chamada localizada para este colaborador e período.');
       list.appendChild(empty);
     }else{
       for(const call of calls){
         const row=document.createElement('div');
         row.style.cssText='border:1px solid #dae2ee;border-radius:8px;padding:10px;margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap';
         const description=document.createElement('span');
         const operator=call.operatorName?' · Operador: '+call.operatorName:(collaborator?' · Colaborador: '+collaborator:'');
         description.textContent='#'+call.id+' · '+call.direction+' · '+call.started+' · '+call.status+' · '+call.durationSeconds+'s'+operator;
         const button=document.createElement('button');
         button.type='button';button.className='s';
         button.textContent='Ouvir / vincular ao formulário';
         button.title=call.recordingAvailable?'Abrir a gravação e preencher os dados da monitoria':'Consultar a gravação e preencher os dados da monitoria';
         button.addEventListener('click',async()=>{
           button.disabled=true;status('Recuperando gravação autenticada da Zenvia…');
           try{
             await openProtectedRecording({id:call.id,kind:call.kind});
             button.textContent='Ligação vinculada ao formulário';
             status('Ligação #'+call.id+' carregada. O ID, o canal de voz e o tipo da chamada foram preenchidos no formulário. Confira o colaborador antes de registrar.');
           }catch(e){status('Falha ao carregar gravação: '+String(e.message||e));}
           finally{button.disabled=false;}
         });
         row.append(description,button);list.appendChild(row);
       }
       callSearchLoaded+=calls.length;
     }
     if(data.partial&&callSearchPage<20){
       const more=document.createElement('button');
       more.type='button';more.className='s';
       more.dataset.callPagination='true';
       more.textContent='Carregar próximas ligações';
       more.addEventListener('click',()=>listCalls({append:true}));
       list.appendChild(more);
     }else if(data.partial){
       const limit=document.createElement('p');
       limit.textContent='Limite de consulta atingido. Reduza o período para continuar.';
       list.appendChild(limit);
     }
     status(callSearchLoaded+' ligações consultadas'+(collaborator?' para '+collaborator:'')+'.');
   }catch(e){
     loading.remove();
     const message=document.createElement('p');
     message.setAttribute('role','alert');
     message.textContent='Não foi possível consultar as ligações: '+String(e.message||e);
     list.appendChild(message);
     status(message.textContent);
   }finally{
     callSearchBusy=false;
     if(searchButton)searchButton.disabled=false;
   }
 }
 let chatPresentationVersion=0;
 async function refreshChatPresentation(){
   const root=$('monChatPresentation');if(!root)return;
   const version=++chatPresentationVersion,view=originalChat;
   if(!view){root.replaceChildren();root.hidden=true;return;}
   try{const {mountChatView}=await import('./monitoria-chat-view.js?v=20261203-split-monitoria-r2');if(version!==chatPresentationVersion||view!==originalChat)return;mountChatView(root,view);}
   catch(e){if(version!==chatPresentationVersion)return;root.hidden=false;root.textContent='Visualização em balões indisponível. Consulte o texto original abaixo.';}
 }
 function previewChat({name,sample,trigger,onEvaluate}){
   const ticketId=String(sample?.ticketId||'');
   if(!/^\d{1,12}$/.test(ticketId))throw Error('Chamado inválido.');
   // Read-only preview deliberately does not call loadChat or resetSelectedEvidence.
   const dialog=document.createElement('dialog');
   dialog.setAttribute('aria-label','Visualização do chat '+ticketId);
   dialog.style.cssText='width:min(980px,94vw);max-width:94vw;max-height:90vh;padding:0;border:1px solid #a7b8cb;border-radius:12px;background:#f5f7fa;color:#24354b;box-shadow:0 18px 70px #0005;overflow:auto';
   const header=document.createElement('header');header.style.cssText='position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:14px 18px;background:#17334f;color:#fff;';
   const heading=document.createElement('strong');heading.textContent='Visualizar chat #'+ticketId+(name?' · '+name:'');heading.style.flex='1';
   const close=document.createElement('button');close.type='button';close.textContent='Fechar ✕';close.style.cssText='background:#fff;color:#17334f;padding:8px 12px;border:0;border-radius:6px;cursor:pointer;';
   const body=document.createElement('div');body.style.cssText='padding:14px;';
   const notice=document.createElement('p');notice.textContent='Carregando interações do Movidesk…';notice.setAttribute('role','status');
   const root=document.createElement('div');root.hidden=true;
   const evaluate=document.createElement('button');evaluate.type='button';evaluate.textContent='Avaliar este chat';evaluate.className='s';evaluate.style.cssText='background:#fff;color:#17334f;padding:8px 12px;border:0;border-radius:6px;cursor:pointer;font-weight:700';
   evaluate.hidden=typeof onEvaluate!=='function';
   evaluate.onclick=()=>{dialog.close();void onEvaluate();};
   header.append(heading,evaluate,close);body.append(notice,root);dialog.append(header,body);document.body.append(dialog);
   const controller=new AbortController();
   close.onclick=()=>dialog.close();
   dialog.addEventListener('close',()=>{controller.abort();dialog.remove();if(trigger?.isConnected)trigger.focus();},{once:true});
   try{dialog.showModal();close.focus();}catch(e){controller.abort();dialog.remove();throw e;}
   void (async()=>{
    try{
     const session=await window.tmAuth?.getSession?.();
     if(!session?.access_token)throw Error('Faça login como administrador autorizado.');
     if(controller.signal.aborted)return;
     const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(35000)]);
     const res=await fetch('/api/ticket-manager?monitoria=movidesk&'+new URLSearchParams({ticketId}),{headers:{Authorization:'Bearer '+session.access_token},credentials:'same-origin',cache:'no-store',signal});
     const data=await res.json().catch(()=>({}));
     if(!res.ok||!data?.ok)throw Error(data.error||'Histórico indisponível');
     if(!Array.isArray(data.messages)||!data.messages.length)throw Error('Este chamado não retornou interações textuais.');
     const {mountChatView}=await import('./monitoria-chat-view.js?v=20261203-split-monitoria-r2');
     if(controller.signal.aborted||!dialog.isConnected)return;
     mountChatView(root,{ticket:ticketId,subject:String(data.subject||''),messages:data.messages});
     notice.textContent='Somente leitura. Nenhuma monitoria será alterada. Extrato do Movidesk: a conversa integral não foi confirmada.';
    }catch(e){if(!controller.signal.aborted&&dialog.isConnected)notice.textContent='Não foi possível visualizar: '+String(e.message||e);}
   })();
 }
 function resetChatCoverage(){
   sourceEvidenceKind='manual';originalChat=null;savedChatIdentity=null;refreshChatPresentation();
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
     originalChat=Object.freeze({ticket:ticketId,subject:String(data.subject||''),messages:Object.freeze(data.messages.map(m=>Object.freeze({...m}))),transcript:lines.join('\n'),details:$('monChatEvidenceDetails').textContent});
     refreshChatPresentation();
     $('monTranscript').value=originalChat.transcript;
     $('monChannel').value='chat';channel='chat';
     $('monSourceId').value=ticketId;
     lastAnalysis=null;$('monExportReview').disabled=true;if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=true;
     if(near){near.textContent=data.messages.length+' interações carregadas do '+(data.syncedFallback?'banco sincronizado':'Movidesk')+'. Confira a cobertura antes de avaliar.';near.style.color='#17603a'}
     status(data.messages.length+' interações do chamado #'+ticketId+' recuperadas do Movidesk. '+data.warning);
     document.dispatchEvent(new Event('monitoria-workspace-update'));
     $('monUnifiedTranscript')?.setAttribute('open','');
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
 async function buildChatPdf(reviewId){
     if(channel!=='chat'||sourceEvidenceKind!=='movidesk_ticket_actions_unverified')throw Error('Carregue primeiro as interações do chamado Movidesk.');
     const ticket=$('monSourceId').value.trim(),transcript=originalChat?.transcript||'';
     if(originalChat?.ticket!==ticket)throw Error('Recarregue o extrato original do chamado.');
     if(reviewId&&(!savedChatIdentity||savedChatIdentity.id!==reviewId||savedChatIdentity.ticket!==ticket||savedChatIdentity.original!==originalChat||savedChatIdentity.collaborator!==$('monCollaborator').value.trim()))throw Error('O atendimento não corresponde à monitoria registrada.');
     if(!/^\d{1,12}$/.test(ticket)||ticket!==$('monTicketId').value.trim()||!transcript)throw Error('Confira o chamado e as interações vinculadas.');
     const view=originalChat,gen=evidenceGeneration;
     const {makeChatPdf}=await import('./monitoria-chat-pdf.js?v=20261203-split-monitoria-r2');
     if(view!==originalChat||gen!==evidenceGeneration)throw Error('O atendimento mudou durante a exportação.');
     const doc=makeChatPdf({ticket,subject:view.subject,collaborator:$('monCollaborator').value.trim(),reviewer:$('monReviewer').value.trim(),date:$('monMonitoredAt').value,reviewId,messages:view.messages,details:view.details});
     return {doc,ticket};
 }
 async function attachChatPdf(reviewId){
   const {doc,ticket}=await buildChatPdf(reviewId);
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
   if(attachEvidence)await buildChatPdf(null); // Validate evidence before registering the review.
   reviewRequestId=reviewRequestId||crypto.randomUUID();
   const result=await reviewsApi(null,{
      action:'submit',requestId:reviewRequestId,consent:true,channel,...values,analysis:lastAnalysis,
      evidenceScope:lastAnalysis.source==='manual'?'manual':channel==='chat'?sourceEvidenceKind:'voice_transcript',
      evidenceAcknowledged:sourceEvidenceKind==='movidesk_ticket_actions_unverified'?$('monChatCoverageAck').checked:true
   });
   const savedId=result.review?.id;
   if(!savedId)throw Error('O salvamento não foi confirmado. Confira o histórico antes de tentar novamente.');
   saveNotice('✓ Monitoria gravada com sucesso! Aguarda validação da Qualidade.','success');
   document.dispatchEvent(new Event('monitoria-reviews-changed'));
   if(savedGeneration!==evidenceGeneration||savedAnalysis!==lastAnalysis||channel!==savedAnalysis.channel||$('monSourceId').value.trim()!==values.sourceId||$('monCollaborator').value.trim()!==values.collaborator||$('monTranscript').value!==savedTranscript){
    saveNotice('Monitoria gravada com sucesso, mas a ficha mudou durante o salvamento. Confira o histórico antes de continuar.','success');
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
    try{await attachChatPdf(savedId);saveNotice('✓ Monitoria gravada com sucesso! PDF do chat vinculado. Aguarda validação da Qualidade.','success');status('Monitoria registrada e PDF do chat vinculado com sucesso.');}
    catch(e){saveNotice('Monitoria gravada com sucesso, mas o PDF do chat não foi confirmado. Use Vincular PDF à monitoria registrada para tentar novamente.','success');status('Monitoria registrada, mas o PDF não foi confirmado: '+String(e.message||e)+'. Utilize Vincular PDF à monitoria registrada para tentar novamente.');}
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
 let reportQueryVersion=0;
 async function refreshReports(){
   const queryVersion=++reportQueryVersion;
   const from=$('monReportFrom').value,to=$('monReportTo').value;
   $('monReportSummary').textContent='Consultando monitorias registradas…';
   $('monExcel').disabled=true;
   try{
    const data=await reviewsApi({kind:'reviews',from,to});
    if(queryVersion!==reportQueryVersion)return;
    const selectedChannel=$('monReportChannel').value;
    reports=(data.reviews||[]).filter(r=>selectedChannel==='all'||r.channel===selectedChannel);
    $('monReportSummary').textContent=reports.length+' monitorias no período · '+reports.filter(r=>r.review_status==='approved').length+' aprovadas · '+reports.filter(r=>r.review_status==='provisional').length+' provisórias'+(data.partial?' · cobertura limitada a 1.000 registros; reduza o período':'');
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
       const {downloadReviewChatPdf}=await import('./monitoria-evidence-download.js?v=20261203-split-monitoria-r2');
       const result=await downloadReviewChatPdf(a.id);
       feedback.textContent=result.stored?'PDF vinculado recuperado.':'Extrato atual gerado do Movidesk; não é o PDF armazenado na avaliação.';
      }catch(e){feedback.textContent=String(e.message||e);}finally{pdf.disabled=false;}};
      line.append(pdf,feedback);
      const link=document.createElement('a');link.href='https://arquem.movidesk.com/Ticket/Edit/'+encodeURIComponent(a.source_id);link.target='_blank';link.rel='noopener noreferrer';link.textContent='Consultar chamado vinculado no Movidesk';line.append(link);
     }
     const remove=document.createElement('button');remove.type='button';remove.className='s';remove.textContent='Excluir';remove.style.cssText='color:#b42318;border-color:#e7b5b2;margin-left:8px';remove.setAttribute('aria-label','Excluir monitoria '+a.source_id+' de '+(a.collaborator_name||'colaborador'));
     remove.onclick=async()=>{
      if(!window.confirm('Excluir a monitoria de '+(a.collaborator_name||'colaborador')+' — atendimento #'+a.source_id+'? A avaliação e os alertas vinculados sairão do histórico ativo e dos relatórios. Uma cópia permanecerá no arquivo restrito de auditoria.'))return;
      remove.disabled=true;try{await reviewsApi(null,{action:'exclude',reviewId:a.id,confirm:true});document.dispatchEvent(new Event('monitoria-reviews-changed'));reports=reports.filter(r=>r.id!==a.id);line.remove();await refreshReports();await refreshAlerts();status('Monitoria excluída do histórico ativo e arquivada para auditoria.');}catch(e){status('Exclusão: '+String(e.message||e));window.alert('Não foi possível excluir a monitoria: '+String(e.message||e));}finally{remove.disabled=false;}
     };line.appendChild(remove);
     if(a.review_status==='approved'){
      const edit=document.createElement('button');edit.type='button';edit.className='s';edit.textContent='Editar monitoria';
      const history=document.createElement('button');history.type='button';history.className='s';history.textContent='Histórico de alterações';
      const panel=document.createElement('div');panel.hidden=true;panel.style.cssText='width:100%;padding:12px;border:1px solid #9aa9ba;border-radius:8px;display:none;';
      const show=()=>{panel.hidden=false;panel.style.display='block';panel.replaceChildren();};
      const addText=(parent,tag,value)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
      const field=(parent,label,value,max,required=false)=>{
       const l=document.createElement('label');l.style.cssText='display:block;margin:8px 0';
       addText(l,'span',label);const t=document.createElement('textarea');t.value=value||'';t.maxLength=max;t.required=required;t.rows=2;t.style.cssText='display:block;width:100%;box-sizing:border-box';l.append(t);parent.append(l);return t;
      };
      const close=()=>{panel.hidden=true;panel.style.display='none';panel.replaceChildren();};
      edit.onclick=()=>{
       show();addText(panel,'h4','Editar monitoria aprovada · nota atual '+a.score_approved);
       addText(panel,'p','O atendimento vinculado e a classificação crítica permanecem preservados. A nota será recalculada pela ficha oficial.');
       const form=document.createElement('form');panel.append(form);
       const criteria=Array.isArray(a.criteria)?a.criteria:[];
       if(!criteria.length){addText(panel,'p','Ficha indisponível. Não é possível editar com segurança.');return;}
       const partial=a.channel==='voice'?[null,null,4,7.5,7.5,5,null,7,null,null,null,null,7]:[null,null,2.5,7.5,7.5,5,null,7,3,null,null,null,7];
       const max=a.channel==='voice'?[null,7.5,7.5,12.5,12.5,10,5,10,5,5,10,5,10]:[5,5,5,12.5,12.5,10,5,10,5,5,10,5,10];
       const controls=criteria.map(c=>{
        const group=document.createElement('fieldset');group.style.cssText='margin:8px 0;padding:8px;min-width:0;';
        const i=Number(String(c.id).slice(1))-1;
        addText(group,'legend',c.id+' · desconto máximo '+max[i]);
        const label=document.createElement('label');addText(label,'span','Avaliação: ');
        const select=document.createElement('select');
        for(const [v,t] of [['conforme','Conforme'],['parcial','Parcial'],['nao_conforme','Não conforme'],['nao_verificavel','Não verificável'],['nao_aplicavel','Não aplicável']]){
         if(v==='parcial'&&partial[i]==null)continue;
         const option=document.createElement('option');option.value=v;option.textContent=t;select.append(option);
        }
        select.value=c.decision;label.append(select);group.append(label);
        const evidence=field(group,'Evidência',c.evidence,600);
        const reason=field(group,'Justificativa do critério',c.reason,450);
        form.append(group);
        return {id:c.id,i,select,evidence,reason};
       });
       const estimate=addText(form,'strong','');
       const update=()=>{
        let deductions=0;
        for(const x of controls){
         const v=x.select.value;
         const d=v==='nao_conforme'?max[x.i]:v==='parcial'?partial[x.i]:0;
         deductions+=Number(d||0);x.evidence.required=d>0;
        }
        const changed=controls.some(x=>criteria.find(c=>c.id===x.id)?.decision!==x.select.value);
        estimate.textContent='Nova nota calculada: '+(a.critical_confirmed?0:changed?Math.max(0,100-deductions):a.score_approved)+' / 100';
       };
       for(const x of controls)x.select.onchange=update;update();
       const notes=field(form,'Observação da Qualidade',a.reviewer_notes,1800);
       const why=field(form,'Motivo obrigatório da alteração','',1800,true);
       const save=document.createElement('button');save.type='submit';save.className='s';save.textContent='Salvar alterações';
       const cancel=document.createElement('button');cancel.type='button';cancel.className='s';cancel.textContent='Cancelar';cancel.onclick=close;
       const feedback=addText(form,'p','');feedback.setAttribute('role','status');form.append(save,cancel);
       form.onsubmit=async event=>{
        event.preventDefault();if(!why.value.trim()){feedback.textContent='Informe o motivo da alteração.';return;}
        if(!window.confirm('Confirmar a atualização desta monitoria aprovada? A versão anterior será preservada.'))return;
        save.disabled=true;cancel.disabled=true;
        try{
         const result=await reviewsApi(null,{action:'revise',reviewId:a.id,expectedApprovedAt:a.approved_at,reason:why.value,notes:notes.value,criteria:controls.map(x=>({id:x.id,decision:x.select.value,evidence:x.evidence.value,reason:x.reason.value}))});
         if(result?.ok!==true||result.reviewId!==a.id)throw Error('Atualização não confirmada.');
         document.dispatchEvent(new Event('monitoria-reviews-changed'));await refreshReports();status('Monitoria atualizada com sucesso! Nota: '+result.scoreApproved);window.alert('Monitoria atualizada com sucesso!');
        }catch(e){feedback.textContent='Não foi possível atualizar: '+String(e.message||e);}finally{save.disabled=false;cancel.disabled=false;}
       };
      };
      history.onclick=async()=>{
       show();addText(panel,'h4','Histórico de alterações');history.disabled=true;
       try{
        const result=await reviewsApi({kind:'revisions',reviewId:a.id});
        if(!panel.isConnected||panel.hidden)return;
        const rows=result.revisions||[];
        if(!rows.length)addText(panel,'p','Nenhuma alteração registrada.');
        for(const h of rows){
         const section=document.createElement('details');addText(section,'summary',new Date(h.revised_at).toLocaleString('pt-BR')+' · nota '+h.previous_review?.score_approved+' → '+h.revised_review?.score_approved);
         addText(section,'p','Responsável (ID): '+h.actor_id);addText(section,'p','Justificativa: '+h.reason);
         const before=addText(section,'pre',JSON.stringify(h.previous_review,null,2));before.style.whiteSpace='pre-wrap';
         const after=addText(section,'pre',JSON.stringify(h.revised_review,null,2));after.style.whiteSpace='pre-wrap';panel.append(section);
        }
       }catch(e){addText(panel,'p','Histórico indisponível: '+String(e.message||e));}finally{history.disabled=false;}
       const cancel=document.createElement('button');cancel.type='button';cancel.className='s';cancel.textContent='Fechar';cancel.onclick=close;panel.append(cancel);
      };
      line.append(edit,history,panel);
     }
     if(a.review_status==='provisional'){
      const b=document.createElement('button');b.type='button';b.className='s';b.textContent='Validar monitoria';
      b.onclick=async()=>{
       const confirms=a.critical_suspected?window.confirm('A Qualidade confirma a falha crítica? Se confirmar, a nota aprovada será zero.') : false;
       const raw=confirms?'0':window.prompt('Nota final aprovada (0 a 100):',String(a.score_suggested));
       if(raw===null)return;
       const score=Number(raw);if(!Number.isFinite(score)||score<0||score>100){status('Nota inválida');return}
       const notes=window.prompt('Observação da Qualidade:', '')||'';
       try{await reviewsApi(null,{action:'approve',reviewId:a.id,confirmCritical:confirms,score,notes});document.dispatchEvent(new Event('monitoria-reviews-changed'));await refreshReports();await refreshAlerts()}
       catch(e){status('Aprovação: '+String(e.message||e))}
      };line.appendChild(b);
     }
     table.appendChild(line);
    }
    status('Relatórios atualizados. Notas provisórias e aprovadas permanecem identificadas.');
   }catch(e){if(queryVersion!==reportQueryVersion)return;$('monReportSummary').textContent='Não foi possível consultar as monitorias: '+String(e.message||e)+'. Tente Consultar monitorias novamente.';status('Relatórios: '+String(e.message||e));}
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
   add('Notas por Atendimento',[['Data da monitoria','Colaborador','Setor','Canal','ID atendimento','Monitor responsável','Tipo gravação','Fonte evidência','Cobertura reconhecida','Nota inicial','Nota aprovada','Status','Crítica suspeita','Crítica confirmada','Versão normas','Observação Qualidade','Alerta interno','Gestor vinculado','Hora alerta','Ciência do gestor','Feedback gestor'],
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
 function init(){
   if(!$('monTranscript'))return;
   const recordingParams=new URL(location.href).searchParams;
   const linkedPdf=recordingParams.get('monitoria_pdf');
   if(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(linkedPdf||'')){
     const button=document.createElement('button');button.type='button';button.className='s';button.textContent='Baixar PDF vinculado ao relatório';button.dataset.monDeeplink='true';
     $('monSupportCandidates').before(button);
     button.onclick=async()=>{button.disabled=true;try{const {downloadReviewChatPdf}=await import('./monitoria-evidence-download.js?v=20261203-split-monitoria-r2');const result=await downloadReviewChatPdf(linkedPdf);status(result.stored?'PDF vinculado recuperado.':'Extrato atual gerado do Movidesk; não é o PDF armazenado na avaliação.');}catch(e){status(String(e.message||e));}finally{button.disabled=false;}};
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
   async function openSampleForEvaluation({channel:next,name,sample,preparedMedia}){
     resetSelectedEvidence();
     channel=next;$('monChannel').value=next;
     $('monCollaborator').value=name||'';$('monSector').value='Suporte';
     $('monReviewWorkspace').open=true;
     if($('monPackageCollaborator'))$('monPackageCollaborator').value=name||'';
     let recording=null;
     if(next==='chat'){
       $('monTicketId').value=sample.ticketId;
       if(!(await loadChat()))throw Error('Não foi possível carregar o chat selecionado');
     }else { $('monSelectionAudio')?.pause();recording=await openProtectedRecording({id:sample.id,kind:sample.kind,inline:false,preparedMedia}); }
     document.dispatchEvent(new Event('monitoria-workspace-update'));
     if(next==='chat')$('monUnifiedTranscript')?.setAttribute('open','');
     await openManualForm();
     const workspace=$('monUnifiedWorkspace');
     if(workspace){workspace.hidden=false;workspace.scrollIntoView({behavior:'smooth',block:'start'});}
     else manualArea.scrollIntoView({behavior:'smooth',block:'start'});
     if(next==='voice')return recording;
   }
   const selectionReady=import('./monitoria-selection.js?v=20261203-split-monitoria-r2').then(({mountSelection})=>mountSelection($('monSupportCandidates'),openSampleForEvaluation,({name,sample,trigger})=>previewChat({name,sample,trigger,onEvaluate:async()=>{
     trigger.disabled=true;
     try{await openSampleForEvaluation({channel:'chat',name,sample});}
     catch(e){status('Avaliação: '+String(e.message||e));window.alert('Não foi possível abrir a avaliação: '+String(e.message||e));}
     finally{trigger.disabled=false;}
   }}))).catch(e=>status('Seleção de atendimentos: '+e.message));

   const manualArea=document.createElement('section');manualArea.id='monManualFormArea';manualArea.hidden=true;
   const manualButton=document.createElement('button');manualButton.type='button';manualButton.className='s';manualButton.textContent='Abrir ficha manual — modelo da planilha';
   $('monSave').before(manualArea);
   $('monSupportCandidates').before(manualButton);
   manualButton.style.cssText='display:block;margin:14px 0;padding:14px 20px;background:#2457d6;color:white;border:0;border-radius:8px;font-weight:700';
   let manualMountVersion=0;
   const formNotice=document.createElement('p');formNotice.id='monManualFormNotice';formNotice.setAttribute('role','status');formNotice.hidden=true;manualButton.after(formNotice);
   async function openManualForm(){
     const version=++manualMountVersion,selectedChannel=channel;
     manualButton.disabled=true;manualButton.hidden=false;
     formNotice.hidden=false;formNotice.textContent='Carregando formulário de avaliação…';
     document.dispatchEvent(new Event('monitoria-workspace-update'));
     try{
       const session=await window.tmAuth?.getSession?.();
       if(!session?.access_token)throw Error('Entre com o usuário autorizado da Qualidade.');
       const {mountManual}=await import('./monitoria-manual.js?v=20261203-split-monitoria-r2');
       if(version!==manualMountVersion||channel!==selectedChannel)throw Error('Atendimento alterado. Abra a ficha novamente.');
       $('monReviewWorkspace').open=true;
       mountManual(manualArea,selectedChannel,analysis=>{
         lastAnalysis=analysis;lastSavedReview=null;reviewRequestId=null;saveNotice('');
         $('monComparison').style.display='none'; $('monExportReview').disabled=false; if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=false; $('monSave').disabled=false;
         status('Ficha manual atualizada: '+Number(analysis.scoreSuggestion).toLocaleString('pt-BR')+'/100. Registre para revisão da Qualidade.');
       });
       manualArea.hidden=false;manualButton.hidden=true;formNotice.hidden=true;
       document.dispatchEvent(new Event('monitoria-workspace-update'));
     }catch(e){
       if(version===manualMountVersion){manualArea.hidden=true;manualArea.replaceChildren();manualButton.hidden=false;formNotice.hidden=false;formNotice.textContent='Não foi possível abrir o formulário: '+String(e.message||e)+'. Clique em Abrir ficha de avaliação para tentar novamente.';status(formNotice.textContent);document.dispatchEvent(new Event('monitoria-workspace-update'));}
       throw e;
     }finally{if(version===manualMountVersion)manualButton.disabled=false;}
   }
   manualButton.onclick=async()=>{try{await openManualForm();$('monUnifiedWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'});}catch(e){window.alert(String(e.message||e));}};
   const clearManual=()=>{
     manualMountVersion++;manualButton.disabled=false;formNotice.hidden=true;
     manualArea.hidden=true;manualButton.hidden=false;manualArea.replaceChildren();$('monComparison').style.display='none';lastAnalysis=null;lastSavedReview=null;reviewRequestId=null;saveNotice('');
     $('monSave').disabled=true;$('monExportReview').disabled=true;
     if($('monExportOfficialExcel'))$('monExportOfficialExcel').disabled=true;
     $('monResults').replaceChildren();
   };
   document.addEventListener('monitoria-evidence-reset',clearManual);
   for(const id of ['monChannel']){
     $(id)?.addEventListener('change',clearManual);
   }


   $('monChannel').addEventListener('change',e=>{
      channel=e.target.value==='voice'?'voice':'chat';
      status(channel==='voice'?'Consulte uma ligação na Zenvia e forneça a transcrição para análise.':'Consulte o chamado Movidesk ou cole o histórico do chat.');
   });
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   $('monFrom').value=today;$('monTo').value=today;
   $('monMonitoredAt').value=today;
   $('monReportTo').value=today;$('monReportFrom').value=today.slice(0,7)+'-01';$('monReportStatus').value='all';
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
   $('monLoadChat')?.addEventListener('click',async()=>{try{if(await loadChat()){await openManualForm();$('monUnifiedWorkspace')?.scrollIntoView({behavior:'smooth',block:'start'});}}catch(e){window.alert(String(e.message||e));}});

   $('monTranscript')?.addEventListener('input',()=>refreshEvidenceViewer());
   $('monEvidenceSync')?.addEventListener('click',()=>refreshEvidenceViewer());

   let savingReview=false;
   $('monSave').addEventListener('click',async()=>{
     if(savingReview)return;
     savingReview=true;$('monSave').disabled=true;
     saveNotice('Salvando monitoria…');
     try{await saveReview();}
     catch(e){
       let message=String(e.message||e);
       message=message.replace(/Critério sem evidência: (R\d+)/g,(_,id)=>{
         const criterion=lastAnalysis?.criteria?.find(c=>c.id===id);
         return criterion?'Preencha a evidência do critério '+criterion.code+' — '+criterion.name:'Preencha a evidência do critério '+id;
       });
       saveNotice('Não foi possível gravar a monitoria. '+message,'error');
       status('Registro: '+message);
     }finally{savingReview=false;$('monSave').disabled=!!lastSavedReview||!lastAnalysis;}
   });
   $('monReportReload').addEventListener('click',refreshReports);
   $('monReportChannel').addEventListener('change',refreshReports);
   $('monExcel').addEventListener('click',exportExcel);
   $('monRefreshAlerts').addEventListener('click',refreshAlerts);
   $('monSaveRoute').addEventListener('click',saveRoute);
   $('monReloadRoutes').addEventListener('click',loadRoutes);
   $('monExportChat').addEventListener('click',()=>download('chat_monitoria.txt',$('monTranscript').value,'text/plain;charset=utf-8'));
   const pdfButton=document.createElement('button');pdfButton.id='monChatPdfExport';pdfButton.type='button';pdfButton.className='s';pdfButton.textContent='Baixar evidência do chat em PDF';
   $('monExportChat').after(pdfButton);
   pdfButton.onclick=async()=>{try{const {doc,ticket}=await buildChatPdf(lastSavedReview);doc.save('Arquem_chat_'+ticket+'.pdf');status('PDF do extrato gerado. Confira a cobertura das interações.');}catch(e){status('PDF do chat: '+String(e.message||e));}};
   const attachButton=document.createElement('button');attachButton.id='monChatPdfAttach';attachButton.type='button';attachButton.className='s';attachButton.textContent='Vincular PDF à monitoria registrada';
   pdfButton.after(attachButton);
   attachButton.onclick=async()=>{attachButton.disabled=true;try{if(!lastSavedReview)throw Error('Salve a monitoria antes de vincular o PDF.');await attachChatPdf(lastSavedReview);status('PDF vinculado à monitoria.');}catch(e){status('Vínculo do PDF: '+String(e.message||e));}finally{attachButton.disabled=false;}};

   $('monExportReview').addEventListener('click',()=>{if(lastAnalysis)download('avaliacao_monitoria.json',JSON.stringify(lastAnalysis,null,2),'application/json')});
   $('monExportOfficialExcel')?.addEventListener('click',async()=>{
     try{
       if(!lastAnalysis)throw Error('Primeiro avalie o atendimento');
       const values=metadata();
       const filename=await window.monitoriaOfficialExcel?.({
         analysis:lastAnalysis,
         channel,
         ...values,
         transcript:$('monTranscript').value
       });
       if(!filename)throw Error('Exportador do modelo oficial não carregado');
       status('Planilha '+filename+' gerada com nota provisória, descontos, fatores críticos e atendimento para revisão da Qualidade.');
     }catch(e){status('Exportação do formulário: '+String(e.message||e));window.alert(String(e.message||e))}
   });
   $('monResults').textContent='Avaliação manual pela Qualidade.';
   Promise.all([selectionReady,import('./monitoria-unified-layout.js?v=20261203-split-monitoria-r2')]).then(([, {arrangeMonitoria}])=>{
     if(!$('monSelectionControls'))throw Error('Seleção indisponível; os controles originais foram preservados.');
     arrangeMonitoria($('t-monitoria'),manualArea,manualButton);
     document.addEventListener('audit:tabchange',e=>{if(e.detail?.tab==='monitoria')refreshReports();});
     const tab=$('t-monitoria');if(tab&&!tab.classList.contains('hide')&&!tab.hidden)refreshReports();
   }).catch(e=>status('Organização da tela: '+e.message));

 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
 else init();
})();

