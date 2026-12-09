// One consistent, paginated PDF representation for individual evidence and report packages.
export function makeChatPdf({ticket,subject='',collaborator='',reviewer='',date='',reviewId='',score=null,messages,details=''}){
 const Ctor=window.jspdf?.jsPDF;if(!Ctor)throw Error('Biblioteca PDF indisponível');
 if(!Array.isArray(messages)||!messages.length)throw Error('Não há interações para exportar');
 const doc=new Ctor({unit:'mm',format:'a4'}),w=doc.internal.pageSize.getWidth(),h=doc.internal.pageSize.getHeight(),m=14;
 let y=36;
 const clean=v=>String(v??'').replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[–—]/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/…/g,'...').replace(/[\uFE0E\uFE0F]/g,'').replace(/[^\x00-\xFF\n\t]/gu,c=>'[U+'+c.codePointAt(0).toString(16).toUpperCase()+']');
 const header=()=>{doc.setFillColor(32,59,104);doc.rect(0,0,w,27,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('ARQUEM | Gestão de Qualidade',m,11);doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text('Extrato de atendimento Movidesk | Chamado #'+clean(ticket),m,20);doc.setTextColor(35,52,72);y=36;};
 const next=()=>{doc.addPage();header();};
 const paragraph=(value,bold=false)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(10);for(const line of doc.splitTextToSize(clean(value),w-2*m)){if(y>h-22){next();doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(10);}doc.text(line,m,y);y+=5;}y+=2;};
 header();
 paragraph('Assunto: '+(subject||'Não informado'),true);
 paragraph('Avaliado: '+(collaborator||'Não informado')+' | Avaliador: '+(reviewer||'Não informado'));
 paragraph('Data da monitoria: '+(/^\d{4}-\d{2}-\d{2}$/.test(date)?date.split('-').reverse().join('/'):date||'Não informada')+' | Nota aprovada: '+(score??'Pendente'));
 paragraph('Monitoria: '+(reviewId||'Ainda não registrada'));
 paragraph('Extrato de ações do chamado. Início, fim e integridade do chat não confirmados.',true);
 if(details)paragraph(details);
 let lastDay='';
 for(const message of messages){
  const role=['agent','customer'].includes(message.participantRole)?message.participantRole:'unknown';
  const raw=String(message.at||''),d=new Date(raw),valid=!!raw&&Number.isFinite(d.getTime());
  const day=valid?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(d):'';
  const time=valid?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d):'Sem horário';
  if(day&&day!==lastDay){if(y>h-35)next();paragraph(day,true);lastDay=day;}
  const bw=(w-2*m)*(role==='unknown'?.82:.88),x=role==='agent'?w-m-bw:role==='customer'?m:(w-bw)/2;
  doc.setFont('helvetica','normal');doc.setFontSize(10);
  const lines=doc.splitTextToSize(clean(message.text),bw-8);
  const sender=clean(message.sender||'Participante não identificado');
  let offset=0;
  do{
   if(y>h-38)next();
   doc.setFont('helvetica','bold');doc.setFontSize(9);
   const title=doc.splitTextToSize(sender+' | '+time+(offset?' (continuação)':''),bw-8);
   const headHeight=title.length*4+6;
   const available=Math.floor((h-19-y-headHeight-5)/4.7);
   if(available<1){next();continue;}
   const chunk=lines.slice(offset,offset+available),height=headHeight+Math.max(1,chunk.length)*4.7+5;
   const color=role==='agent'?[198,228,202]:role==='customer'?[255,255,255]:[237,240,243];
   doc.setFillColor(...color);doc.setDrawColor(210,220,230);doc.roundedRect(x,y,bw,height,2,2,'FD');
   doc.setTextColor(45,65,86);doc.text(title,x+4,y+5);
   doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text(chunk.length?chunk:[''],x+4,y+headHeight);
   y+=height+3;offset+=chunk.length;
  }while(offset<lines.length);
 }
 const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setTextColor(90);doc.setFontSize(8);doc.text('Uso interno autorizado | Horários de Brasília | '+i+'/'+pages,m,h-8);}
 return doc;
}

