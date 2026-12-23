
export function mountSelection(anchor,openSample,previewChat){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const box=el('section');box.id='monSelectionControls';box.style.cssText='padding:0;margin:0;border:0;color:inherit';
 
 const fields=el('div');fields.style.cssText='display:flex;gap:12px;flex-wrap:wrap;align-items:end';
 const input=(label,type)=>{const l=el('label',label),i=el(type==='select'?'select':'input');if(type!=='select')i.type=type;i.setAttribute('aria-label',label);i.style.cssText='display:block;padding:9px;border:1px solid #bacbe0;border-radius:6px';l.append(i);fields.append(l);return i;};
 const from=input('Atendimentos de','date'),to=input('Atendimentos até','date'),person=input('Colaborador para monitoria','select');
 const manualPerson=input('Ou digite o nome do colaborador','text');manualPerson.placeholder='Nome completo no Movidesk';manualPerson.maxLength=160;
 let directoryNames=[],selectedPeople=new Set();
 const chosenNames=()=>manualPerson.value.trim()?[manualPerson.value.trim()]:selectedPeople.size?[...selectedPeople]:person.value?[person.value]:[];
 const chosenPerson=()=>{const names=chosenNames();return names.length===1?names[0]:'';};
 const peopleStatus=el('small','Lista de colaboradores ainda não carregada.');peopleStatus.setAttribute('role','status');peopleStatus.style.cssText='display:block;margin:6px 0;color:inherit';
 const channel=input('Canal de atendimento','select');for(const [value,label] of [['all','Chat e ligação'],['chat','Somente chat'],['voice','Somente ligação']]){const option=el('option',label);option.value=value;channel.append(option);}
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());to.value=today;from.value=today.slice(0,7)+'-01';
 const empty=el('option','Selecione o colaborador');empty.value='';person.append(empty);
 const button=(text,action)=>{const b=el('button',text);b.type='button';b.className='s';b.onclick=action;fields.append(b);return b;};
 const status=el('p','Selecione o período e o colaborador ou busque ligações por data.');
 status.setAttribute('role','status');const results=el('div');
 const multi=el('section');multi.id='monMultiPeople';multi.style.cssText='margin:10px 0;padding:10px;border:1px solid #d4dfed;border-radius:8px';
 const multiTools=el('div');multiTools.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap';
 const selectAll=el('button','Selecionar todos');selectAll.type='button';selectAll.className='s';selectAll.disabled=true;
 const clearPeople=el('button','Limpar seleção');clearPeople.type='button';clearPeople.className='s';
 const count=el('strong','0 selecionados');count.setAttribute('role','status');
 const choices=el('div');choices.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px;margin-top:8px';
 multiTools.append(el('strong','Seleção de colaboradores'),selectAll,clearPeople,count);multi.append(multiTools,choices);
 box.append(fields,peopleStatus,multi,status,results);anchor.before(box);anchor.hidden=true;
 let generation=0;
 let activePlayback=null;
 const invalidate=()=>{generation++;activePlayback?.();activePlayback=null;results.replaceChildren();};
 [from,to,person,channel].forEach(i=>i.onchange=invalidate);
 const syncPerson=()=>{const n=document.getElementById('monCollaborator');if(n&&chosenNames().length<=1)n.value=chosenPerson();};
 function renderPeopleChoices(){
  choices.replaceChildren();const names=chosenNames();
  count.textContent=names.length+' '+(names.length===1?'selecionado':'selecionados');
  selectAll.disabled=!directoryNames.length;clearPeople.disabled=!names.length;
  for(const name of directoryNames){const label=el('label');label.style.cssText='display:flex;gap:7px;align-items:center;min-width:0';const check=el('input');check.type='checkbox';check.checked=selectedPeople.has(name);check.setAttribute('aria-label','Selecionar '+name);check.addEventListener('change',()=>{manualPerson.value='';if(check.checked)selectedPeople.add(name);else selectedPeople.delete(name);person.value=selectedPeople.size===1?[...selectedPeople][0]:'';invalidate();syncPerson();sync();renderPeopleChoices();});label.append(check,el('span',name));choices.append(label);}
 }
 selectAll.onclick=()=>{manualPerson.value='';selectedPeople=new Set(directoryNames);person.value=selectedPeople.size===1?[...selectedPeople][0]:'';invalidate();syncPerson();sync();renderPeopleChoices();};
 clearPeople.onclick=()=>{manualPerson.value='';person.value='';selectedPeople.clear();invalidate();syncPerson();sync();renderPeopleChoices();};
 person.addEventListener('change',()=>{if(person.value)manualPerson.value='';selectedPeople=new Set(person.value?[person.value]:[]);syncPerson();renderPeopleChoices();});
 manualPerson.addEventListener('input',()=>{if(manualPerson.value.trim()){person.value='';selectedPeople.clear();}invalidate();syncPerson();renderPeopleChoices();});
 async function api(kind,params,body){
  const s=await window.tmAuth?.getSession?.();if(!s?.access_token)throw Error('Entre com a conta da Qualidade');
  const r=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:kind,...params}),{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),headers:{Authorization:'Bearer '+s.access_token,...(body?{'Content-Type':'application/json'}:{})},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(35000)});
  const d=await r.json().catch(()=>null);if(!r.ok||!d?.ok)throw Error(d?.error||('Consulta indisponível (HTTP '+r.status+'). Confira a sessão.'));return d;
 }

 const registry=el('details');registry.open=true;registry.append(el('summary','Configurações de ramais — lista de ramais e colaboradores'));
 const registryStatus=el('p','Selecione um colaborador e carregue o cadastro.');registryStatus.setAttribute('role','status');
 const extension=el('select');extension.setAttribute('aria-label','Ramal Zenvia');extension.disabled=true;
 const linkRows=el('div');const refresh=el('button','Carregar ramais e vínculos');refresh.type='button';refresh.className='s';
 const save=el('button','Confirmar vínculo');save.type='button';save.className='s';save.disabled=true;
 let busy=false,loaded=false;
 const sync=()=>{refresh.disabled=busy;extension.disabled=busy||!loaded;save.disabled=busy||!loaded||!extension.value||!chosenPerson();};
 person.addEventListener('change',sync);manualPerson.addEventListener('input',sync);extension.addEventListener('change',sync);
 async function loadRegistry(){
  loaded=false;sync();linkRows.replaceChildren();extension.replaceChildren();
  const [directory,registryData]=await Promise.all([api('zenvia',{action:'extensions'}),api('zenvia',{action:'extensionLinks'})]);
  const used=new Set(registryData.links.map(x=>x.extension_id));
  const placeholder=el('option','Selecione o ramal');placeholder.value='';extension.append(placeholder);
  const linksById=new Map(registryData.links.map(link=>[String(link.extension_id),link]));
  const listTitle=el('strong','Ramal e colaborador');
  const listHint=el('p','Confira o nome ao lado de cada ramal. Quando aparecer “Nome não identificado”, informe o nome completo do colaborador e confirme o vínculo.');
  listHint.style.cssText='margin:5px 0 10px;color:#52637c;font-size:12px';
  linkRows.replaceChildren(listTitle,listHint);
  for(const item of directory.extensions){
   const id=String(item.id),link=linksById.get(id),row=el('div');
   row.style.cssText='display:grid;grid-template-columns:minmax(90px,130px) minmax(180px,1fr) auto;gap:10px;align-items:center;padding:9px 0;border-top:1px solid #e2e8f0';
   const number=el('strong','Ramal '+String(item.number||id));number.style.cssText='font-size:13px';
   if(link){
    const label=el('span',String(link.collaborator_name||item.name||'Nome não identificado')+' · '+(link.active?'Vinculado':'Vínculo desativado'));
    row.append(number,label);
    if(link.active){const b=el('button','Desativar');b.type='button';b.className='s';b.onclick=async()=>{if(busy||!window.confirm('Desativar o vínculo do ramal '+id+'?'))return;await runRegistry(async()=>{await api('zenvia',{action:'extensionLinks'},{extensionId:id,active:false});invalidate();await loadRegistry();});};row.append(b);}
    else row.append(el('span',''));
   }else{
    const name=el('input');name.type='text';name.maxLength=160;name.placeholder='Nome completo do colaborador';name.value=String(item.name||'');name.setAttribute('aria-label','Colaborador do ramal '+id);name.style.cssText='width:100%;min-width:0;padding:8px;border:1px solid #bacbe0;border-radius:6px';
    const b=el('button','Vincular');b.type='button';b.className='s';
    b.onclick=()=>{const collaborator=name.value.trim();if(!collaborator||!window.confirm('Confirmar ramal '+id+' para '+collaborator+'?'))return;return runRegistry(async()=>{await api('zenvia',{action:'extensionLinks'},{extensionId:id,collaborator,active:true,confirmed:true});invalidate();await loadRegistry();});};
    row.append(number,name,b);
   }
   linkRows.append(row);
  }
  loaded=true;registryStatus.textContent=directory.extensions.length+' ramais carregados; '+(Number(directory.matchedNames)||0)+' nomes identificados automaticamente; '+registryData.links.length+' vínculos cadastrados.'+(directory.warning?' Atenção: '+directory.warning:'')+(Number(directory.matchedNames)===0?' A Zenvia não retornou nomes para associação automática.':'');
 }
 async function runRegistry(task){if(busy)return;busy=true;sync();registryStatus.textContent='Consultando Zenvia e Supabase…';try{await task();}catch(e){registryStatus.textContent=e.name==='TimeoutError'?'Tempo limite atingido. Tente carregar novamente.':(e.message||'Falha na consulta');}finally{busy=false;sync();}}
 refresh.onclick=()=>runRegistry(loadRegistry);
 save.onclick=()=>{const name=chosenPerson(),id=extension.value;if(!loaded||!name||!id||!window.confirm('Confirmar ramal '+id+' para '+name+'?'))return;return runRegistry(async()=>{await api('zenvia',{action:'extensionLinks'},{extensionId:id,collaborator:name,active:true,confirmed:true});invalidate();await loadRegistry();registryStatus.textContent='Vínculo salvo. '+registryStatus.textContent;});};
 registry.append(registryStatus,refresh,extension,save,linkRows);box.append(registry);
 const period=()=>{if(!from.value||!to.value||from.value>to.value)throw Error('Selecione um período válido');return {from:from.value,to:to.value};};
 // A single persistent player, independent of the evaluation form.
 const panel=el('section');panel.id='monVoicePlayback';panel.style.cssText='margin:12px 0;padding:12px;border:1px solid #cbd5e1;border-radius:8px';
 const heading=el('strong','Reprodução da ligação');
 const info=el('p','Selecione uma ligação para habilitar o Play.');info.setAttribute('role','status');info.setAttribute('aria-live','polite');
 const player=el('audio');player.id='monSelectionAudio';player.controls=true;player.preload='metadata';player.style.cssText='display:block;width:100%;max-width:680px;margin:8px 0';
 const play=el('button','▶ Play');play.type='button';play.className='s';play.disabled=true;
 const evaluate=el('button','Avaliar ligação');evaluate.type='button';evaluate.className='s';evaluate.disabled=true;
 const fallback=el('a','Abrir gravação na Zenvia');fallback.target='_blank';fallback.rel='noopener noreferrer';fallback.referrerPolicy='no-referrer';fallback.hidden=true;
 const actions=el('div');actions.style.cssText='display:flex;gap:10px;flex-wrap:wrap;align-items:center';actions.append(play,evaluate,fallback);
 panel.append(heading,player,actions,info);results.before(panel);panel.style.flexBasis='100%';
 let playbackVersion=0,current=null,blobUrl='';
 const resetPlayer=()=>{results.before(panel);playbackVersion++;current=null;player.pause();player.removeAttribute('src');player.load();if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl='';play.disabled=true;play.textContent='▶ Play';evaluate.disabled=true;fallback.hidden=true;fallback.removeAttribute('href');heading.textContent='Reprodução da ligação';info.textContent='Selecione uma ligação na lista.';};
 const providerUrl=raw=>{const u=new URL(raw);if(u.protocol!=='https:'||u.hostname!=='voice-app.zenvia.com'||u.port||u.username||u.password||!/^\/rec\/?$/.test(u.pathname))throw Error('Endereço de reprodução inválido.');return u.href;};
 async function getRecording(sample){
  const session=await window.tmAuth?.getSession?.();if(!session?.access_token)throw Error('Faça login para ouvir a ligação.');
  const params=new URLSearchParams({monitoria:'zenvia',action:'audio',playback:'direct',id:String(sample.id),kind:sample.kind});
  const res=await fetch('/api/ticket-manager?'+params,{headers:{Authorization:'Bearer '+session.access_token},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(35000)});
  if(!res.ok){const d=await res.json().catch(()=>({}));throw Error(d.error||'Gravação indisponível (HTTP '+res.status+').');}
  if((res.headers.get('content-type')||'').includes('application/json')){
   const d=await res.json();
   if(d.ok&&d.mode==='provider_audio')return {...d,audioUrl:providerUrl(d.audioUrl)};
   if(d.ok&&d.mode==='provider_viewer')return {...d,viewerUrl:providerUrl(d.viewerUrl)};
   throw Error(d.error||'Gravação não disponibilizada.');
  }
  const media=await res.blob();if(!media.size||!/^audio\//i.test(media.type))throw Error('A resposta não contém áudio.');return media;
 }
 async function startPlayback(){
  if(!player.getAttribute('src')){if(current?.media?.mode==='provider_viewer'&&!fallback.hidden)fallback.click();return;}
  if(!player.paused){player.pause();return;}
  try{await player.play();}catch(e){info.textContent=player.error?'Falha na reprodução. Use o link da Zenvia, se disponível.':'Gravação carregada. Pressione Play novamente.';}
 }
 play.onclick=startPlayback;
 player.addEventListener('play',()=>{play.textContent='⏸ Pausar';info.textContent='Reproduzindo ligação.';});
 player.addEventListener('pause',()=>{play.textContent='▶ Play';});
 player.addEventListener('ended',()=>{play.textContent='▶ Play';info.textContent='Reprodução concluída.';});
 player.addEventListener('error',()=>{if(current&&player.getAttribute('src'))info.textContent='Não foi possível reproduzir o áudio neste navegador. '+(fallback.hidden?'Selecione novamente a ligação.':'Use Abrir gravação na Zenvia.');});
 evaluate.onclick=async()=>{if(!current)return;const item=current,v=playbackVersion;evaluate.disabled=true;try{await openSample({channel:'voice',name:item.name,sample:item.sample,preparedMedia:item.media});if(v===playbackVersion)info.textContent='Ficha vinculada à ligação selecionada.';}catch(e){if(v===playbackVersion)info.textContent='Ficha: '+(e.message||'Falha ao abrir a avaliação.');}finally{if(v===playbackVersion)evaluate.disabled=false;}};
 async function chooseVoice(sample,name,row,feedback){
  activePlayback?.();activePlayback=resetPlayer;const v=++playbackVersion;if(row)row.append(panel);panel.hidden=false;heading.textContent='Ligação #'+sample.id+' · '+sample.direction;info.textContent='Carregando gravação…';panel.scrollIntoView?.({behavior:'smooth',block:'nearest'});
  try{
   const media=await getRecording(sample);if(v!==playbackVersion)return;
   current={sample,name,media};evaluate.disabled=false;
   if(media.mode==='provider_viewer'){fallback.href=media.viewerUrl;fallback.hidden=false;play.disabled=false;play.textContent='▶ Abrir player Zenvia';info.textContent='A gravação usa o player oficial da Zenvia. Clique para ouvir.';return;}
   const src=media.mode==='provider_audio'?media.audioUrl:(blobUrl=URL.createObjectURL(media));
   if(media.mode==='provider_audio'){fallback.href=src;fallback.hidden=false;}
   player.src=src;player.load();play.disabled=false;info.textContent='Gravação carregada. Clique em Play.';
   await startPlayback();
  }catch(e){if(v===playbackVersion){info.textContent=e.message||'Falha ao carregar a gravação.';if(feedback)feedback.textContent=info.textContent;}}
 }
 function show(label,sample,channel,name){
  const row=el('div');row.className='mon-selection-result';row.style.cssText='padding:10px;margin:6px 0;border:1px solid #d4dfed;border-radius:8px;display:flex;flex-wrap:wrap;gap:10px;align-items:center';
  row.append(el('strong',label));
  if(!sample){row.append(el('span','Nenhum atendimento elegível.'));results.append(row);return;}
  const operator=channel==='voice'&&sample.operatorName?' · Operador: '+sample.operatorName:'';
  const detail=el('span',channel==='voice'?'#'+sample.id+' · '+sample.direction+' · '+sample.durationSeconds+' s · '+sample.started+operator:'#'+sample.ticketId+' · '+sample.date);detail.style.flex='1 1 220px';row.append(detail);
  const open=el('button',channel==='voice'?'▶ Play / Ouvir ligação':'Abrir chat');open.type='button';open.className='s';
  const feedback=el('span');feedback.setAttribute('role','status');
  open.onclick=async()=>{open.disabled=true;try{if(channel==='voice'){if(current?.sample?.id===sample.id&&current?.sample?.kind===sample.kind){await startPlayback();}else await chooseVoice(sample,name,row,feedback);}else{activePlayback?.();activePlayback=null;await openSample({channel,name,sample});feedback.textContent='Chat carregado.';}}catch(e){feedback.textContent=e.message||'Falha ao carregar atendimento.';}finally{open.disabled=false;}};
  if(channel==='chat'&&typeof previewChat==='function'){
   const preview=el('button','Visualizar chat');preview.type='button';preview.className='s';
   preview.setAttribute('aria-label','Visualizar chat '+sample.ticketId+' em janela');
   preview.onclick=()=>{try{previewChat({name,sample,trigger:preview});}catch(e){feedback.textContent=e.message||'Não foi possível abrir a visualização.';}};
   row.append(preview);
  }
  row.append(open,feedback);if(channel==='voice'){open.style.cssText='background:#2457d6;color:white;border:1px solid #2457d6;border-radius:7px;font-weight:700;padding:9px 14px;min-height:36px';open.setAttribute('aria-label','Reproduzir ligação '+sample.id);const direct=el('button','Avaliar ligação');direct.type='button';direct.className='s';direct.onclick=async()=>{direct.disabled=true;try{await openSample({channel:'voice',name,sample,preparedMedia:current?.sample?.id===sample.id&&current?.sample?.kind===sample.kind?current.media:undefined});}catch(e){feedback.textContent=e.message||'Falha ao abrir avaliação.';}finally{direct.disabled=false;}};row.append(direct);}results.append(row);
 }
 let peopleBusy=false,peopleLoaded=false,peopleRefreshQueued=false;
 async function loadPeople(force=false){
  if(peopleBusy){
   if(force){peopleRefreshQueued=true;peopleStatus.textContent='Atualização solicitada; a consulta atual terminará antes de recarregar.';}
   return;
  }
  peopleBusy=true;
  try{
   do{
    peopleRefreshQueued=false;
    const previous=person.value;
    peopleStatus.textContent='Atualizando colaboradores do Suporte…';
    try{
     const d=await api('candidates',{mode:'people'});
     if(!d||d.ok!==true||!Array.isArray(d.people))throw Error('A API não retornou uma lista válida de colaboradores.');
     person.replaceChildren(empty);
     directoryNames=[...new Set(d.people.map(p=>String(p.name||'').trim()).filter(Boolean))];
     for(const name of directoryNames){const o=el('option',name);o.value=name;person.append(o);}
     selectedPeople=new Set([...selectedPeople].filter(n=>directoryNames.includes(n)));
     person.value=selectedPeople.size===1?[...selectedPeople][0]:selectedPeople.size>1?'':directoryNames.includes(previous)?previous:'';
     if(person.value&&!manualPerson.value.trim())selectedPeople.add(person.value);
     sync();renderPeopleChoices();peopleLoaded=!!directoryNames.length;
     peopleStatus.textContent=(d.people.length||0)+' colaboradores encontrados nos últimos 90 dias.'+(d.partial?' Cadastro parcial.':'')+(!peopleLoaded?' Nenhum colaborador retornado. Confira a sincronização de apontamentos do Suporte.':' Lista atualizada. Escolha na lista ou digite o nome completo.');
    }catch(e){
     peopleLoaded=false;
     peopleStatus.textContent='Falha ao atualizar colaboradores: '+(e.message||'consulta indisponível')+'. Clique novamente para tentar.';
    }
   }while(peopleRefreshQueued);
  }finally{peopleBusy=false;}
 }
 const refreshPeopleButton=button('Atualizar colaboradores',()=>{});
 refreshPeopleButton.id='mon-refresh-people';
 refreshPeopleButton.setAttribute('aria-label','Atualizar lista de colaboradores do Suporte');
 refreshPeopleButton.onclick=async event=>{
  event?.preventDefault?.();
  if(refreshPeopleButton.disabled)return;
  refreshPeopleButton.disabled=true;
  refreshPeopleButton.textContent='Atualizando colaboradores…';
  peopleStatus.textContent='Comando recebido. Consultando novamente a API de colaboradores do Suporte…';
  try{await loadPeople(true);}
  catch(error){peopleStatus.textContent='Não foi possível atualizar colaboradores: '+(error?.message||'erro inesperado')+'. Tente novamente.';}
  finally{refreshPeopleButton.disabled=false;refreshPeopleButton.textContent='Atualizar colaboradores';}
 };
 person.addEventListener('focus',()=>{if(!peopleLoaded)loadPeople();});
 document.addEventListener?.('audit:tabchange',e=>{if(e.detail?.tab==='monitoria'&&!peopleLoaded)loadPeople();});
 const monitoriaTab=document.getElementById('t-monitoria');if(monitoriaTab&&!monitoriaTab.classList?.contains('hide')&&!monitoriaTab.hidden)loadPeople();
 // Query each person's verified candidates independently, in small bounded batches.
 async function forPeople(names,g,task,render){
  let done=0,partial=false,failures=0,total=0;
  for(let i=0;i<names.length;i+=2){
   if(g!==generation)return null;
   const batch=names.slice(i,i+2);
   const outcomes=await Promise.allSettled(batch.map(task));
   if(g!==generation)return null;
   for(let j=0;j<batch.length;j++){
    const name=batch[j],outcome=outcomes[j];
    if(outcome.status==='rejected'){failures++;show(name+' — '+(outcome.reason?.message||'Consulta indisponível'),null,'chat',name);}
    else{const stats=render(name,outcome.value);partial=partial||!!stats.partial;failures+=stats.failures||0;total+=stats.total||0;}
    done++;
   }
   status.textContent='Consultados '+done+' de '+names.length+' colaboradores…';
  }
  return {partial,failures,total};
 }
 async function voiceCalls(p,name,g,includeReviewed=false){
  const calls=[],seen=new Set();let partial=false,reason='';
  for(let page=1;page<=20;page++){
   if(g!==generation)return {calls:[],partial:false};
   const d=await api('zenvia',{...p,action:'calls',...(name?{collaborator:name}:{}),limit:'100',page:String(page),...(includeReviewed?{includeReviewed:'true'}:{})});
   if(g!==generation)return {calls:[],partial:false};
   reason=d.reason||'';
   for(const call of d.calls||[]){const key=call.kind+':'+call.id;if(!seen.has(key)){seen.add(key);calls.push(call);}}
   partial=!!d.partial;
   if(reason||!partial||!name)break;
   status.textContent='Consultando ligações de '+name+' — página '+(page+1)+'.';
  }
  return {calls,partial,reason};
 }
 button('Sortear atendimento',async()=>{
  const g=++generation;activePlayback?.();activePlayback=null;results.replaceChildren();const names=chosenNames();
  if(!names.length){status.textContent='Selecione pelo menos um colaborador.';return;}
  status.textContent='Sorteando atendimentos de '+names.length+' colaboradores…';
  try{
   const p=period(),chosen=channel.value,usedChat=new Set(),usedVoice=new Set(),voiceReasons=[];
   const r=await forPeople(names,g,name=>Promise.allSettled([chosen==='voice'?Promise.resolve(null):api('candidates',{...p,collaborator:name}),chosen==='chat'?Promise.resolve(null):voiceCalls(p,name,g)]),(name,both)=>{
    const chat=both[0],voice=both[1];let total=0,failures=0;
    if(chosen!=='voice'){
     if(chat.status==='fulfilled'){const sample=chat.value.people?.find(x=>x.name===name)?.chatCandidate;const candidate=sample&&!usedChat.has(String(sample.ticketId))?sample:null;if(candidate){usedChat.add(String(candidate.ticketId));total++;}show('Chat sorteado · '+name,candidate,'chat',name);}
     else{failures++;show('Chat · '+name+': '+chat.reason.message,null,'chat',name);}
    }
    if(chosen!=='chat'){
     if(voice.status==='fulfilled'){const calls=(voice.value.calls||[]).filter(c=>!usedVoice.has(c.kind+':'+c.id));const n=calls.length?crypto.getRandomValues(new Uint32Array(1))[0]%calls.length:0;const candidate=calls[n]||null;if(candidate){usedVoice.add(candidate.kind+':'+candidate.id);total++;}show('Ligação sorteada · '+name,candidate,'voice',name);if(voice.value.reason){const reason=name+': '+voice.value.reason+'.';voiceReasons.push(reason);results.append(el('p',reason));}}
     else{failures++;show('Voz · '+name+': '+voice.reason.message,null,'voice',name);}
    }
    return {total,failures,partial:both.some(x=>x.status==='fulfilled'&&x.value?.partial)};
   });
   if(!r)return;
   status.textContent=r.total+' atendimentos sorteados para '+names.length+' colaboradores. Confira a identidade e as evidências antes da avaliação.'+(voiceReasons.length?' '+voiceReasons.join(' '):'')+(r.failures?' '+r.failures+' consultas não concluídas.':'')+(r.partial?' Consulta parcial: reduza o período para ampliar a cobertura.':'');
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
 const chatSearch=button('Buscar chats por data',async()=>{
  const g=++generation;activePlayback?.();activePlayback=null;results.replaceChildren();
  const names=chosenNames();if(!names.length){status.textContent='Selecione pelo menos um colaborador para consultar os chats.';return;}
  status.textContent='Localizando chats de '+names.length+' colaboradores…';
  try{
   const p=period(),seen=new Set();
   const r=await forPeople(names,g,name=>api('candidates',{...p,collaborator:name,mode:'list'}),(name,d)=>{
    const chats=(d.people?.find(x=>x.name===name)?.chatCandidates||[]).filter(sample=>{const key=String(sample.ticketId);if(seen.has(key))return false;seen.add(key);return true;});
    if(!chats.length)show('Chat · '+name,null,'chat',name);
    for(const sample of chats)show('Chat disponível · '+name,sample,'chat',name);
    return {total:chats.length,partial:d.partial};
   });
   if(!r)return;
   status.textContent=r.total+' chats elegíveis encontrados para '+names.length+' colaboradores. Selecione Abrir chat para conferir e avaliar.'+(r.failures?' '+r.failures+' consultas não concluídas.':'')+(r.partial?' Consulta parcial; reduza o período.':'');
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
 const voiceSearch=button('Buscar ligações por data',async()=>{
  const g=++generation;activePlayback?.();activePlayback=null;results.replaceChildren();
  const names=chosenNames();status.textContent='Localizando ligações'+(names.length?' dos colaboradores selecionados.':' de todos os colaboradores (nenhum selecionado).');
  try{
   const p=period();
   if(!names.length){
    const d=await voiceCalls(p,'',g,true);if(g!==generation)return;
    for(const call of d.calls)show('Ligação disponível - autoria a conferir',call,'voice','');
    status.textContent=d.calls.length+' ligações na busca geral; selecione um colaborador para filtrar.'+(d.partial?' Consulta parcial: reduza o período.':'');
    return;
   }
   const reasons=[],seen=new Set();
   const r=await forPeople(names,g,name=>voiceCalls(p,name,g,true),(name,d)=>{
    const calls=d.calls.filter(c=>{const key=c.kind+':'+c.id;if(seen.has(key))return false;seen.add(key);return true;});
    if(!calls.length)show('Ligação — '+name,null,'voice',name);
    for(const call of calls)show('Ligação disponível — '+name,call,'voice',name);
    if(d.reason){const message=name+': '+d.reason+'.';reasons.push(message);results.append(el('p',message));}
    return {total:calls.length,partial:d.partial};
   });
   if(!r)return;
   status.textContent=r.total+' ligações encontradas para '+names.length+' colaboradores selecionados.'+(reasons.length?' '+reasons.join(' '):'')+(r.failures?' '+r.failures+' consultas não concluídas.':'')+(r.partial?' Consulta parcial: reduza o período.':'');
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
 channel.addEventListener('change',()=>{panel.hidden=channel.value==='chat';voiceSearch.hidden=channel.value==='chat';chatSearch.hidden=channel.value==='voice';registry.hidden=channel.value==='chat';});
 renderPeopleChoices();
}
