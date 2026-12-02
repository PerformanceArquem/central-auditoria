
const $=id=>document.getElementById(id);
let generation=0;
async function get(kind,params){
 const session=await window.tmAuth?.getSession?.();
 if(!session?.access_token)throw Error('Entre com a conta da Qualidade autorizada.');
 const r=await fetch('/api/ticket-manager?'+new URLSearchParams({monitoria:kind,...params}),{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',credentials:'same-origin'});
 const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Consulta indisponível');return d;
}
const elem=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const date=value=>value?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'—';
function bind(){
 if(!$('sqKpis'))return;
 const card=elem('section');card.className='card';card.id='sqCreatedTickets';
 const title=elem('h3','Chamados criados no período'),summary=elem('p','Selecione a data e clique em Atualizar indicadores.'),note=elem('p','Consulta pela data de criação, no horário de Brasília. Inclui chamados com equipe atual ou serviço Suporte na base sincronizada; o setor original de abertura não é comprovado por esta lista.');
 summary.setAttribute('role','status');note.className='subtle';
 const tools=elem('div');tools.style.cssText='display:flex;gap:12px;align-items:center;flex-wrap:wrap';
 const filter=elem('input');filter.type='search';filter.placeholder='Buscar por número, assunto, cliente ou responsável';filter.setAttribute('aria-label','Buscar chamados criados');filter.style.cssText='flex:1;min-width:220px;padding:9px';
 const today=elem('button','Ver chamados criados hoje');today.type='button';today.className='s';
 const wrapper=elem('div');wrapper.style.overflowX='auto';
 const table=elem('table');table.style.width='100%';table.setAttribute('aria-label','Chamados criados no período');const head=elem('thead'),header=elem('tr'),body=elem('tbody');
 for(const name of ['Chamado','Criado em','Assunto','Cliente','Responsável','Status','Visualização'])header.append(elem('th',name));
 head.append(header);table.append(head,body);wrapper.append(table);tools.append(filter,today);card.append(title,summary,note,tools,wrapper);$('sqKpis').after(card);
 let rows=[],previewGeneration=0;
 const dialog=elem('dialog');dialog.style.cssText='width:min(1000px,94vw);max-height:88vh;border:1px solid #ccd8e7;border-radius:12px;padding:22px';
 const close=elem('button','Fechar visualização');close.type='button';close.onclick=()=>dialog.close();
 const details=elem('div');dialog.append(close,details);card.append(dialog);
 async function preview(ticket){
  const current=++previewGeneration;
  details.replaceChildren(elem('h3','#'+ticket.id+' — '+ticket.subject),elem('p','Criado em '+date(ticket.createdAt)+' · '+ticket.owner+' · '+ticket.status));
  const external=elem('a','Abrir chamado completo no Movidesk');external.href='https://arquem.movidesk.com/Ticket/Edit/'+encodeURIComponent(ticket.id);external.target='_blank';external.rel='noopener noreferrer';details.append(external);
  const content=elem('div','Carregando histórico…');details.append(content);dialog.showModal();
  try{
   const d=await get('movidesk',{ticketId:ticket.id});
   if(!dialog.open||current!==previewGeneration)return;
   content.replaceChildren(elem('p',d.warning||'Interações disponíveis na consulta. O extrato pode não representar todo o atendimento.'));
   for(const message of d.messages||[]){
    const article=elem('article');article.style.cssText='padding:12px 0;border-bottom:1px solid #dce3ed';
    article.append(elem('strong',(message.sender||'Participante')+' · '+date(message.at)),elem('p',message.text||''));article.lastChild.style.whiteSpace='pre-wrap';content.append(article);
   }
   if(!d.messages?.length)content.append(elem('p','Nenhuma interação disponível no extrato. Abra o chamado no Movidesk para conferir.'));
  }catch(e){content.textContent='Não foi possível carregar o histórico: '+e.message+'. Use o link do Movidesk acima.';}
 }
 function paint(){
  const needle=filter.value.trim().toLocaleLowerCase('pt-BR'),visible=rows.filter(t=>[t.id,t.subject,t.client,t.owner,t.status].join(' ').toLocaleLowerCase('pt-BR').includes(needle));body.replaceChildren();
  for(const t of visible){
   const tr=elem('tr'),id=elem('td'),link=elem('a','#'+t.id);link.href='https://arquem.movidesk.com/Ticket/Edit/'+encodeURIComponent(t.id);link.target='_blank';link.rel='noopener noreferrer';id.append(link);
   tr.append(id,...[date(t.createdAt),t.subject,t.client||'—',t.owner,t.status].map(value=>elem('td',value)));
   const actions=elem('td'),button=elem('button','Visualizar');button.type='button';button.className='s';button.onclick=()=>preview(t);actions.append(button);tr.append(actions);body.append(tr);
  }
  if(!visible.length){const tr=elem('tr'),td=elem('td',rows.length?'Nenhum resultado para a busca.':'Nenhum chamado criado neste período na base consultada.');td.colSpan=7;tr.append(td);body.append(tr);}
 }
 async function load(){
  const from=$('sqFrom').value,to=$('sqTo').value,g=++generation;rows=[];paint();summary.textContent='Consultando chamados pela data de criação…';
  try{
   const d=await get('support-created',{from,to});if(g!==generation||from!==$('sqFrom').value||to!==$('sqTo').value)return;
   rows=d.rows;paint();summary.textContent=(d.partial?'Pelo menos ':'')+rows.length+' chamado(s) criado(s) de '+from.split('-').reverse().join('/')+' a '+to.split('-').reverse().join('/')+'.'+(d.partial?' Limite de 1.000 registros atingido; reduza o período.':'')+' Fonte: base sincronizada do Movidesk.';
  }catch(e){if(g===generation){summary.textContent=e.message;rows=[];paint();}}
 }
 filter.oninput=paint;
 $('sqLoad').addEventListener('click',load);
 for(const id of ['sqFrom','sqTo'])$(id).addEventListener('change',()=>{generation++;rows=[];body.replaceChildren();summary.textContent='Período alterado. Clique em Atualizar indicadores para consultar os chamados criados.';});
 today.onclick=()=>{const value=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());$('sqFrom').value=value;$('sqTo').value=value;$('sqLoad').click();};
 document.addEventListener('audit:tabchange',e=>{if(e.detail?.tab==='support-quality')load();});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
