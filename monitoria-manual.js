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
  return {...c,suspected:o?.suspected===true,evidence:String(o?.evidence||'').trim().slice(0,600)};
 });
 const criticalFlag=findings.some(c=>c.suspected);
 const scoreBeforeCritical=Math.max(0,100-criteria.reduce((s,c)=>s+c.deducted,0));
 const unverifiedCriteria=criteria.filter(c=>c.decision==='nao_verificavel').length;
 return {version:VERSION,channel,source:'manual',criteria,critical:findings,criticalFlag,
  scoreBeforeCritical,scoreSuggestion:criticalFlag?0:scoreBeforeCritical,
  totalCriteria:criteria.length,verifiedCriteria:criteria.filter(c=>!['nao_aplicavel','nao_verificavel'].includes(c.decision)).length,
  unverifiedCriteria,incomplete:unverifiedCriteria>0,provisional:true,requiresHumanApproval:true};
}
export function mountManual(container,channel,onChange) {
 container.replaceChildren();
 container.style.cssText='flex-basis:100%;width:100%;min-width:0';
 const intro=document.createElement('p');
 intro.textContent='Avaliação manual · '+(channel==='voice'?'Voz':'Chat')+'. Preencha cada critério e registre evidências dos descontos. A nota começa em 100. Não verificável mantém o item pendente. Falhas críticas exigem evidência e aprovação da Qualidade.';
 container.append(intro);
 const observations=[],critical=[];
 const update=()=>onChange(calculate(channel,observations,critical));
 for(const r of RULES.filter(r=>r[channel].points!==null)){
  const row=document.createElement('fieldset');row.style.cssText='margin:10px 0;padding:12px;border:1px solid #ccd8e5;border-radius:8px';
  const title=document.createElement('legend');title.textContent=r.code+' · '+r.name+' (desconto: '+r[channel].points.toLocaleString('pt-BR')+')';
  const description=document.createElement('p');description.textContent=r.description;
  const select=document.createElement('select');select.setAttribute('aria-label',r.name);
  const choices=[['nao_verificavel','Não verificável / pendente'],['conforme','Conforme'],['nao_conforme','Não conforme'],['nao_aplicavel','Não aplicável']];
  if(r[channel].partial!==null)choices.push(['parcial','Parcial (desconto '+r[channel].partial.toLocaleString('pt-BR')+')']);
  for(const [value,label] of choices){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}
  const evidence=document.createElement('textarea');evidence.maxLength=600;evidence.rows=3;evidence.style.cssText='display:block;width:100%;box-sizing:border-box;margin-top:8px;resize:vertical';evidence.placeholder='Evidência: trecho do chat, minuto da gravação ou registro conferido';evidence.setAttribute('aria-label','Evidência de '+r.name);
  const reason=document.createElement('textarea');reason.maxLength=450;reason.rows=3;reason.style.cssText='display:block;width:100%;box-sizing:border-box;margin-top:8px;resize:vertical';reason.placeholder='Justificativa / observação';reason.setAttribute('aria-label','Justificativa de '+r.name);
  const item={id:r.id,decision:'nao_verificavel',evidence:'',reason:''};observations.push(item);
  select.onchange=()=>{item.decision=select.value;update();};
  evidence.oninput=()=>{item.evidence=evidence.value;update();};
  reason.oninput=()=>{item.reason=reason.value;update();};
  row.append(title,description,select,evidence,reason);container.append(row);
 }
 for(const c of CRITICAL){
  const row=document.createElement('fieldset');const label=document.createElement('label');const check=document.createElement('input');check.type='checkbox';
  label.append(check,document.createTextNode(c.code+' · '+c.name+' — possível falha zeradora'));
  const detail=document.createElement('p');detail.textContent=c.description;
  const evidence=document.createElement('textarea');evidence.maxLength=600;evidence.placeholder='Evidência da ocorrência crítica';evidence.setAttribute('aria-label','Evidência de '+c.name);
  const item={code:c.code,suspected:false,evidence:''};critical.push(item);
  check.onchange=()=>{item.suspected=check.checked;update();};evidence.oninput=()=>{item.evidence=evidence.value;update();};
  row.append(label,detail,evidence);container.append(row);
 }
 update();
}
