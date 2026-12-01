export function polishRobotCopy(input){
 let text=String(input);
 const hasQueue=/Está na fila |está na fila /.test(text);
 const unassigned=/ainda não possui um responsável definido|não possui responsável definido/.test(text);
 const overdue=/previsão de solução vencida desde/.test(text);
 const noRecord=/não possui registro de acompanhamento desde a abertura/.test(text);
 const waiting=/último apontamento foi realizado em|retomar o contato com o cliente/.test(text);
 const preventive=text.includes('A previsão de solução vence nas próximas 24 horas.');
 text=text.replace(/Na conferência deste chamado, identificamos os seguintes pontos:\n((?:• [^\n]+(?:\n|$))+)/g,(_all,block)=>{
  const reasons=block.trim().split('\n').map(s=>s.replace(/^• /,''));
  const queue=reasons.find(s=>/^Está na fila /.test(s));
  const idle=reasons.find(s=>/^Está há \d+ dias? úteis? sem registro de acompanhamento, com último registro em /.test(s));
  const q=queue?.match(/^Está na fila (.+?) há (\d+) (dias? úteis?), desde (\d{2}\/\d{2}\/\d{4})\.$/);
  const i=idle?.match(/^Está há (\d+) (dias? úteis?) sem registro de acompanhamento, com último registro em (\d{2}\/\d{2}\/\d{4})\.$/);
  const paragraphs=[];
  if(q&&i)paragraphs.push('Passando para acompanharmos juntos este chamado. Notamos que ele está na fila '+q[1]+' desde '+q[4]+' ('+q[2]+' '+q[3]+') e que a última atualização foi em '+i[3]+' (há '+i[1]+' '+i[2]+').');
  else if(q)paragraphs.push('Passando para acompanharmos juntos este chamado. Vimos por aqui que ele está na fila '+q[1]+' desde '+q[4]+' ('+q[2]+' '+q[3]+').');
  else if(i)paragraphs.push('Acompanhando este chamado, vimos que a última atualização foi em '+i[3]+' (há '+i[1]+' '+i[2]+').');
  for(const reason of reasons){
   if((q&&reason===queue)||(i&&reason===idle))continue;
   const opened=reason.match(/^Ainda não possui registro de acompanhamento desde a abertura em (\d{2}\/\d{2}\/\d{4})\.$/);
   const due=reason.match(/^Está com a previsão de solução vencida desde (\d{2}\/\d{2}\/\d{4})\.$/);
   if(opened)paragraphs.push('Dando uma olhada neste chamado, vimos que ele ainda não tem registros de acompanhamento desde que foi aberto em '+opened[1]+'.');
   else if(due)paragraphs.push((q?'Além disso, a previsão de solução venceu em ':'Passando para alinharmos este chamado, pois notamos que a previsão de solução venceu em ')+due[1]+'.');
   else if(reason==='Ainda não possui um responsável definido.')paragraphs.push('Vimos que este chamado ainda está sem um responsável definido.');
   else paragraphs.push('O chamado '+reason.charAt(0).toLowerCase()+reason.slice(1));
  }
  return paragraphs.join(' ')+'\n';
 });
 if(unassigned)text=text.replace('Olá, equipe! Tudo bem?','Olá, equipe! Tudo bem por aí?');
 let request='Você consegue nos atualizar sobre como está o andamento por aí e quais são os próximos passos?';
 if(hasQueue&&/última atualização foi em/.test(text))request='Você poderia compartilhar como está o status atual e quais são os próximos passos previstos?';
 else if(noRecord)request='Você consegue atualizar como está o andamento dele e nos informar os próximos passos?';
 if(unassigned)request='Vocês conseguem verificar a demanda e direcionar para alguém assumir o acompanhamento?';
 text=text.replace('Poderia, por gentileza, atualizar o andamento do chamado e informar os próximos passos?',request)
 .replace('Poderia, por gentileza, nos atualizar sobre o andamento e verificar a possibilidade de ajustar a previsão?','Como estão as coisas com essa demanda? Se puder nos atualizar sobre o andamento e ajustar a nova data de previsão no chamado, ajuda bastante!')
 .replace(/Poderiam, por gentileza, verificar a situação e direcionar o chamado para acompanhamento\?(?: Pedimos também que verifiquem a previsão de solução\.)?/g,'Vocês conseguem verificar a demanda e direcionar para alguém assumir o acompanhamento?')
 .replace('O chamado não possui responsável definido. Solicitamos à equipe que verifique a atribuição.','Vimos que este chamado ainda está sem um responsável definido.');
 text=text.replace(/O último apontamento foi realizado em (\d{2}\/\d{2}\/\d{4}), há (\d+) (dias? úteis)\./g,(_m,date,n,days)=>(hasQueue?'O último apontamento foi feito em ':'Acompanhando este chamado, vimos que o último apontamento foi feito em ')+date+' (há '+n+' '+days+').')
 .replace('Poderia, por gentileza, verificar a possibilidade de retomar o contato com o cliente e atualizar o chamado?','Você consegue verificar a possibilidade de retomar o contato com o cliente e registrar o retorno por aqui?')
 .replace('Caso já tenha ocorrido algum contato, pedimos que registre as informações.','Caso já tenha falado com ele, é só atualizar o chamado com as novidades.')
 .replace('Também não identificamos uma previsão definida.','Além disso, vimos que ele ainda está sem uma data de previsão. Se puder definir uma previsão de acompanhamento por aqui, agradecemos!')
 .replace(' Pedimos também que seja definida uma previsão de acompanhamento.','')
 .replace(' Pedimos também que seja revisada a previsão.',overdue?' Vale revisar também a previsão do chamado.':'')
 .replace(/A previsão cadastrada é para (\d{2}\/\d{2}\/\d{4}), daqui a (\d+) (dias?(?: úteis)?)\./g,(_m,date,n,days)=>'A previsão atual está marcada para '+date+' (daqui a '+n+' '+days+'). Vale dar uma revisada para confirmar se essa data faz sentido mesmo.');
 if(unassigned&&!hasQueue){
  const line='Vimos que este chamado ainda está sem um responsável definido.';
  const ask='Vocês conseguem verificar a demanda e direcionar para alguém assumir o acompanhamento?';
  text=text.replace(line,'').replace(ask,line+'\n\n'+ask);
 }
 const notice='A previsão de solução vence nas próximas 24 horas. Por gentileza, verifique o andamento e atualize a previsão se necessário.';
 if(preventive){
  text=text.replace(notice,'');
  const reminder='Um lembrete rápido: a previsão de solução deste chamado vence nas próximas 24 horas.';
  if(!hasQueue&&!overdue&&!waiting&&!unassigned&&!noRecord)text=text.replace(request,reminder+'\n\nVocê consegue verificar como está o andamento e, se precisar, já atualizar a previsão por aqui?');
  else text=text.replace('Se precisar de apoio para dar continuidade, estamos à disposição.',reminder+'\n\nSe precisar de apoio para dar continuidade, estamos à disposição.');
 }
 const oldEscalation='A previsão está vencida há pelo menos 48 horas; situação sinalizada para revisão da gestão.';
 if(text.includes(oldEscalation)){
  text=text.replace(oldEscalation,'');
  text=text.replace('Se precisar de apoio para dar continuidade, estamos à disposição.','Como a previsão está vencida há pelo menos 48 horas, sugerimos uma revisão conjunta com a gestão.\n\nSe precisar de apoio para dar continuidade, estamos à disposição.');
 }
 text=text.replace('Se precisar de apoio para dar continuidade, estamos à disposição.','Se houver algum bloqueio ou se precisar de qualquer apoio nosso para destravar a demanda, é só avisar!')
 .replace('Agradecemos pela parceria!','Obrigado pela parceria.')
 .replace('Obrigado pela parceria!','Obrigado pela parceria.');
 if(!text.includes('Abraços,'))text=text.replace('Alan — Qualidade | Ticket Manager','Abraços,\n\nAlan — Qualidade | Ticket Manager');
 return text.replace(/\n{3,}/g,'\n\n');
}
// Visible copy and hidden correlation metadata, shared by every robot note.
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function robotNotePresentation(text,{polish=true}={}){
 if(polish)text=polishRobotCopy(text);
 const markers=String(text).match(/CENTRAL-ROBOT-(?:NOTE:\d+:\d{4}-\d{2}-\d{2}|ESCALATION-48H)/g)||[];
 const visible=String(text).replace(/Mensagem automática autorizada/g,'').replace(/CENTRAL-ROBOT-(?:NOTE:\d+:\d{4}-\d{2}-\d{2}|ESCALATION-48H)/g,'').replace(/\n{3,}/g,'\n\n').trim();
 return {visible,html:visible.split(/\n\s*\n/).map(p=>'<p>'+escape(p).replace(/\n/g,'<br>').replace(/^Alan — Qualidade \| Ticket Manager$/,'<strong>Alan</strong> — Qualidade | Ticket Manager')+'</p>').join('')+markers.map(m=>'<!--'+m+'-->').join('')};
}
export function comparableRobotText(value){
 return String(value||'').replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
}
export const isRobotCopy=value=>/CENTRAL-(?:ROBOT-NOTE|AUDITORIA-COBRANCA):|Mensagem automática autorizada|Alan\s*[—–-]\s*Qualidade\s*\|\s*Ticket Manager/i.test(String(value||''));
