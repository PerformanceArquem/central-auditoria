
export function arrangeMonitoria(root,manualArea,manualButton){
 const $=id=>document.getElementById(id);
 const section=(title)=>{const s=document.createElement('section');s.className='mon-unified-card';const h=document.createElement('h3');h.textContent=title;s.append(h);return s;};
 const disclosure=(title,...children)=>{const d=document.createElement('details');d.className='mon-advanced';const summary=document.createElement('summary');summary.textContent=title;d.append(summary,...children.filter(Boolean));return d;};
 const style=document.createElement('style');style.textContent=`
 #monLegacyControls{display:none!important}#t-monitoria{max-width:1500px}#t-monitoria>.mh{display:block}#t-monitoria>.mh h2{margin:6px 0 12px}.mon-unified-card{background:var(--card,#fff);border:1px solid #d6e0ec;border-radius:10px;padding:18px;margin:14px 0;min-width:0}
 .mon-unified-card>h3{margin:0 0 10px;color:inherit;font-size:16px}
 .mon-unified-card{padding:14px;margin:10px 0}
 #t-monitoria [hidden]{display:none!important}
 #t-monitoria .mon-advanced{border-top:1px solid #d6e0ec;padding-top:10px;margin-top:10px}
 #t-monitoria .mon-advanced>summary{cursor:pointer;font-weight:600;margin-bottom:8px}
 #monUnifiedSelection .mon-selection-result{background:var(--card,transparent)!important}
 #monUnifiedSelection button,#monUnifiedSave button{min-height:36px}
 #monUnifiedSource .mon-unified-grid label{flex:1 1 155px;min-width:0}
 #monUnifiedSource .mon-unified-grid label input,#monUnifiedSource .mon-unified-grid label select{max-width:100%;width:100%}
 #monUnifiedReports>summary{cursor:pointer;font-weight:700;font-size:16px}
 #monUnifiedSelection #monSelectionControls{margin:0!important}
 .mon-unified-grid{display:flex;gap:12px;flex-wrap:wrap;align-items:end}
 #monUnifiedSource textarea{min-height:110px!important;max-height:260px}
 #monUnifiedSource audio{max-width:100%}
 #monUnifiedForm .ms-table{table-layout:fixed}
 #monUnifiedForm .ms-table td,#monUnifiedForm .ms-table th{white-space:normal!important;overflow-wrap:anywhere}
 #monUnifiedForm .ms-table td:nth-child(2){width:36%}
 #monUnifiedForm .ms-score{top:135px}
 #monUnifiedWorkspace{container-type:inline-size;min-width:0;scroll-margin-top:80px}
 #monUnifiedWorkspaceToolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:14px 0 6px}
 #monUnifiedColumns{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}
 #monUnifiedEvidencePane,#monUnifiedEvaluationPane{min-width:0}
 #monUnifiedColumns .mon-unified-card{margin:0 0 10px}
 #monUnifiedWorkspace .ms-score{top:0}
 #monUnifiedWorkspace #monUnifiedSource .mon-chat-stream{max-height:52vh}
 @container (min-width:880px){
  #monUnifiedWorkspace[data-layout="split"] #monUnifiedColumns{grid-template-columns:minmax(0,42fr) minmax(0,58fr)}
  #monUnifiedWorkspace[data-layout="split"] #monUnifiedEvidencePane,#monUnifiedWorkspace[data-layout="split"] #monUnifiedEvaluationPane{max-height:clamp(400px,76vh,1000px);overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
  #monUnifiedWorkspace[data-layout="split"] #monUnifiedSource .mon-chat-stream{max-height:none;overflow:visible}
  #monUnifiedWorkspace[data-layout="split"] .ms-scroll{overflow:visible}
  #monUnifiedWorkspace[data-layout="split"] .ms-table{display:block;min-width:0;width:100%}
  #monUnifiedWorkspace[data-layout="split"] .ms-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  #monUnifiedWorkspace[data-layout="split"] .ms-table tbody{display:block;width:100%}
  #monUnifiedWorkspace[data-layout="split"] .ms-table tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px 8px;border-bottom:1px solid var(--ms-line);padding:10px}
  #monUnifiedWorkspace[data-layout="split"] .ms-table td{display:block;width:auto!important;min-width:0;border:0;padding:4px;overflow-wrap:anywhere}
  #monUnifiedWorkspace[data-layout="split"] .ms-table td:nth-child(2),#monUnifiedWorkspace[data-layout="split"] .ms-table td:last-child{grid-column:1/-1}
  #monUnifiedWorkspace[data-layout="split"] .ms-table td[data-field-label]::before{content:attr(data-field-label);display:block;font-size:11px;color:var(--ms-muted);margin-bottom:3px}
  #monUnifiedWorkspace[data-layout="split"] .ms-table .ms-total td{grid-column:1/-1}
  #monUnifiedWorkspace[data-layout="split"] .ms-table select,#monUnifiedWorkspace[data-layout="split"] .ms-notes textarea{min-width:0;width:100%}
 }
 #monUnifiedSave{position:static}
 #monUnifiedSave button{padding:10px 16px}
 #monUnifiedReports .card{max-width:none!important;border:0;box-shadow:none;padding:8px 0}
 @media(max-width:700px){.mon-unified-card{padding:12px}#monUnifiedForm .ms-score{top:70px}#monUnifiedSave{position:static}}
 `;root.append(style);
 const header=root.querySelector('.mh');
 const originalChildren=[...root.children].filter(n=>n!==header&&n!==style);
 // Keep destinations attached before moving any controls: getElementById only finds connected nodes.
 const selection=section('1. Selecionar atendimento');selection.id='monUnifiedSelection';
 const source=section('2. Atendimento — chat ou gravação');source.id='monUnifiedSource';
 const form=section('3. Formulário de avaliação');form.id='monUnifiedForm';
 const save=section('4. Salvar monitoria');save.id='monUnifiedSave';
 const history=section('Histórico de monitorias registradas');history.id='monUnifiedHistory';
 const reports=disclosure('Relatórios gerenciais e alertas');reports.classList.add('mon-unified-card');reports.id='monUnifiedReports';
 const workspace=document.createElement('section');workspace.id='monUnifiedWorkspace';workspace.dataset.layout='split';
 const toolbar=document.createElement('div');toolbar.id='monUnifiedWorkspaceToolbar';
 const workspaceTitle=document.createElement('strong');workspaceTitle.textContent='Área de trabalho da monitoria';
 const toggle=document.createElement('button');toggle.type='button';toggle.className='s';toggle.textContent='Exibir em coluna única';toggle.setAttribute('aria-pressed','true');
 toggle.onclick=()=>{const split=workspace.dataset.layout==='split';workspace.dataset.layout=split?'stacked':'split';toggle.textContent=split?'Dividir tela':'Exibir em coluna única';toggle.setAttribute('aria-pressed',String(!split));};
 toolbar.append(workspaceTitle,toggle);
 const columns=document.createElement('div');columns.id='monUnifiedColumns';
 const evidencePane=document.createElement('div');evidencePane.id='monUnifiedEvidencePane';evidencePane.setAttribute('role','region');evidencePane.setAttribute('aria-label','Atendimento e evidências');evidencePane.tabIndex=0;
 const evaluationPane=document.createElement('div');evaluationPane.id='monUnifiedEvaluationPane';evaluationPane.setAttribute('role','region');evaluationPane.setAttribute('aria-label','Ficha de avaliação e salvamento');evaluationPane.tabIndex=0;
 evidencePane.append(source);evaluationPane.append(form,save);columns.append(evidencePane,evaluationPane);workspace.append(toolbar,columns);
 root.append(selection,workspace,history,reports);

 if(header){const p=header.querySelector('p');if(p)p.textContent='Selecione o colaborador, busque um atendimento e preencha a ficha abaixo. Voz e chat no mesmo fluxo.';}
 const collaboratorInput=$('monCollaborator'),packageInput=$('monPackageCollaborator');
 const oldTools=$('monExtraTools');
 const reportCards=oldTools?[...oldTools.querySelectorAll(':scope > .card')].filter(n=>n.contains($('monReportReload'))||n.contains($('monPackagePreviewButton'))):[];
 const sourceMetadata=$('monSourceId').parentElement.parentElement;
 const channelRow=$('monChannel').parentElement.parentElement;
 const audioRow=$('monAudioPlayer').parentElement;
 const transcriptLabel=root.querySelector('label[for="monTranscript"]');
 const transcript=$('monTranscript');
 const saveConsent=$('monSaveConsent').closest('p');
 const deepLinks=[...root.querySelectorAll('[data-mon-deeplink]')];
 if($('monSelectionControls'))selection.append($('monSelectionControls'));selection.append($('monSupportCandidates'),...deepLinks);
 const ticketLookup=$('monTicketId')?.parentElement?.parentElement;if(ticketLookup)selection.append(disclosure('Buscar chat pelo número do chamado',ticketLookup));
 sourceMetadata.classList.add('mon-unified-grid');source.append(channelRow,sourceMetadata,audioRow);
 audioRow.id='monUnifiedAudio';audioRow.hidden=$('monAudioPlayer').hidden&&!audioRow.querySelector('[data-provider-viewer]');
 const chatPresentation=document.createElement('div');chatPresentation.id='monChatPresentation';chatPresentation.hidden=true;
 const rawText=disclosure('Ver texto original / inserir observações da conversa',transcriptLabel,transcript);
 const transcriptTools=disclosure('Conferir conversa do atendimento',chatPresentation,rawText,$('monChatEvidenceWarning'),$('monChatCoverageConfirm'));transcriptTools.id='monUnifiedTranscript';source.append(transcriptTools);
 const evidenceActions=document.createElement('div');evidenceActions.className='mon-unified-grid';
 evidenceActions.append($('monExportChat'),$('monChatPdfExport'),$('monChatPdfAttach'));
 source.append(disclosure('Evidências do atendimento',evidenceActions));
 for(const id of ['monTranscribe','monRun','monConsent']){const node=$(id);if(node)node.closest('p')?.querySelector('#monConsent')?node.closest('p').remove():node.remove();}
 form.append(manualButton,$('monManualFormNotice'),manualArea);
 $('monComparison').style.display='none';
 manualButton.textContent='Abrir ficha de avaliação';manualButton.style.cssText='display:inline-block;margin:0 0 8px';
 const actions=document.createElement('div');actions.className='mon-unified-grid';
 actions.append($('monSave'));
 save.append(saveConsent,actions,disclosure('Exportar avaliação', $('monExportOfficialExcel'),$('monExportReview')));
 const status=$('monStatus');status.setAttribute('aria-live','polite');selection.append(status);
 if(packageInput)packageInput.parentElement.hidden=false;
 collaboratorInput.addEventListener('input',()=>{if(packageInput)packageInput.value=collaboratorInput.value;});
 const historyCard=reportCards.find(n=>n.contains($('monReportReload')));
 if(historyCard){const title=historyCard.querySelector('h3');if(title)title.hidden=true;history.append(historyCard);}
 reports.append(...(oldTools?[...oldTools.querySelectorAll(':scope > .card')]:reportCards).filter(n=>n!==historyCard));
 const historyShortcut=document.createElement('button');historyShortcut.type='button';historyShortcut.className='s';historyShortcut.textContent='Ver monitorias registradas';historyShortcut.onclick=()=>{history.scrollIntoView({behavior:'smooth',block:'start'});$('monReportReload').click();};selection.prepend(historyShortcut);
 const stale=originalChildren;
 const archive=document.createElement('div');archive.hidden=true;archive.id='monLegacyControls';
 for(const n of stale){if(n!==selection&&n!==source&&n!==form&&n!==save&&n!==reports&&n!==history)archive.append(n);}
 root.append(archive);
 let manualEntry=false;
 const manualEntryButton=document.createElement('button');manualEntryButton.type='button';manualEntryButton.className='s';manualEntryButton.textContent='Informar atendimento manualmente';manualEntryButton.style.marginTop='8px';selection.append(manualEntryButton);
 const updateVisibility=()=>{const voice=$('monChannel').value==='voice';$('monExportChat').hidden=voice;$('monChatPdfExport').hidden=voice;$('monChatPdfAttach').hidden=voice;$('monRecordingKind').parentElement.hidden=!voice;const loaded=!!$('monSourceId').value.trim();source.hidden=!manualEntry&&!loaded&&manualArea.hidden;form.hidden=!manualEntry&&!loaded&&manualArea.hidden;save.hidden=!manualEntry&&!loaded&&manualArea.hidden;workspace.hidden=source.hidden;const audio=$('monAudioPlayer');audioRow.hidden=!voice||!audio|| (audio.hidden&&!audioRow.querySelector('[data-provider-viewer]'));transcriptTools.hidden=false;transcriptTools.querySelector('summary').textContent=voice?'Transcrição ou observações da ligação':'Conferir conversa do atendimento';};
 manualEntryButton.onclick=()=>{manualEntry=!manualEntry;manualEntryButton.textContent=manualEntry?'Recolher preenchimento manual':'Informar atendimento manualmente';updateVisibility();if(manualEntry){workspace.scrollIntoView({behavior:'smooth',block:'start'});if(manualArea.hidden)manualButton.click();}};
 root.addEventListener('change',updateVisibility);root.addEventListener('input',updateVisibility);document.addEventListener('monitoria-workspace-update',updateVisibility);
 updateVisibility();
 const hint=$('monSourceHint');if(hint)hint.textContent='Preenchido ao selecionar o atendimento.';
}
