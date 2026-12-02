
export function arrangeMonitoria(root,manualArea,manualButton){
 const $=id=>document.getElementById(id);
 const section=(title)=>{const s=document.createElement('section');s.className='mon-unified-card';const h=document.createElement('h3');h.textContent=title;s.append(h);return s;};
 const style=document.createElement('style');style.textContent=`
 #monLegacyControls{display:none!important}#t-monitoria{max-width:1500px}#t-monitoria>.mh{display:block}#t-monitoria>.mh h2{margin:6px 0 12px}.mon-unified-card{background:var(--card,#fff);border:1px solid #d6e0ec;border-radius:10px;padding:18px;margin:14px 0;min-width:0}
 .mon-unified-card>h3{margin:0 0 14px;color:inherit;font-size:17px}
 .mon-unified-grid{display:flex;gap:12px;flex-wrap:wrap;align-items:end}
 #monUnifiedSource textarea{min-height:110px!important;max-height:260px}
 #monUnifiedSource audio{max-width:100%}
 #monUnifiedForm .ms-table{table-layout:fixed}
 #monUnifiedForm .ms-table td,#monUnifiedForm .ms-table th{white-space:normal!important;overflow-wrap:anywhere}
 #monUnifiedForm .ms-table td:nth-child(2){width:36%}
 #monUnifiedForm .ms-score{top:135px}
 #monUnifiedSave{position:static}
 #monUnifiedSave button{padding:10px 16px}
 #monUnifiedReports .card{max-width:none!important;border:0;box-shadow:none;padding:8px 0}
 @media(max-width:700px){.mon-unified-card{padding:12px}#monUnifiedForm .ms-score{top:70px}#monUnifiedSave{position:static}}
 `;root.append(style);
 const header=root.querySelector('.mh');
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
 const aiConsent=$('monConsent').closest('p');
 const selection=section('1. Colaborador, período e busca');
 selection.id='monUnifiedSelection';if($('monSelectionControls'))selection.append($('monSelectionControls'));selection.append($('monSupportCandidates'));
 const source=section('2. Atendimento selecionado');source.id='monUnifiedSource';
 sourceMetadata.classList.add('mon-unified-grid');source.append(channelRow,sourceMetadata,audioRow);
 if(transcriptLabel)source.append(transcriptLabel);source.append(transcript,$('monChatCoverageConfirm'));
 const aiActions=document.createElement('div');aiActions.className='mon-unified-grid';
 aiActions.append($('monTranscribe'),$('monRun'),$('monExportChat'));
 const aiTitle=document.createElement('p');aiTitle.textContent='Apoio opcional da IA: transcreva o áudio ou sugira a avaliação após conferir o atendimento.';
 source.append(aiTitle,aiConsent,aiActions);
 const form=section('3. Formulário de avaliação');form.id='monUnifiedForm';form.append(manualArea,manualButton,$('monComparison'));
 manualButton.style.display='none';
 const save=section('4. Salvar monitoria');save.id='monUnifiedSave';
 const actions=document.createElement('div');actions.className='mon-unified-grid';
 actions.append($('monSave'),$('monExportOfficialExcel'),$('monExportReview'));
 save.append(saveConsent,actions,$('monStatus'));
 if(packageInput)packageInput.parentElement.hidden=true;
 collaboratorInput.addEventListener('input',()=>{if(packageInput)packageInput.value=collaboratorInput.value;});
 const reports=section('5. Relatórios do colaborador');reports.id='monUnifiedReports';reports.append(...reportCards);
 const stale=[...root.children].filter(n=>n!==header&&n!==style);
 const archive=document.createElement('div');archive.hidden=true;archive.id='monLegacyControls';
 for(const n of stale){if(n!==selection&&n!==source&&n!==form&&n!==save&&n!==reports)archive.append(n);}
 root.append(selection,source,form,save,reports,archive);
 const hint=$('monSourceHint');if(hint)hint.textContent='Preenchido ao escolher chat ou ligação. Você também pode informar a referência manualmente.';
}
