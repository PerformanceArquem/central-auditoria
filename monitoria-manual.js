// Source: approved monitoria-ai/rules.ts; preserve the channel-specific deductions.
export const VERSION='monitoria-suporte-2026-11-17';
export const RULES=[
  {
    "id": "R01",
    "code": "1.1",
    "block": 1,
    "name": "SLA de Primeira Resposta",
    "description": "O agente enviou a primeira saudação humana dentro de 1 minuto após a resposta do Chatbot?",
    "chat": {
      "points": 5,
      "partial": null
    },
    "voice": {
      "points": null,
      "partial": null
    }
  },
  {
    "id": "R02",
    "code": "1.2",
    "block": 1,
    "name": "Confirmação de dados (Nome e CNPJ)",
    "description": "O agente questionou o nome da pessoa em contato e o CNPJ quando necessário?",
    "chat": {
      "points": 5,
      "partial": null
    },
    "voice": {
      "points": 7.5,
      "partial": null
    }
  },
  {
    "id": "R03",
    "code": "1.3",
    "block": 1,
    "name": "Atualização Cadastral",
    "description": "Coletou os dados atualizados da empresa em caso de identificação de divergências? Alterou corretamente os dados, mantendo como solicitante o cadastro completo do cliente? (Ref: SUP 002)",
    "chat": {
      "points": 5,
      "partial": 2.5
    },
    "voice": {
      "points": 7.5,
      "partial": 4
    }
  },
  {
    "id": "R04",
    "code": "2.1",
    "block": 2,
    "name": "Sondagem e Investigação",
    "description": "O agente fez as perguntas corretas (módulo, rotina, mensagem de erro) para tirar a generalização da fala do cliente antes de supor o problema? (Ref: SUP 003)",
    "chat": {
      "points": 12.5,
      "partial": 7.5
    },
    "voice": {
      "points": 12.5,
      "partial": 7.5
    }
  },
  {
    "id": "R05",
    "code": "2.2",
    "block": 2,
    "name": "Passo a passo de resolução",
    "description": "O agente foi assertivo e seguro nas soluções propostas, demonstrando ter seguido instruções da Intranet ou da liderança?",
    "chat": {
      "points": 12.5,
      "partial": 7.5
    },
    "voice": {
      "points": 12.5,
      "partial": 7.5
    }
  },
  {
    "id": "R06",
    "code": "2.3",
    "block": 2,
    "name": "Uso Correto de Ferramentas de Contorno",
    "description": "O agente tomou a decisão correta ao usar Acesso Remoto ou Ligação Ativa? Critério: se o cliente era leigo/complexo, ele ligou ou acessou? Se acessou, usou o ArqDesk/RustDesk corretamente e deixou o atalho na área de trabalho? (Ref: SUP 004 e SUP 005)",
    "chat": {
      "points": 10,
      "partial": 5
    },
    "voice": {
      "points": 10,
      "partial": 5
    }
  },
  {
    "id": "R07",
    "code": "2.3",
    "block": 2,
    "name": "Regra de Tempo / Pausas",
    "description": "O agente manteve o cliente informado durante as pausas de pesquisa? Respeitou o limite de 10 minutos (chat) /  5 minutos (telefone) e atualizou o cliente a cada 5 minutos (chat) / 2 minutos (telefone)? (Ref: SUP 001)",
    "chat": {
      "points": 5,
      "partial": null
    },
    "voice": {
      "points": 5,
      "partial": null
    }
  },
  {
    "id": "R08",
    "code": "3.1",
    "block": 3,
    "name": "Solução integral",
    "description": "O atendimento foi finalizado após resolver, esclarecer e encaminhar tudo que foi proposto pelo cliente?",
    "chat": {
      "points": 10,
      "partial": 7
    },
    "voice": {
      "points": 10,
      "partial": 7
    }
  },
  {
    "id": "R09",
    "code": "3.2",
    "block": 3,
    "name": "Despedida/Encerramento da conversa",
    "description": "Questionou se há algo mais em que possa ajudar? Ao receber a resposta de que não há mais nada, se despediu de forma cordial e mantendo a Arquem à disposição? Em caso de inatividade, utilizou corretamente os scripts de 5 e 15 minutos dentro das regras?",
    "chat": {
      "points": 5,
      "partial": 3
    },
    "voice": {
      "points": 5,
      "partial": null
    }
  },
  {
    "id": "R10",
    "code": "4.1",
    "block": 4,
    "name": "Título do chamado",
    "description": "O agente utilizou o padrão [RB/ACO] - [DESCRIÇÃO] - [ID/NOME LOJA] corretamente?",
    "chat": {
      "points": 5,
      "partial": null
    },
    "voice": {
      "points": 5,
      "partial": null
    }
  },
  {
    "id": "R11",
    "code": "4.2",
    "block": 4,
    "name": "Coleta de evidências",
    "description": "Se era um erro novo ou material desatualizado, o agente coletou prints e/ou vídeos para a criação de Documentação Intranet? (Ref: SUP 006) OU Se houve escalação, o agente reuniu todas as evidências necessárias para abertura de chamado?",
    "chat": {
      "points": 10,
      "partial": null
    },
    "voice": {
      "points": 10,
      "partial": null
    }
  },
  {
    "id": "R12",
    "code": "4.3",
    "block": 4,
    "name": "Ação Pública e Macro",
    "description": "O agente preencheu o resumo claro e utilizando a macro correta? Caso não tenha utilizado macro, há todas as informações pertinentes ao atendimento e/ou escalação?",
    "chat": {
      "points": 5,
      "partial": null
    },
    "voice": {
      "points": 5,
      "partial": null
    }
  },
  {
    "id": "R13",
    "code": "4.2",
    "block": 4,
    "name": "Tabulação e Destino do Ticket",
    "description": "Os campos obrigatórios (Motivo, Serviço, Categoria, Produto, Módulo) foram preenchidos corretamente? O status final está correto?",
    "chat": {
      "points": 10,
      "partial": 7
    },
    "voice": {
      "points": 10,
      "partial": 7
    }
  }
];
export const CRITICAL=[{"code":"Z1","name":"Desrespeito","description":"Faltou com respeito, empatia ou cordialidade com o cliente."},{"code":"Z2","name":"Encerramento Indevido","description":"Encerrou o chat sem a confirmação do cliente ou sem respeitar a regra de inatividade (15 min totais). (Ref: SUP 001)"},{"code":"Z3","name":"Informação Prejudicial","description":"Informou ou executou ações indevidas que prejudicaram o cliente ou a Arquem (ex: alterou regras fiscais sem aval contábil)."},{"code":"Z4","name":"Negligência na Escalação","description":"Negligenciou uma escalação ou não abriu o chamado necessário, travando a operação do cliente."}];

export function calculate(channel, observations, critical=[]) {
 if(!['chat','voice'].includes(channel))throw Error('Canal inválido');
 const rules=RULES.filter(r=>r[channel].points!==null);
 const criteria=rules.map(r=>{
  const o=observations.find(o=>o.id===r.id)||{};
  const decision=o.decision||'nao_verificavel';
  if(!['conforme','parcial','nao_conforme','nao_verificavel','nao_aplicavel'].includes(decision))throw Error('Decisão inválida');
  if(decision==='parcial'&&r[channel].partial===null)throw Error('Parcial indisponível: '+r.id);
  const deducted=decision==='nao_conforme'?r[channel].points:decision==='parcial'?r[channel].partial:0;
  return {id:r.id,code:r.code,name:r.name,block:r.block,decision,deducted,maxDeduction:r[channel].points,
   evidence:String(o.evidence||'').trim().slice(0,600),reason:String(o.reason||'').trim().slice(0,450)};
 });
 const findings=CRITICAL.map(c=>{
  const o=critical.find(o=>o.code===c.code);
  return {...c,suspected:o?.suspected===true,reviewed:o?.reviewed===true,evidence:String(o?.evidence||'').trim().slice(0,600),reason:String(o?.reason||'').trim().slice(0,450)};
 });
 const criticalFlag=findings.some(c=>c.suspected);
 const scoreBeforeCritical=Math.max(0,100-criteria.reduce((s,c)=>s+c.deducted,0));
 const unverifiedCriteria=criteria.filter(c=>c.decision==='nao_verificavel').length;
 return {version:VERSION,channel,source:'manual',criteria,critical:findings,criticalFlag,
  scoreBeforeCritical,scoreSuggestion:criticalFlag?0:scoreBeforeCritical,
  totalCriteria:criteria.length,verifiedCriteria:criteria.filter(c=>!['nao_aplicavel','nao_verificavel'].includes(c.decision)).length,
  unverifiedCriteria,incomplete:unverifiedCriteria>0,provisional:true,requiresHumanApproval:true};
}

const BLOCKS=[
 [1,'Recepção e Identificação',15,'O cliente foi atendido rápido e reconhecido corretamente?'],
 [2,'Condução, Troubleshooting e CX',40,'Como o agente investigou o problema e lidou com o tempo do cliente?'],
 [3,'Finalização do atendimento',15,'O problema foi resolvido e o encerramento foi cordial e no padrão?'],
 [4,'Registro, Tabulação, Escalação e Conhecimento',30,'O registro foi feito corretamente para gerar dados confiáveis?']
];
const PARTIAL_NOTES={
 R03:'Alterou de forma incompleta ou diferente do documentado.',
 R04:'Fez algumas perguntas corretas, mas não todas.',
 R05:'Antes da solução correta, aplicou outra que não deveria.',
 R06:'Demorou demais ou não utilizou precisamente as ferramentas de contorno.',
 R08:'Resolveu parte da demanda, mas deixou questões em aberto.',
 R09:'Não se despediu corretamente, sem caracterizar encerramento indevido.',
 R13:'Algum campo foi preenchido incorretamente.'
};
const fmt=n=>Number(n).toLocaleString('pt-BR');
export function mountManual(container,channel,onChange) {
 container.replaceChildren();container.className='mon-sheet';container.style.cssText='flex-basis:100%;width:100%;min-width:0';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const css=el('style',`
 .mon-sheet{--ms-bg:#fff;--ms-line:#d9e2ee;--ms-text:#192d48;--ms-muted:#586a80;--ms-blue:#163b69;--ms-soft:#f4f7fb;color:var(--ms-text)}
 .mon-sheet *{box-sizing:border-box}.mon-sheet h3,.mon-sheet h4,.mon-sheet p{margin:0}
 .ms-head{padding:20px;background:var(--ms-blue);color:white;border-radius:10px 10px 0 0}
 .ms-head h3{color:#fff!important;font-size:18px;letter-spacing:.03em}.ms-head p{margin-top:6px;font-size:13px;color:#e0eafb}
 .ms-score{position:sticky;top:0;z-index:3;display:flex;gap:24px;flex-wrap:wrap;align-items:center;padding:14px 18px;background:var(--ms-bg);border:1px solid var(--ms-line);box-shadow:0 3px 8px #122b4810}
 .ms-score strong{font-size:26px;color:var(--ms-blue)}.ms-score span{font-size:13px}
 .ms-critical,.ms-block{margin-top:18px;border:1px solid var(--ms-line);border-radius:9px;overflow:hidden;background:var(--ms-bg)}
 .ms-band{padding:12px 15px;background:var(--ms-soft);border-bottom:1px solid var(--ms-line)}
 .ms-band h4{font-size:15px}.ms-band p{font-size:12px;color:var(--ms-muted);margin-top:5px}
 .ms-critical .ms-band{background:#fff3f0;color:#872b26}
 .ms-scroll{overflow-x:auto}.ms-table{border-collapse:collapse;width:100%;font-size:13px;min-width:760px}
 .ms-table th{font-size:11px;text-transform:uppercase;letter-spacing:.03em;background:var(--ms-soft);color:var(--ms-muted);text-align:left}
 .ms-table td,.ms-table th{padding:11px 10px;border-bottom:1px solid var(--ms-line);vertical-align:top}
 .ms-table td:first-child{width:50px}.ms-table td:nth-child(2){width:39%}
 .ms-table select{width:100%;min-width:140px;padding:8px;border:1px solid #b8c8dc;border-radius:6px;background:var(--ms-bg);color:var(--ms-text)}
 .ms-name{font-weight:650;display:block}.ms-description{font-size:12px;color:var(--ms-muted);margin-top:5px!important;line-height:1.45}
 .ms-weight,.ms-deduct{white-space:nowrap;font-variant-numeric:tabular-nums}.ms-deduct{font-weight:700}
 .ms-notes summary{cursor:pointer;color:#2459a0;font-size:12px}.ms-notes textarea{display:block;width:100%;min-width:180px;max-width:100%;margin-top:8px;padding:8px;border:1px solid #c7d4e3;border-radius:6px;background:var(--ms-bg);color:var(--ms-text)}
 .ms-notes label{display:block;font-size:12px;margin-top:8px}.ms-partial{font-size:11px;color:var(--ms-muted);margin-top:7px!important}
 .ms-total td{background:var(--ms-soft);font-weight:700}.ms-footer{padding:13px;font-size:12px;color:var(--ms-muted)}
 .ms-pending{color:#8a5a12}.ms-failed .ms-deduct{color:#a12c29}
 [data-theme="dark"] .mon-sheet,body.dark .mon-sheet{--ms-bg:#152235;--ms-line:#35465d;--ms-text:#e4edf9;--ms-muted:#afc0d5;--ms-soft:#1d3048}
 @media(max-width:650px){.ms-head{padding:14px}.ms-score{gap:12px;padding:10px}.ms-table{font-size:12px}}
 `);container.append(css);
 const head=el('header',undefined,'ms-head');head.append(el('h3','FORMULÁRIO DE MONITORIA DE ATENDIMENTO — SUPORTE'),el('p',(channel==='voice'?'Telefonia':'Chat')+' · Todos os atendimentos iniciam com nota 100. As infrações recebem os descontos da ficha.'));container.append(head);
 const scorebar=el('div',undefined,'ms-score');scorebar.setAttribute('role','status');
 const score=el('strong','100 / 100'),deductions=el('span','Descontos: 0'),progress=el('span',''),criticalStatus=el('span','');
 scorebar.append(score,deductions,progress,criticalStatus);container.append(scorebar);
 const observations=[],critical=[],rows=new Map(),totals=new Map();
 const update=()=>{
  const analysis=calculate(channel,observations,critical);
  score.textContent=fmt(analysis.scoreSuggestion)+' / 100';
  deductions.textContent='Descontos: '+fmt(100-analysis.scoreBeforeCritical);
  const pending=analysis.criteria.filter(r=>r.decision==='nao_verificavel').length;
  const criticalPending=critical.filter(c=>c.reviewed!==true).length;
  progress.textContent=(analysis.totalCriteria-pending)+' de '+analysis.totalCriteria+' critérios avaliados'+(pending?' · '+pending+' pendente(s)':'');
  progress.className=pending?'ms-pending':'';
  criticalStatus.textContent=analysis.criticalFlag?'Falha zeradora sinalizada · nota proposta 0':criticalPending?criticalPending+' fator(es) zerador(es) pendente(s)':'Fatores zeradores conferidos';
  for(const r of analysis.criteria){const view=rows.get(r.id);view.value.textContent=fmt(r.deducted);view.row.className=r.deducted?'ms-failed':'';}
  for(const [block,,weight] of BLOCKS){const sum=analysis.criteria.filter(r=>r.block===block).reduce((s,r)=>s+r.deducted,0);totals.get(block).textContent='Desconto: '+fmt(sum)+' · Pontos mantidos: '+fmt(weight-sum)+' / '+weight;}
  analysis.incomplete=analysis.incomplete||criticalPending>0;
  onChange(analysis);
 };
 const table=(section,headers)=>{
  const scroll=el('div',undefined,'ms-scroll'),t=el('table',undefined,'ms-table'),thead=el('thead'),tr=el('tr'),body=el('tbody');
  for(const h of headers)tr.append(el('th',h));thead.append(tr);t.append(thead,body);scroll.append(t);section.append(scroll);return body;
 };
 const markCellLabels=(row,labels)=>{Array.from(row.children).forEach((cell,i)=>{if(labels[i])cell.setAttribute('data-field-label',labels[i]);});};
 const band=(section,title,description)=>{const b=el('div',undefined,'ms-band');b.append(el('h4',title),el('p',description));section.append(b);};
 const notes=(r,item,partial)=>{
  const d=el('details',undefined,'ms-notes'),summary=el('summary','Observações');d.append(summary);
  const field=(label,key,max)=>{
   const lab=el('label',label),input=el('textarea');input.rows=2;input.maxLength=max;input.setAttribute('aria-label',label+' de '+r.name);lab.append(input);d.append(lab);
   input.oninput=()=>{item[key]=input.value;summary.textContent=(item.evidence||item.reason)?'Observações preenchidas':'Observações';update();};
  };
  field('Evidência','evidence',600);field('Justificativa','reason',450);
  if(partial)d.append(el('p','Parcial: '+partial,'ms-partial'));
  return d;
 };
 const zeradores=el('section',undefined,'ms-critical');band(zeradores,'FATORES ZERADORES — FALHAS CRÍTICAS','Marque Sim somente se a falha ocorreu. Uma falha sinalizada leva a nota proposta a zero e exige evidência e validação da Qualidade.');
 const cb=table(zeradores,['Código','Critério / O que avaliar','Ocorreu?','Desconto','Observações']);
 for(const c of CRITICAL){
  const item={code:c.code,suspected:false,reviewed:false,evidence:'',reason:''};critical.push(item);
  const tr=el('tr'),desc=el('td');desc.append(el('span',c.name,'ms-name'),el('p',c.description+(c.code==='Z2'?' Em telefonia, onde consta chat, leia-se ligação.':''),'ms-description'));
  const cell=el('td'),select=el('select');select.setAttribute('aria-label',c.code+' · '+c.name);
  for(const [value,text] of [['','Pendente'],['no','Não'],['yes','Sim']]){const o=el('option',text);o.value=value;select.append(o);}
  const value=el('td','0','ms-deduct');select.onchange=()=>{item.reviewed=select.value!=='';item.suspected=select.value==='yes';value.textContent=item.suspected?'100':'0';tr.className=item.suspected?'ms-failed':'';update();};cell.append(select);
  const obs=el('td');obs.append(notes(c,item));tr.append(el('td',c.code),desc,cell,value,obs);markCellLabels(tr,['Código','','Ocorreu?','Desconto','']);cb.append(tr);
 }container.append(zeradores);
 for(const [block,title,weight,focus] of BLOCKS){
  const section=el('section',undefined,'ms-block');band(section,'BLOCO '+block+': '+title+' (Peso: '+weight+'%)','Foco: '+focus);
  const body=table(section,['Código','Critério / O que avaliar','Integral','Parcial','Avaliação','Desconto','Observações']);
  for(const r of RULES.filter(r=>r.block===block&&r[channel].points!==null)){
   const item={id:r.id,decision:'nao_verificavel',evidence:'',reason:''};observations.push(item);
   const tr=el('tr'),desc=el('td');desc.append(el('span',r.name,'ms-name'),el('p',r.description,'ms-description'));
   const cell=el('td'),select=el('select');select.setAttribute('aria-label',r.name);
   const choices=[['nao_verificavel','Pendente'],['conforme','Conforme'],['nao_conforme','Não conforme']];
   if(r[channel].partial!==null)choices.push(['parcial','Parcial']);
   choices.push(['nao_aplicavel','Não aplicável']);
   for(const [value,text] of choices){const o=el('option',text);o.value=value;select.append(o);}
   select.onchange=()=>{item.decision=select.value;update();};cell.append(select);
   const value=el('td','0','ms-deduct'),obs=el('td');obs.append(notes(r,item,r[channel].partial===null?null:PARTIAL_NOTES[r.id]));
   tr.append(el('td',r.code),desc,el('td',fmt(r[channel].points),'ms-weight'),el('td',r[channel].partial===null?'—':fmt(r[channel].partial),'ms-weight'),cell,value,obs);
   markCellLabels(tr,['Código','','Integral','Parcial','Avaliação','Desconto','']);body.append(tr);rows.set(r.id,{row:tr,value});
  }
  const total=el('tr',undefined,'ms-total'),label=el('td','Subtotal do bloco');label.colSpan=2;const text=el('td');text.colSpan=5;total.append(label,text);body.append(total);totals.set(block,text);container.append(section);
 }
 container.append(el('p','A nota permanece provisória até a validação da Qualidade. Itens pendentes não significam conformidade. Informe as evidências antes de registrar descontos.','ms-footer'));
 update();
}
