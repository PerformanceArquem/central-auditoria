// Visible copy and hidden correlation metadata, shared by every robot note.
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function robotNotePresentation(text){
 const markers=String(text).match(/CENTRAL-ROBOT-(?:NOTE:\d+:\d{4}-\d{2}-\d{2}|ESCALATION-48H)/g)||[];
 const visible=String(text).replace(/Mensagem automática autorizada/g,'').replace(/CENTRAL-ROBOT-(?:NOTE:\d+:\d{4}-\d{2}-\d{2}|ESCALATION-48H)/g,'').replace(/\n{3,}/g,'\n\n').trim();
 return {visible,html:visible.split(/\n\s*\n/).map(p=>'<p>'+escape(p).replace(/\n/g,'<br>')+'</p>').join('')+markers.map(m=>'<!--'+m+'-->').join('')};
}
export function comparableRobotText(value){
 return String(value||'').replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
}
export const isRobotCopy=value=>/CENTRAL-(?:ROBOT-NOTE|AUDITORIA-COBRANCA):|Mensagem automática autorizada|Alan\s*[—–-]\s*Qualidade\s*\|\s*Ticket Manager/i.test(String(value||''));
