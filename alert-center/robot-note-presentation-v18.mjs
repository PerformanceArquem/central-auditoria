export function polishRobotCopy(input){
 let text=String(input);
 text=text.replace(/Na conferência deste chamado, identificamos os seguintes pontos:\n((?:• [^\n]+(?:\n|$))+)/g,(_all,block)=>{
  const reasons=block.trim().split('\n').map(s=>s.replace(/^• /,''));
  const queue=reasons.find(s=>/^Está na fila /.test(s));
  const idle=reasons.find(s=>/^Está há \d+ dias? úteis? sem registro de acompanhamento, com último registro em /.test(s));
  const q=queue?.match(/^Está na fila (.+?) há (\d+) (dias? úteis?), desde (\d{2}\/\d{2}\/\d{4})\.$/);
  const i=idle?.match(/^Está há (\d+) (dias? úteis?) sem registro de acompanhamento, com último registro em (\d{2}\/\d{2}\/\d{4})\.$/);
  const paragraphs=[];
  if(q)paragraphs.push('Durante nosso acompanhamento, identificamos que este chamado permanece na fila '+q[1]+' desde '+q[4]+' ('+q[2]+' '+q[3]+').');
  else paragraphs.push('No acompanhamento de rotina, verificamos os registros deste chamado.');
  if(i)paragraphs.push('O último registro de atualização é de '+i[3]+' ('+i[1]+' '+i[2]+').');
  for(const reason of reasons){
   if((q&&reason===queue)||(i&&reason===idle))continue;
   paragraphs.push('O chamado '+reason.charAt(0).toLowerCase()+reason.slice(1));
  }
  return paragraphs.join(' ')+'\n';
 });
 return text.replace('Se precisar de apoio para dar continuidade, estamos à disposição.','Se houver algum impedimento ou precisar de apoio para dar continuidade, estamos à disposição.').replace('Agradecemos pela parceria!','Obrigado pela parceria!');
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
