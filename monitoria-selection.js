
export function mountSelection(anchor,openSample){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const box=el('section');box.id='monSelectionControls';box.style.cssText='padding:0;margin:0;border:0;color:inherit';
 
 const fields=el('div');fields.style.cssText='display:flex;gap:12px;flex-wrap:wrap;align-items:end';
 const input=(label,type)=>{const l=el('label',label),i=el(type==='select'?'select':'input');if(type!=='select')i.type=type;i.setAttribute('aria-label',label);i.style.cssText='display:block;padding:9px;border:1px solid #bacbe0;border-radius:6px';l.append(i);fields.append(l);return i;};
 const from=input('Atendimentos de','date'),to=input('Atendimentos até','date'),person=input('Colaborador para monitoria','select');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());to.value=today;from.value=today.slice(0,7)+'-01';
 const empty=el('option','Selecione o colaborador');empty.value='';person.append(empty);
 const button=(text,action)=>{const b=el('button',text);b.type='button';b.className='s';b.onclick=action;fields.append(b);return b;};
 const status=el('p','Selecione o período e o colaborador ou busque ligações por data.');
 status.setAttribute('role','status');const results=el('div');
 box.append(fields,status,results);anchor.before(box);anchor.hidden=true;
 let generation=0;
 let activePlayback=null;
 const invalidate=()=>{generation++;activePlayback?.();activePlayback=null;results.replaceChildren();};
 [from,to,person].forEach(i=>i.onchange=invalidate);
 person.addEventListener('change',()=>{const n=document.getElementById('monCollaborator');if(n)n.value=person.value;const p=document.getElementById('monPackageCollaborator');if(p)p.value=person.value;});
 async function api(kind,params,body){
  const s=await window.tmAuth?.getSession?.();if(!s?.access_token)throw Error('Entre com a conta da Qualidade');
  const r=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:kind,...params}),{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),headers:{Authorization:'Bearer '+s.access_token,...(body?{'Content-Type':'application/json'}:{})},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(35000)});
  const d=await r.json().catch(()=>null);if(!r.ok||!d?.ok)throw Error(d?.error||('Consulta indisponível (HTTP '+r.status+'). Confira a sessão.'));return d;
 }

 const registry=el('details');registry.open=false;registry.append(el('summary','Configurações de ramais'));
 const registryStatus=el('p','Selecione um colaborador e carregue o cadastro.');registryStatus.setAttribute('role','status');
 const extension=el('select');extension.setAttribute('aria-label','Ramal Zenvia');extension.disabled=true;
 const linkRows=el('div');const refresh=el('button','Carregar ramais e vínculos');refresh.type='button';refresh.className='s';
 const save=el('button','Confirmar vínculo');save.type='button';save.className='s';save.disabled=true;
 let busy=false,loaded=false;
 const sync=()=>{refresh.disabled=busy;extension.disabled=busy||!loaded;save.disabled=busy||!loaded||!extension.value||!person.value;};
 person.addEventListener('change',sync);extension.addEventListener('change',sync);
 async function loadRegistry(){
  loaded=false;sync();linkRows.replaceChildren();extension.replaceChildren();
  const [directory,registryData]=await Promise.all([api('zenvia',{action:'extensions'}),api('zenvia',{action:'extensionLinks'})]);
  const used=new Set(registryData.links.map(x=>x.extension_id));
  const placeholder=el('option','Selecione o ramal');placeholder.value='';extension.append(placeholder);
  for(const item of directory.extensions){if(used.has(item.id))continue;const o=el('option',item.id+' — '+(item.name||'Sem nome'));o.value=item.id;extension.append(o);}
  for(const link of registryData.links){
   const row=el('div');row.append(el('span',link.extension_id+' — '+link.collaborator_name+' · '+(link.active?'Ativo':'Desativado')));
   if(link.active){const b=el('button','Desativar');b.type='button';b.onclick=async()=>{if(busy||!window.confirm('Desativar este vínculo?'))return;await runRegistry(async()=>{await api('zenvia',{action:'extensionLinks'},{extensionId:link.extension_id,active:false});invalidate();await loadRegistry();});};row.append(b);}
   linkRows.append(row);
  }
  loaded=true;registryStatus.textContent=directory.extensions.length+' ramais encontrados; '+registryData.links.length+' vínculos cadastrados. Confirme a identidade antes de associar um ramal.';
 }
 async function runRegistry(task){if(busy)return;busy=true;sync();registryStatus.textContent='Consultando Zenvia e Supabase…';try{await task();}catch(e){registryStatus.textContent=e.name==='TimeoutError'?'Tempo limite atingido. Tente carregar novamente.':(e.message||'Falha na consulta');}finally{busy=false;sync();}}
 refresh.onclick=()=>runRegistry(loadRegistry);
 save.onclick=()=>{const name=person.value,id=extension.value;if(!loaded||!name||!id||!window.confirm('Confirmar ramal '+id+' para '+name+'?'))return;return runRegistry(async()=>{await api('zenvia',{action:'extensionLinks'},{extensionId:id,collaborator:name,active:true,confirmed:true});invalidate();await loadRegistry();registryStatus.textContent='Vínculo salvo. '+registryStatus.textContent;});};
 registry.append(registryStatus,refresh,extension,save,linkRows);box.append(registry);
 const period=()=>{if(!from.value||!to.value||from.value>to.value)throw Error('Selecione um período válido');return {from:from.value,to:to.value};};
 function show(label,sample,channel,name){
  const row=el('div');row.className='mon-selection-result';row.style.cssText='padding:10px;margin:6px 0;border:1px solid #d4dfed;border-radius:8px;display:flex;flex-wrap:wrap;gap:10px;align-items:center';
  const title=el('strong',label);row.append(title);
  if(!sample){row.append(el('span','Nenhum atendimento elegível.'));results.append(row);return;}
  const detail=el('span',channel==='voice'?'#'+sample.id+' · '+sample.direction+' · '+sample.durationSeconds+' s · '+sample.started:'#'+sample.ticketId+' · '+sample.date);detail.style.flex='1 1 220px';row.append(detail);
  const open=el('button',channel==='voice'?'▶ Play':'Abrir chat');open.type='button';open.className='s';
  const feedback=el('div');feedback.setAttribute('role','status');feedback.style.cssText='font-size:12px;flex-basis:100%';feedback.hidden=true;
  const player=channel==='voice'?el('audio'):null;
  if(player){player.controls=true;player.preload='metadata';player.hidden=true;player.style.cssText='width:100%;max-width:620px';player.setAttribute('aria-label','Gravação '+sample.id);}
  let version=0,external=null;
  const clear=()=>{version++;if(player){player.pause();player.removeAttribute('src');player.load();player.hidden=true;}external?.remove();external=null;open.hidden=false;open.disabled=false;feedback.hidden=true;};
  open.onclick=async()=>{
   const g=generation;activePlayback?.();activePlayback=clear;const v=++version;
   open.disabled=true;feedback.hidden=false;feedback.textContent=player?'Carregando gravação…':'Carregando chat…';
   try{
    const media=await openSample({channel,name,sample});
    if(g!==generation||v!==version||!row.isConnected)return;
    if(player){
     if(media?.viewerUrl){
      const u=new URL(media.viewerUrl);if(u.protocol!=='https:'||u.hostname!=='voice-app.zenvia.com'||u.port||u.username||u.password||!/^\/rec\/?$/.test(u.pathname))throw Error('Endereço de reprodução inválido.');
      external=el('a','▶ Abrir player da Zenvia');external.href=u.href;external.target='_blank';external.rel='noopener noreferrer';external.referrerPolicy='no-referrer';external.className='s';open.after(external);open.hidden=true;feedback.textContent='Gravação disponível no player oficial da Zenvia.';
     }else{
      if(typeof media?.audioUrl!=='string')throw Error('A gravação não foi carregada.');
      if(!media.audioUrl.startsWith('blob:')){const u=new URL(media.audioUrl);if(u.protocol!=='https:'||u.hostname!=='voice-app.zenvia.com'||u.port||u.username||u.password||!/^\/rec\/?$/.test(u.pathname))throw Error('Endereço de reprodução inválido.');}
      player.src=media.audioUrl;player.hidden=false;open.hidden=true;
      player.onerror=()=>{if(v!==version)return;feedback.hidden=false;feedback.textContent='O navegador não conseguiu reproduzir a gravação. Tente novamente.';open.hidden=false;player.hidden=true;if(!media.audioUrl.startsWith('blob:')){external?.remove();external=el('a','Abrir gravação na Zenvia');external.href=media.audioUrl;external.target='_blank';external.rel='noopener noreferrer';external.referrerPolicy='no-referrer';open.after(external);}};
      player.load();
      try{await player.play();if(v===version)feedback.hidden=true;}catch(e){if(v===version){feedback.hidden=false;feedback.textContent='Gravação carregada. Pressione Play no controle de áudio.';}}
     }
    }else feedback.textContent='Chat carregado.';
    status.textContent='Atendimento selecionado. Confira e preencha a ficha.';
   }catch(e){if(v===version&&g===generation){feedback.hidden=false;feedback.textContent=e.message||'Falha ao carregar atendimento.';open.hidden=false;}}
   finally{if(v===version)open.disabled=false;}
  };
  row.append(open);if(player)row.append(player);row.append(feedback);results.append(row);
 }
 button('Atualizar colaboradores',async()=>{
  const g=++generation;activePlayback?.();activePlayback=null;status.textContent='Consultando colaboradores…';results.replaceChildren();
  try{const d=await api('candidates',period());if(g!==generation)return;
   person.replaceChildren(empty);sync();
   for(const p of d.people){const o=el('option',p.name);o.value=p.name;person.append(o);}
   status.textContent=d.people.length+' colaboradores encontrados.'+(d.partial?' Consulta parcial: limite de registros atingido. Reduza o período.':'');
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
 button('Sortear atendimento',async()=>{
  const g=++generation;activePlayback?.();activePlayback=null;results.replaceChildren();const name=person.value;
  if(!name){status.textContent='Selecione o colaborador.';return;}
  status.textContent='Conferindo vínculos e excluindo atendimentos já monitorados…';
  try{
   const p=period(),both=await Promise.allSettled([api('candidates',{...p,collaborator:name}),api('zenvia',{...p,action:'calls',collaborator:name,limit:'100'})]);
   if(g!==generation)return;
   const chat=both[0],voice=both[1];
   if(chat.status==='fulfilled'){show('Chat sorteado',chat.value.people.find(x=>x.name===name)?.chatCandidate,'chat',name);}
   else show('Chat: '+chat.reason.message,null,'chat',name);
   if(voice.status==='fulfilled'){
    const calls=voice.value.calls||[],n=calls.length?crypto.getRandomValues(new Uint32Array(1))[0]%calls.length:0;
    show('Ligação sorteada',calls[n]||null,'voice',name);
    if(voice.value.reason)results.append(el('p',voice.value.reason));
   }else show('Voz: '+voice.reason.message,null,'voice',name);
   status.textContent='Sorteio concluído na amostra consultada. Gravação e integridade do chat precisam ser conferidas.'+
    (both.some(x=>x.status==='fulfilled'&&x.value.partial)?' Consulta parcial: reduza o período para ampliar a cobertura.':'');
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
 button('Buscar ligações por data',async()=>{
  const g=++generation;activePlayback?.();activePlayback=null;results.replaceChildren();status.textContent='Localizando ligações…';
  try{
   const d=await api('zenvia',{...period(),action:'calls',limit:'100',includeReviewed:'true'});
   if(g!==generation)return;
   for(const call of d.calls||[])show('Ligação disponível — autoria a conferir',call,'voice','');
   status.textContent=(d.calls?.length||0)+' ligações encontradas'+'; confirme o colaborador antes de registrar (busca sem filtro de ramal)'+'.'+(d.partial?' Consulta parcial; reduza o período.':'');
   if(d.reason)status.textContent+=' '+d.reason;
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
}
