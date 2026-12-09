// Read-only chat-style rendering; all provider text goes through textContent.
export function mountChatView(root,view){
 const doc=root.ownerDocument;
 const node=(tag,cls,value)=>{const el=doc.createElement(tag);if(cls)el.className=cls;if(value!=null)el.textContent=String(value);return el;};
 root.replaceChildren();root.hidden=!view;
 if(!view)return;
 const style=node('style',null,`
 .mon-chat{border:1px solid #d3dde8;border-radius:9px;overflow:hidden;color:#24354b;background:#f5f7f9}
 .mon-chat-head{padding:12px 15px;background:#e9eef4;border-bottom:1px solid #ccd8e3}
 .mon-chat-head strong{display:block;font-size:15px}.mon-chat-head small{display:block;margin-top:4px;color:#52637c}
 .mon-chat-stream{padding:12px;display:flex;flex-direction:column;gap:8px;max-height:560px;overflow:auto}
 .mon-chat-row{display:flex;flex-direction:column;width:100%;align-items:flex-start}
 .mon-chat-row.agent{align-items:flex-end}.mon-chat-row.unknown{align-items:center}
 .mon-chat-bubble{width:88%;max-width:900px;padding:9px 12px;border:1px solid #d3dbe2;border-radius:6px;background:#fff;overflow-wrap:anywhere}
 .mon-chat-row.agent .mon-chat-bubble{background:#c6e4ca;border-color:#b5d9bb}
 .mon-chat-row.unknown .mon-chat-bubble{width:78%;background:#edf0f3;color:#475569}
 .mon-chat-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;color:#405269;margin-bottom:5px}
 .mon-chat-text{white-space:pre-wrap;font-size:13px;line-height:1.5}
 .mon-chat-day{text-align:center;font-size:11px;color:#52637c;padding:8px}
 .mon-chat-foot{padding:9px 12px;font-size:11px;color:#52637c;border-top:1px solid #d3dde8}
 @media(max-width:620px){.mon-chat-bubble{width:95%}.mon-chat-row.unknown .mon-chat-bubble{width:92%}}
 `);
 const panel=node('div','mon-chat'),head=node('div','mon-chat-head');
 head.append(node('strong',null,'Chamado #'+view.ticket+' — '+(view.subject||'Conversa do atendimento')),node('small',null,view.messages.length+' interações · extrato Movidesk'));
 const stream=node('div','mon-chat-stream');stream.setAttribute('role','region');stream.setAttribute('aria-label','Mensagens do atendimento');stream.tabIndex=0;
 let lastDay='';
 for(const m of view.messages){
   const raw=String(m.at||'');const date=new Date(raw);
   const valid=!!raw&&Number.isFinite(date.getTime());
   const day=valid?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(date):'';
   const time=valid?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date):'Sem horário';
   if(day&&day!==lastDay){stream.append(node('div','mon-chat-day',day));lastDay=day;}
   const role=['customer','agent'].includes(m.participantRole)?m.participantRole:'unknown';
   const row=node('div','mon-chat-row '+role),bubble=node('div','mon-chat-bubble'),meta=node('div','mon-chat-meta');
   meta.append(node('strong',null,m.sender||'Participante não identificado'),node('span',null,time));
   bubble.append(meta,node('div','mon-chat-text',m.text||''));row.append(bubble);stream.append(row);
 }
 panel.append(head,stream,node('div','mon-chat-foot','Extrato de ações do chamado, não necessariamente o chat integral. Registros sem autoria identificada aparecem centralizados. Horários em Brasília quando disponíveis.'));
 root.append(style,panel);
}
