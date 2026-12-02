
export function mountSelection(anchor,openSample){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const box=el('section');box.id='monSelectionControls';box.style.cssText='padding:0;margin:0;border:0;color:inherit';
 
 const fields=el('div');fields.style.cssText='display:flex;gap:12px;flex-wrap:wrap;align-items:end';
 const input=(label,type)=>{const l=el('label',label),i=el(type==='select'?'select':'input');if(type!=='select')i.type=type;i.setAttribute('aria-label',label);i.style.cssText='display:block;padding:9px;border:1px solid #bacbe0;border-radius:6px';l.append(i);fields.append(l);return i;};
 const from=input('Atendimentos de','date'),to=input('Atendimentos até','date'),person=input('Colaborador para monitoria','select');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());to.value=today;from.value=today.slice(0,7)+'-01';
 const empty=el('option','Selecione o colaborador');empty.value='';person.append(empty);
 const button=(text,action)=>{const b=el('button',text);b.type='button';b.className='s';b.onclick=action;fields.append(b);return b;};
 const status=el('p','Atualize a lista, selecione um colaborador e sorteie um chat e uma ligação. Para voz, consulte até 31 dias por vez.');
 status.setAttribute('role','status');const results=el('div');
 box.append(fields,status,results);anchor.before(box);anchor.hidden=true;
 let generation=0;
 const invalidate=()=>{generation++;results.replaceChildren();};
 [from,to,person].forEach(i=>i.onchange=invalidate);
 person.addEventListener('change',()=>{const n=document.getElementById('monCollaborator');if(n)n.value=person.value;const p=document.getElementById('monPackageCollaborator');if(p)p.value=person.value;});
 async function api(kind,params){
  const s=await window.tmAuth?.getSession?.();if(!s?.access_token)throw Error('Entre com a conta da Qualidade');
  const r=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:kind,...params}),{headers:{Authorization:'Bearer '+s.access_token},credentials:'same-origin',cache:'no-store'});
  const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Consulta indisponível');return d;
 }
 const period=()=>{if(!from.value||!to.value||from.value>to.value)throw Error('Selecione um período válido');return {from:from.value,to:to.value};};
 function show(label,sample,channel,name){
  const row=el('div');row.style.cssText='padding:10px;margin:8px 0;border:1px solid #d4dfed;background:white;border-radius:8px';
  row.append(el('strong',label));
  if(sample){
   row.append(el('p',(channel==='voice'?'Ligação #'+sample.id+' · '+sample.started+' · '+sample.durationSeconds+' segundos':'Chamado #'+sample.ticketId+' · '+sample.date)));
   const open=el('button',channel==='voice'?'Ouvir e monitorar ligação':'Abrir chat e monitorar');open.type='button';open.className='s';
   open.onclick=async()=>{try{open.disabled=true;await openSample({channel,name,sample});status.textContent='Atendimento carregado. Confira as evidências e preencha a ficha. Nenhuma monitoria foi registrada.';}catch(e){status.textContent=e.message;}finally{open.disabled=false;}};row.append(open);
  }else row.append(el('p','Nenhum atendimento elegível encontrado. Confira período, vínculos e monitorias anteriores.'));
  results.append(row);
 }
 button('Atualizar colaboradores',async()=>{
  const g=++generation;status.textContent='Consultando colaboradores…';results.replaceChildren();
  try{const d=await api('candidates',period());if(g!==generation)return;
   person.replaceChildren(empty);
   for(const p of d.people){const o=el('option',p.name);o.value=p.name;person.append(o);}
   status.textContent=d.people.length+' colaboradores encontrados.'+(d.partial?' Consulta parcial: limite de registros atingido. Reduza o período.':'');
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
 button('Sortear chat e ligação',async()=>{
  const g=++generation;results.replaceChildren();const name=person.value;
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
  const g=++generation;results.replaceChildren();status.textContent='Localizando ligações…';
  try{
   const name=person.value,d=await api('zenvia',{...period(),action:'calls',limit:'100',includeReviewed:'true',...(name?{collaborator:name}:{})});
   if(g!==generation)return;
   for(const call of d.calls||[])show('Ligação disponível',call,'voice',name);
   status.textContent=(d.calls?.length||0)+' ligações encontradas'+(name?' para '+name:'; confirme o colaborador antes de registrar')+'.'+(d.partial?' Consulta parcial; reduza o período.':'');
   if(d.reason)status.textContent+=' '+d.reason;
  }catch(e){if(g===generation)status.textContent=e.message;}
 });
}
