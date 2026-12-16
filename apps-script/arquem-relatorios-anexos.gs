/**
 * ARQUEM · Módulo complementar dos relatórios executivos.
 *
 * Este arquivo integra o MESMO projeto Apps Script que
 * central-auditoria-emails-completo.gs. Todas as rotinas internas usam o
 * prefixo arquemExec para evitar colisões com funções do pacote principal.
 * O doPost e a autenticação permanecem exclusivamente no arquivo principal.
 * O gerador principal delega a criação dos anexos a
 * arquemInternalCreateReportAttachments_(); o HTML executivo é disponibilizado
 * por arquemEmailHtmlExecutivo_().
 *
 * Não copiar um segundo doPost nem publicar este módulo isoladamente.
 * A validação real ainda exige execução manual autorizada no Apps Script;
 * este commit não executa Apps Script, Drive ou envio de e-mails.
 */
/**
 * Teste local do Apps Script — não envia e-mail e não usa dados reais.
 * No editor do Apps Script, selecione arquemExecTesteAnexosSemEnvio e clique Executar.
 * O teste cria/exporta arquivos temporários e os envia à lixeira.
 * Exige permissões Drive, Docs, Sheets e UrlFetch.
 *
 * Só anuncie o recurso "capabilities" depois deste teste passar e depois
 * de validar a opção attachments no fluxo real de envio com um teste autorizado.
 */
/**
 * Executar manualmente no editor Apps Script antes de habilitar anexos.
 * Valida o modelo timbrado, gera PDF/Excel de exemplo e NAO envia e-mails.
 * O registro de aprovacao perde validade se o modelo for editado depois.
 */
function arquemExecValidarPublicacaoSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const props=PropertiesService.getScriptProperties();
  const id=String(props.getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID')||'').trim();
  if(!id)throw new Error('Configure ARQUEM_PAPEL_TIMBRADO_DOC_ID antes de validar o papel timbrado.');
  const file=DriveApp.getFileById(id);
  if(file.getMimeType()!==MimeType.GOOGLE_DOCS)
    throw new Error('O modelo de papel timbrado precisa ser um Google Docs acessivel.');
  const doc=DocumentApp.openById(id);
  if(!doc.getBody())throw new Error('Nao foi possivel ler o corpo do modelo de papel timbrado.');
  const result=arquemExecTesteAnexosSemEnvio();
  if(result.ok!==true || result.sent!==false || result.files.length!==2)
    throw new Error('Os anexos nao passaram na validacao sem envio.');
  props.setProperties({
    ARQUEM_ATTACHMENTS_VALIDATED:'true',
    ARQUEM_ATTACHMENTS_VALIDATED_AT:new Date().toISOString(),
    ARQUEM_ATTACHMENTS_VALIDATED_TEMPLATE_ID:id
  },false);
  return {ok:true,sent:false,template:'Modelo corporativo validado',files:result.files};
}
/**
 * Homologação completa e independente para o relatório da Keila.
 * Deve ser executada manualmente no editor Apps Script com a conta autorizada.
 * Não chama qualquer serviço de envio de e-mail.
 * Só grava confirmação após PDF e XLSX reais terem sido gerados.
 */
function arquemExecHomologarKeilaSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const props=PropertiesService.getScriptProperties();
  const base=arquemExecValidarPublicacaoSemEnvio();
  if(base.ok!==true || base.sent!==false)throw new Error('Validação corporativa não confirmada');
  const keila=arquemExecTesteKeilaSemEnvio();
  if(keila.ok!==true || keila.sent!==false || !Array.isArray(keila.files) ||
     keila.files.length!==2 || keila.hasProductionFlow!==true ||
     keila.entradasSaidasOnly!==true)
    throw new Error('Relatório da Keila não passou na homologação PDF/XLSX');
  props.setProperties({
    ARQUEM_KEILA_FLOW_VALIDATED_AT:new Date().toISOString(),
    ARQUEM_KEILA_FLOW_VALIDATED_TEMPLATE_ID:props.getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID') || '',
    ARQUEM_KEILA_FLOW_VALIDATED_VERSION:'arquem-6-keila-flow-only'
  },false);
  return {ok:true,sent:false,homologatedWithoutSend:true,productionReady:false,files:keila.files};
}
/**
 * Homologacao das permissoes individuais SEM envio de e-mail.
 * Execute uma vez depois de instalar a versao 4 e de validar o modelo timbrado.
 * O gerador recusa abas vedadas e verifica PDF/XLSX antes de liberar o recurso.
 */
function arquemHomologarSecoesSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const props=PropertiesService.getScriptProperties();
  const template=String(props.getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID')||'').trim();
  if(!template)throw new Error('Modelo timbrado obrigatorio para homologar as secoes.');
  const approved=arquemExecValidarPublicacaoSemEnvio();
  if(approved.ok!==true || approved.sent!==false)
    throw new Error('Anexos corporativos ainda nao homologados.');
  const packet={
    schema:'arquem-mail-v1',title:'TESTE SEM ENVIO - Permissoes individuais',
    from:'2026-11-02',to:'2026-11-08',
    partial:false,historicalIncomplete:false,
    metrics:{minutes:480,appointments:1,tickets:1},
    reportSections:{daily_detail:false,customers:false,activities:false},
    collaborators:[],
    daily:[{date:'2026-11-05',person:'Colaborador demonstrativo',sector:'Suporte',minutes:480}],
    customers:[{name:'Empresa demonstrativa',minutes:480,tickets:1}],
    activities:[{name:'Atividade demonstrativa',minutes:480}],
    tickets:[]
  };
  const files=arquemInternalCreateReportAttachments_(packet);
  if(!Array.isArray(files)||files.length!==2)throw new Error('Anexos personalizados incompletos.');
  const pdf=files.find(x=>x.getContentType()==='application/pdf');
  const excel=files.find(x=>String(x.getName()).endsWith('.xlsx'));
  if(!pdf||!excel||pdf.getBytes().length<2000||excel.getBytes().length<1500)
    throw new Error('PDF ou Excel personalizado invalido.');
  props.setProperties({
    ARQUEM_SECTIONS_VALIDATED_AT:new Date().toISOString(),
    ARQUEM_SECTIONS_VALIDATED_TEMPLATE_ID:template,
    ARQUEM_SECTIONS_VALIDATED_VERSION:'arquem-4-report-sections'
  },false);
  return {ok:true,sent:false,sectionPermissionsSupported:true,
    files:files.map(x=>({name:x.getName(),bytes:x.getBytes().length}))};
}
/**
 * Retornado pelo doPost apos a validacao do segredo existente.
 * Nao anuncia anexos como prontos so porque o ID do modelo existe.
 */
function arquemExecCapacidadesAnexos_() {
  const props=PropertiesService.getScriptProperties();
  const id=String(props.getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID')||'').trim();
  const checkedId=props.getProperty('ARQUEM_ATTACHMENTS_VALIDATED_TEMPLATE_ID');
  const checkedAt=Date.parse(props.getProperty('ARQUEM_ATTACHMENTS_VALIDATED_AT')||'');
  let ready=false;
  if(id && checkedId===id && Number.isFinite(checkedAt)){
    try{
      const file=DriveApp.getFileById(id);
      ready=file.getMimeType()===MimeType.GOOGLE_DOCS &&
        checkedAt>=file.getLastUpdated().getTime();
    }catch(_){ready=false;}
  }
  const sectionsAt=Date.parse(props.getProperty('ARQUEM_SECTIONS_VALIDATED_AT')||'');
  const sectionPermissionsSupported=ready &&
    props.getProperty('ARQUEM_SECTIONS_VALIDATED_VERSION')==='arquem-4-report-sections' &&
    props.getProperty('ARQUEM_SECTIONS_VALIDATED_TEMPLATE_ID')===id &&
    Number.isFinite(sectionsAt) &&
    sectionsAt>=DriveApp.getFileById(id).getLastUpdated().getTime();
  return {sucesso:true,attachmentsVersion:'arquem-6-keila-flow-only',formats:['pdf','xlsx'],
    postCloseAdjustmentsSupported:ready&&props.getProperty('ARQUEM_TIMING_VALIDATED_VERSION')==='arquem-post-close-v1',
    sectionPermissionsSupported,
    csatNotesReady:ready &&
      props.getProperty('ARQUEM_CSAT_VALIDATED_VERSION')==='arquem-7-csat-notas' &&
      props.getProperty('ARQUEM_CSAT_VALIDATED_TEMPLATE_ID')===id &&
      Number.isFinite(Date.parse(props.getProperty('ARQUEM_CSAT_VALIDATED_AT')||'')) &&
      Date.parse(props.getProperty('ARQUEM_CSAT_VALIDATED_AT')||'')>=DriveApp.getFileById(id).getLastUpdated().getTime(),
    paperTemplateConfigured:ready,
    keilaProductionReady:ready &&
      props.getProperty('ARQUEM_KEILA_FLOW_VALIDATED_VERSION')==='arquem-6-keila-flow-only' &&
      props.getProperty('ARQUEM_KEILA_FLOW_VALIDATED_TEMPLATE_ID')===id &&
      Number.isFinite(Date.parse(props.getProperty('ARQUEM_KEILA_FLOW_VALIDATED_AT')||'')) &&
      Date.parse(props.getProperty('ARQUEM_KEILA_FLOW_VALIDATED_AT')||'')>=DriveApp.getFileById(id).getLastUpdated().getTime()};
}

/**
 * Homologação específica do relatório da Keila.
 * Usa dados fictícios e nunca chama doPost, MailApp ou GmailApp.
 * Gera PDF e XLSX temporários, confere os arquivos e os descarta.
 */
function arquemExecTesteKeilaSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const packet={
    schema:'arquem-mail-v1',
    title:'Homologação — Entradas e Saídas da Produção — Keila',
    from:'2026-11-02',to:'2026-11-08',
    partial:false,historicalIncomplete:false,
    metrics:{entered:2,exited:1},
    productionFlow:{entered:2,exited:1,movements:[
      {id:'101001',direction:'entry',at:'2026-11-05T12:05:00.000Z',
        subject:'Chamado fictício de teste 1',client:'Cliente demonstrativo',
        fromTeam:'Inteligência',toTeam:'Produção - CPO',
        responsible:'Pessoa demonstrativa',actor:'Agente demonstrativo'},
      {id:'101002',direction:'entry',at:'2026-11-05T12:10:00.000Z',
        subject:'Chamado fictício de teste 2',client:'Cliente demonstrativo',
        fromTeam:'Suporte',toTeam:'Produção - CPO',
        responsible:'Pessoa demonstrativa',actor:'Agente demonstrativo'},
      {id:'101001',direction:'exit',at:'2026-11-05T16:45:00.000Z',
        subject:'Chamado fictício de teste 1',client:'Cliente demonstrativo',
        fromTeam:'Produção - CPO',toTeam:'Sucesso do Cliente',
        responsible:'Outra pessoa demonstrativa',actor:'Agente demonstrativo'}
    ]},
    collaborators:[],daily:[],customers:[],activities:[],forecastVariances:[],tickets:[]
  };
  const safePacket=arquemPrepararPacoteKeila_(packet);
  if(Object.keys(safePacket.productionFlow).sort().join(',')!=='entered,exited' ||
     JSON.stringify(safePacket).includes('101001') || JSON.stringify(safePacket).includes('Cliente demonstrativo'))
    throw new Error('Keila: pacote ainda contém dados individuais de movimentação.');
  const attachments=arquemInternalCreateReportAttachments_(safePacket);
  if(!Array.isArray(attachments)||attachments.length!==2)throw new Error('O teste Keila deve criar PDF e XLSX.');
  const pdf=attachments.find(b=>b.getContentType()==='application/pdf');
  const xlsx=attachments.find(b=>b.getName().endsWith('.xlsx'));
  if(!pdf||!xlsx||pdf.getBytes().length<2000||xlsx.getBytes().length<1500)
    throw new Error('Homologação Keila: PDF ou Excel ausente/vazio.');
  const outcome={ok:true,sent:false,report:'Keila - Rastreabilidade da Produção',
    hasProductionFlow:true,entradasSaidasOnly:true,individualDetailsExcluded:true,
    files:attachments.map(b=>{
      const bytes=b.getBytes();
      return {name:b.getName(),type:b.getContentType(),bytes:bytes.length,
        base64:Utilities.base64Encode(bytes)};
    })};
  console.log(JSON.stringify({...outcome,files:outcome.files.map(({base64,...meta})=>meta)}));
  return outcome;
}

/**
 * Validação independente do CSAT 8–10 nos anexos.
 * Usa dados fictícios, não envia e-mails e elimina os arquivos temporários.
 */
function arquemTesteCSATSemEnvio() {
  const ratings=[
    {date:'2026-11-11',ticketId:'101901',collaborator:'Atendente demonstrativo A',channel:'chat',score:7,source:'movidesk'},
    {date:'2026-11-11',ticketId:'101902',collaborator:'Atendente demonstrativo B',channel:'voz',score:8,source:'movidesk'},
    {date:'2026-11-11',ticketId:'101903',collaborator:'Atendente demonstrativo C',channel:'chat',score:10,source:'manual'}
  ];
  const positives=ratings.filter(x=>x.score>=8&&x.score<=10).length;
  if(positives!==2)throw new Error('CSAT: nota 8 deve contar como positiva');
  const packet={
    schema:'arquem-mail-v1',title:'HOMOLOGAÇÃO SEM ENVIO — CSAT Suporte',
    from:'2026-11-11',to:'2026-11-11',partial:false,historicalIncomplete:false,
    metrics:{minutes:120,appointments:3,tickets:3},csat:{excelente:2,total:3,csatPercent:66.67},
    csatRatings:ratings,collaborators:[],daily:[],customers:[],activities:[],tickets:[],forecastVariances:[]
  };
  const files=arquemInternalCreateReportAttachments_(packet);
  if(!Array.isArray(files)||files.length!==2 ||
    !files.some(x=>x.getContentType()==='application/pdf'&&x.getBytes().length>2000) ||
    !files.some(x=>x.getName().endsWith('.xlsx')&&x.getBytes().length>1500))
    throw new Error('CSAT: exportação PDF e Excel não validada');
  return {ok:true,sent:false,positiveNotes:positives,totalNotes:ratings.length,
    files:files.map(x=>({name:x.getName(),bytes:x.getBytes().length}))};
}
/**
 * Registra a aprovação do novo CSAT depois de gerar anexos reais, sem enviar e-mail.
 */
function arquemHomologarCSATSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const props=PropertiesService.getScriptProperties();
  const corp=arquemExecValidarPublicacaoSemEnvio();
  if(corp.ok!==true||corp.sent!==false)throw new Error('Papel timbrado corporativo não validado');
  const check=arquemTesteCSATSemEnvio();
  if(check.ok!==true||check.sent!==false||check.positiveNotes!==2)
    throw new Error('CSAT 8–10 não homologado');
  props.setProperties({
    ARQUEM_CSAT_VALIDATED_VERSION:'arquem-7-csat-notas',
    ARQUEM_CSAT_VALIDATED_AT:new Date().toISOString(),
    ARQUEM_CSAT_VALIDATED_TEMPLATE_ID:props.getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID')||''
  },false);
  return {ok:true,sent:false,csatNotesReady:true,files:check.files};
}
function arquemExecTesteAnexosSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const packet={
    schema:'arquem-mail-v1',title:'Relatório de validação — Produção',
    from:'2026-11-02',to:'2026-11-08',partial:true,historicalIncomplete:true,
    metrics:{minutes:5962,appointments:171,tickets:40},
    collaborators:[{name:'Colaborador demonstrativo',sector:'Produção - CPO',
      minutes:480,minimumMinutes:384,targetMinutes:480,minimumGap:0,targetGap:0,
      ruleSource:'Referência padrão'}],
    daily:[{date:'2026-11-06',person:'Colaborador demonstrativo',sector:'Produção - CPO',
      minutes:480,referenceMinutes:480,minimumMinutes:384,status:'Meta atingida'}],
    tickets:[{id:'100769',client:'Empresa demonstrativa',owner:'Responsável demonstrativo',
      status:'Fila',ageDays:45,url:'https://arquem.movidesk.com/Ticket/Edit/100769'}],
    customers:[{name:'Empresa demonstrativa',minutes:5962,tickets:9,appointments:171},
      {name:'Outra empresa demonstrativa',minutes:1820,tickets:3,appointments:22}],
    activities:[{name:'Correção',minutes:3200},{name:'Melhoria',minutes:2762}]
  };
  if(arquemExecH_(3964)!=='66:04:00' ||
     Math.abs(arquemExecExcelHora_(3964)*1440-3964)>0.000001)
    throw new Error('Formato de horas incorreto');
  const files=arquemInternalCreateReportAttachments_(packet);
  if(files.length!==2)throw new Error('Esperados 2 anexos');
  const pdf=files.find(b=>b.getContentType()==='application/pdf');
  const xlsx=files.find(b=>b.getName().endsWith('.xlsx'));
  if(!pdf||!xlsx||pdf.getBytes().length<2000||xlsx.getBytes().length<1500)
    throw new Error('Arquivo inválido ou vazio: confira permissões e exportações');
  const result={ok:true,sent:false,files:files.map(b=>({
    name:b.getName(),type:b.getContentType(),bytes:b.getBytes().length
  }))};
  console.log(JSON.stringify(result));
  return result;
}
function arquemHomologarAjustesSemEnvio() {
  // Defense in depth: internal Apps Script functions are globally invocable.
  arquemExigirProjetoHomologacaoIsolado_();
  const packet={schema:'arquem-mail-v1',title:'HOMOLOGAÇÃO SEM ENVIO — Ajustes posteriores',from:'2026-11-11',to:'2026-11-11',
    metrics:{minutes:60,appointments:1,tickets:1},collaborators:[],daily:[],customers:[],activities:[],tickets:[],
    timing:{notice:'As horas permanecem na data do trabalho. A identificação posterior não comprova quando a pessoa registrou o apontamento.',adjustments:[
      {date:'2026-11-10',person:'Pessoa demonstrativa',ticketId:'101901',previousMinutes:60,currentMinutes:90,deltaMinutes:30,observedAt:'2026-11-12T12:00:00Z',inCurrentPeriod:false},
      {date:'2026-11-10',person:'Pessoa demonstrativa',ticketId:'101902',previousMinutes:60,currentMinutes:30,deltaMinutes:-30,observedAt:'2026-11-12T12:00:00Z',inCurrentPeriod:false}
    ]}};
  const files=arquemInternalCreateReportAttachments_(packet);
  if(files.length!==2||!files.some(x=>x.getContentType()==='application/pdf'&&x.getBytes().length>2000)||!files.some(x=>x.getName().endsWith('.xlsx')&&x.getBytes().length>1500))throw new Error('Ajustes posteriores: arquivos não homologados');
  PropertiesService.getScriptProperties().setProperty('ARQUEM_TIMING_VALIDATED_VERSION','arquem-post-close-v1');
  const result={ok:true,sent:false,postCloseAdjustmentsSupported:true,files:files.map(x=>({name:x.getName(),bytes:x.getBytes().length}))};
  console.log(JSON.stringify(result));return result;
}

/**
 * Integração no doPost existente: depois de validar o segredo atual,
 * faça a checagem de capacidade antes da rotina que envia e-mails.
 * NÃO ative o anúncio de capacidades se o teste local não passou.
 *
 * const data=JSON.parse(e.postData.contents);
 * if(!validarTokenDoProjeto_(data.token)) return respostaDeErroExistente_();
 * if(data.action==='capabilities') return ContentService.createTextOutput(
 *   JSON.stringify(arquemExecCapacidadesAnexos_())
 * ).setMimeType(ContentService.MimeType.JSON);
 *
 * // Depois, no bloco de envio já autorizado:
 * const anexos=data.reportData?arquemInternalCreateReportAttachments_(data.reportData):[];
 * GmailApp.sendEmail(data.email,data.assunto,data.texto,{
 *   htmlBody:data.html||undefined,attachments:anexos
 * });
 * return ContentService.createTextOutput(JSON.stringify({
 *   sucesso:true,anexos:anexos.length
 * })).setMimeType(ContentService.MimeType.JSON);
 *
 * Reutilize a validação de token e o tratamento de erros do seu doPost atual.
 * Não copie funções de autenticação fictícias deste comentário.
 */
// Politica corporativa: retirar identificadores tecnicos antes de criar anexos.
function arquemExecSanearPacote_(value) {
  if(typeof value==='string')
    return value.replace(/\b(?:supabase|vercel|google\s+apps\s+script|postgresql|postgres)\b/gi,'plataforma interna');
  if(Array.isArray(value))return value.map(arquemExecSanearPacote_);
  if(value && typeof value==='object'){
    const safe={};
    Object.keys(value).forEach(k=>safe[k]=arquemExecSanearPacote_(value[k]));
    return safe;
  }
  return value;
}
function arquemPrepararPacoteKeila_(packet) {
  if(!packet || !packet.productionFlow) throw new Error('Fluxo da Keila ausente');
  const count=function(value){
    if(value===null||value===undefined||String(value).trim()==='')return null;
    const n=Number(value);
    return Number.isSafeInteger(n)&&n>=0?n:null;
  };
  const entered=count(packet.productionFlow.entered), exited=count(packet.productionFlow.exited);
  if(entered===null||exited===null)
    throw new Error('Totais de entradas/saídas ausentes ou inválidos');
  const safe=Object.assign({},packet);
  safe.productionFlow={entered,exited};
  safe.metrics={entered,exited};
  // O relatório de fluxo da Keila é estritamente agregado: não transportar
  // destaques, riscos, recomendações ou planos de ação de outros relatórios.
  ['collaborators','daily','tickets','customers','activities','forecastVariances',
   'productionWorkload','productionQuality','csatRatings','timing','riskMatrix',
   'actionPlan','recommendations'].forEach(k=>safe[k]=[]);
  delete safe.csat;
  safe.reportSections={daily_detail:false,customers:false,activities:false};
  return safe;
}
const arquemInternalCreateReportAttachments_ = (function () {
  return function (packet) {
  if (!packet || packet.schema !== 'arquem-mail-v1') throw new Error('Pacote de relatório inválido');
  packet=arquemExecSanearPacote_(packet);
  // Defense in depth: even a stale or malformed sender must not leak revoked
  // sections in PDF tables, Excel tabs, charts, or serialized attachments.
  const permissions=packet.reportSections||{};
  if(permissions && typeof permissions==='object'){
    if(permissions.daily_detail===false)packet.daily=[];
    if(permissions.customers===false)packet.customers=[];
    if(permissions.activities===false)packet.activities=[];
  }
  if(packet.productionFlow) packet=arquemPrepararPacoteKeila_(packet);
  const title = String(packet.title || 'Relatório gerencial').slice(0,120);
  const from = String(packet.from || ''), to = String(packet.to || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new Error('Datas inválidas');
  const rows = [
    packet.collaborators || [], packet.daily || [], packet.tickets || [],
    packet.customers || [], packet.activities || [], packet.csatRatings || [], (packet.timing&&packet.timing.adjustments)||[]
  ];
  if (rows.some(arr => !Array.isArray(arr) || arr.length > 500))
    throw new Error('Limite de dados excedido para anexos');
  if (rows.reduce((sum,arr)=>sum+arr.length,0)>950)
    throw new Error('Quantidade total de linhas excede o limite seguro dos anexos');
  const keep = [];
  try {
    const pdf = arquemExecPdf_(packet, keep);
    const xlsx = arquemExecXlsx_(packet, keep);
    const base = 'ARQUEM_' + arquemExecFilename_(title) + '_' + from + '_a_' + to;
    pdf.setName(base + '.pdf');
    xlsx.setName(base + '.xlsx');
    const bytes=pdf.getBytes().length+xlsx.getBytes().length;
    if(bytes>18*1024*1024)throw new Error('Arquivos maiores que 18 MB: reduzir período do relatório');
    return [pdf, xlsx];
  } finally {
    keep.forEach(id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (_) {} });
  }
  };
})();


/**
 * Matriz corporativa independente de responsável: testa cada área configurada
 * nos quatro ciclos de relatório. Usa somente dados sintéticos e não envia e-mail.
 * ARQUEM_CORPORATE_REPORT_AREAS deve conter a lista oficial completa em JSON.
 */
function arquemTesteRelatoriosCorporativosSemEnvio() {
  arquemExigirProjetoHomologacaoIsolado_();
  const props=PropertiesService.getScriptProperties();
  const raw=String(props.getProperty('ARQUEM_CORPORATE_REPORT_AREAS')||'').trim();
  if(!raw)throw new Error('Configure ARQUEM_CORPORATE_REPORT_AREAS com a lista oficial de áreas em JSON.');
  let areas;
  try{areas=JSON.parse(raw);}catch(_){throw new Error('ARQUEM_CORPORATE_REPORT_AREAS precisa ser um JSON válido.');}
  if(!Array.isArray(areas)||!areas.length||areas.some(x=>typeof x!=='string'||!x.trim())||
     new Set(areas.map(x=>x.trim().toLowerCase())).size!==areas.length)
    throw new Error('A lista de áreas precisa conter nomes válidos e sem duplicidade.');
  const periods=[
    {type:'diario',from:'2026-12-01',to:'2026-12-01'},
    {type:'semanal',from:'2026-11-30',to:'2026-12-06'},
    {type:'mensal',from:'2026-11-01',to:'2026-11-30'},
    {type:'anual',from:'2026-01-01',to:'2026-12-31'}
  ];
  const results=[];
  for(const area of areas){
    for(const period of periods){
      const packet={
        schema:'arquem-mail-v1',
        title:'Homologação corporativa — '+area.trim()+' — '+period.type,
        from:period.from,to:period.to,partial:false,historicalIncomplete:false,
        metrics:{minutes:480,appointments:1,tickets:1},
        collaborators:[{name:'Colaborador demonstrativo',sector:area.trim(),
          minutes:480,minimumMinutes:384,targetMinutes:480,minimumGap:0,targetGap:0,
          ruleSource:'Referência de homologação'}],
        daily:[{date:period.to,person:'Colaborador demonstrativo',sector:area.trim(),
          minutes:480,referenceMinutes:480,minimumMinutes:384,status:'Meta de homologação'}],
        customers:[{name:'Empresa demonstrativa',minutes:480,tickets:1,appointments:1}],
        activities:[{name:'Atividade demonstrativa',minutes:480}],
        tickets:[{id:'HML-CORP-001',client:'Empresa demonstrativa',
          owner:'Responsável demonstrativo',status:'Homologação',ageDays:0}],
        forecastVariances:[],csatRatings:[],collaboratorsSummary:[]
      };
      const files=arquemInternalCreateReportAttachments_(packet);
      const pdf=Array.isArray(files)&&files.find(x=>x.getContentType()==='application/pdf');
      const xlsx=Array.isArray(files)&&files.find(x=>String(x.getName()).endsWith('.xlsx'));
      const emailHtml=arquemEmailHtmlExecutivo_(packet);
      if(!pdf||!xlsx||pdf.getBytes().length<2000||xlsx.getBytes().length<1500)
        throw new Error('Falha na geração PDF/XLSX: '+area+' / '+period.type);
      if(typeof emailHtml!=='string'||!emailHtml.includes('ARQUEM SISTEMAS')||
         !emailHtml.includes(period.from)||!emailHtml.includes(period.to))
        throw new Error('Falha no resumo executivo do e-mail: '+area+' / '+period.type);
      results.push({area:area.trim(),period:period.type,formats:['pdf','xlsx','email-html'],
        emailHtmlValidated:true,
        files:files.map(x=>({name:x.getName(),type:x.getContentType(),bytes:x.getBytes().length}))});
    }
  }
  return {ok:true,sent:false,productionReady:false,areas:areas.map(x=>x.trim()),
    periods:periods.map(x=>x.type),cases:results.length,results};
}

/** Registra a homologação geral somente após todos os casos da matriz passarem. */
function arquemHomologarRelatoriosCorporativosSemEnvio() {
  arquemExigirProjetoHomologacaoIsolado_();
  const props=PropertiesService.getScriptProperties();
  const base=arquemExecValidarPublicacaoSemEnvio();
  if(base.ok!==true||base.sent!==false)
    throw new Error('A validação-base de PDF/XLSX e do modelo corporativo precisa passar.');
  const matrix=arquemTesteRelatoriosCorporativosSemEnvio();
  const expected=matrix.areas.length*4;
  if(matrix.ok!==true||matrix.sent!==false||matrix.productionReady!==false||
     matrix.cases!==expected||matrix.results.length!==expected)
    throw new Error('A matriz corporativa não foi concluída integralmente.');
  props.setProperties({
    ARQUEM_CORPORATE_REPORTS_VALIDATED_AT:new Date().toISOString(),
    ARQUEM_CORPORATE_REPORTS_VALIDATED_TEMPLATE_ID:props.getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID')||'',
    ARQUEM_CORPORATE_REPORTS_VALIDATED_VERSION:'arquem-corporate-matrix-v1',
    ARQUEM_CORPORATE_REPORTS_VALIDATED_AREAS:JSON.stringify(matrix.areas),
    ARQUEM_CORPORATE_REPORTS_VALIDATED_PERIODS:JSON.stringify(matrix.periods)
  },false);
  return {ok:true,sent:false,productionReady:false,cases:matrix.cases,
    areas:matrix.areas,periods:matrix.periods};
}

function arquemExecFilename_(str) {
  return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-zA-Z0-9_-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,55);
}
function arquemExecCell_(v) {
  const s = String(v == null ? '' : v);
  // Sheets string cells can contain formula-looking text; neutralize it.
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s.slice(0,600);
}
function arquemExecH_(minutes) {
  const m = Math.max(0,Math.round(Number(minutes)||0));
  return String(Math.floor(m/60)).padStart(2,'0') +
    ':' + String(m%60).padStart(2,'0') + ':00';
}
// Excel: número em frações de dia, não texto. Permite SOMA e mantém
// horas acumuladas acima de 24h com o formato [h]:mm:ss.
function arquemExecExcelHora_(minutes) {
  return Math.max(0,Math.round(Number(minutes)||0))/1440;
}
function arquemExecFormatarHoras_(sheet,columns,totalRows) {
  if(!totalRows)return;
  columns.forEach(col=>sheet.getRange(2,col,totalRows,1).setNumberFormat('[h]:mm:ss'));
}

// Aplica tamanho/orientação e margens via Google Docs API (medidas em pontos).
// O Docs API é usado porque DocumentApp não oferece controle confiável de orientação.
function arquemExecApplyPdfPageSetup_(documentId, layout) {
  const size=String(layout.pageSize||'A4').toUpperCase();
  const orientation=String(layout.orientation||'landscape').toLowerCase();
  const dimensions=size==='A4'?{w:595.28,h:841.89}:{w:612,h:792};
  const width=orientation==='landscape'?dimensions.h:dimensions.w;
  const height=orientation==='landscape'?dimensions.w:dimensions.h;
  const m=layout.margins||{};
  const pt=function(v,fallback){const n=Number(v);return isFinite(n)?Math.max(0,Math.min(180,n)):fallback;};
  const body={
    requests:[{updateDocumentStyle:{
      documentStyle:{
        pageSize:{width:{magnitude:width,unit:'PT'},height:{magnitude:height,unit:'PT'}},
        marginTop:{magnitude:pt(m.top,94),unit:'PT'},
        marginRight:{magnitude:pt(m.right,26),unit:'PT'},
        marginBottom:{magnitude:pt(m.bottom,48),unit:'PT'},
        marginLeft:{magnitude:pt(m.left,26),unit:'PT'}
      },
      fields:'pageSize,marginTop,marginRight,marginBottom,marginLeft'
    }}]
  };
  const response=UrlFetchApp.fetch('https://docs.googleapis.com/v1/documents/'+
    encodeURIComponent(documentId)+':batchUpdate',{
      method:'post',contentType:'application/json',
      headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},
      payload:JSON.stringify(body),muteHttpExceptions:true
    });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)
    throw new Error('Configuração de página PDF V2 falhou: HTTP '+response.getResponseCode());
  return {pageSize:size,orientation:orientation,width:width,height:height,margins:layout.margins};
}
function arquemExecApplyPdfFooter_(doc, packet) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  if(!v2)return false;
  const cfg=v2.pdf.layout.footer||{};
  if(!cfg.includePeriod&&!cfg.includeConfidentiality&&!cfg.includePageNumber)return false;
  const footer=doc.getFooter()||doc.addFooter();
  const parts=[];
  if(cfg.includePeriod)parts.push('Período: '+String(packet.from||'')+' a '+String(packet.to||''));
  if(cfg.includeConfidentiality)parts.push('Uso interno • Confidencial');
  // DocumentApp/Docs API não expõem um campo dinâmico de número de página.
  // Não inserir texto estático que possa ser confundido com paginação real.
  const p=footer.appendParagraph(parts.join('  |  '));
  p.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  p.editAsText().setFontFamily(v2.pdf.fontFamily).setFontSize(8).setForegroundColor(v2.pdf.bodyColor);
  return true;
}
function arquemExecAddActionPlanBand_(body, packet) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  if(!v2||!v2.pdf.layout.footer.actionPlanBand)return arquemExecAddHeading_(body,'Plano de ação',packet);
  const table=body.appendTable([['PLANO DE AÇÃO']]);
  const cell=table.getCell(0,0);
  cell.setBackgroundColor(v2.pdf.layout.tables.headerFill);
  cell.setPaddingTop(7).setPaddingBottom(7).setPaddingLeft(9).setPaddingRight(9);
  cell.editAsText().setFontFamily(v2.pdf.fontFamily).setFontSize(v2.pdf.layout.sectionHeading.size)
    .setBold(true).setForegroundColor(v2.pdf.layout.tables.headerText);
  body.appendParagraph('');
  return table;
}
function arquemExecApplyExcelNumberFormats_(ss, packet) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  if(!v2)return false;
  const formats=v2.excel.layout.numberFormats;
  ss.getSheets().forEach(function(sheet){
    const rows=sheet.getLastRow(),cols=sheet.getLastColumn();
    if(rows<2||!cols)return;
    const headers=sheet.getRange(1,1,1,cols).getDisplayValues()[0];
    headers.forEach(function(label,index){
      const h=String(label||'').toLowerCase();
      const col=index+1;
      if(/hora|jornada|mínimo|minimo|diferença|diferenca/.test(h))return;
      let format=null;
      if(/%|percentual|índice|indice|csat/.test(h))format=formats.percentage;
      else if(/data|identificado em|prazo/.test(h))format=formats.date;
      else if(/média|media|nota|valor unitário/.test(h))format=formats.decimal;
      else if(/chamados|apontamentos|avaliações|avaliacoes|quantidade|entradas|saídas|saidas|saldo/.test(h))format=formats.integer;
      if(format)sheet.getRange(2,col,rows-1,1).setNumberFormat(format);
    });
  });
  return true;
}
function arquemExecPreferredChartType_(packet, fallback, isFlow) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  const preferred=v2&&v2.excel.layout.charts&&v2.excel.layout.charts.preferred;
  const allowed=Array.isArray(preferred)?preferred.map(x=>String(x).toLowerCase()):[];
  const candidates=isFlow?
    ['doughnut'].concat(allowed.filter(x=>x!=='doughnut')):
    allowed.filter(x=>x!=='doughnut').concat(['column','bar','line']);
  const selected=candidates.find(x=>['column','bar','doughnut','line'].indexOf(x)>=0);
  return selected||fallback;
}

function arquemExecAddHeading_(body, str, packet) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  const p=body.appendParagraph(String(str));
  p.setHeading(DocumentApp.ParagraphHeading.HEADING2);
  const text=p.editAsText();
  text.setForegroundColor(v2?v2.pdf.headingColor:'#173b65');
  if(v2) {
    text.setFontFamily(v2.pdf.fontFamily);
    text.setFontSize(v2.pdf.layout.sectionHeading.size);
    if(String(v2.pdf.layout.sectionHeading.weight).toLowerCase()==='bold')text.setBold(true);
  }
  return p;
}
// Papel timbrado: tabelas legiveis em impressao e na tela.
function arquemExecEstilizarTabelaPdf_(table, packet) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  const header=v2?v2.pdf.layout.tables.headerFill:'#173b65';
  const headerText=v2?v2.pdf.layout.tables.headerText:'#FFFFFF';
  const grid=v2?v2.pdf.layout.tables.grid:'#D9E2EC';
  const body=v2?v2.pdf.bodyColor:'#263d59';
  const plain=v2?v2.pdf.backgroundColor:'#ffffff';
  const alternate=v2?v2.pdf.alternateRowColor:'#f3f7fc';
  const rows=table.getNumRows();
  for(let i=0;i<rows;i++){
    const row=table.getRow(i);
    for(let j=0;j<row.getNumCells();j++){
      const cell=row.getCell(j);
      cell.setBackgroundColor(i===0?header:((!v2||v2.pdf.layout.tables.alternateRows)&&i%2===0?alternate:plain));
      cell.setPaddingTop(4).setPaddingBottom(4).setPaddingLeft(5).setPaddingRight(5);
      try { cell.setAttributes({BORDER_COLOR:grid,BORDER_WIDTH:0.5}); } catch (ignored) { /* fallback: Docs default grid */ }
      const text=cell.editAsText();
      text.setFontSize(v2?v2.pdf.layout.body.size:9);
      if(v2)text.setFontFamily(v2.pdf.fontFamily);
      if(i===0)text.setForegroundColor(headerText).setBold(true);
      else text.setForegroundColor(body);
    }
  }
  return table;
}
/**
 * Camada visual executiva ARQUEM — PDF e Excel.
 * Usa exclusivamente métricas presentes no pacote; não cria indicadores,
 * faixas de risco, responsáveis ou prazos que não tenham vindo da origem.
 */
function arquemMetricasExecutivas_(p) {
  const m=p.metrics||{};
  if(p.productionFlow){
    const e=Number(p.productionFlow.entered)||0, s=Number(p.productionFlow.exited)||0;
    return [
      ['ENTRADAS',String(e)],['SAÍDAS',String(s)],
      ['SALDO DO PERÍODO',String(e-s)],['PERÍODO',String(p.from||'')+' a '+String(p.to||'')]
    ];
  }
  const hours=Number(m.minutes)||0;
  const quality=Array.isArray(p.productionQuality)?p.productionQuality:[];
  const ratings=quality.reduce((n,x)=>n+(Number(x.ratings)||0),0);
  const excellent=quality.reduce((n,x)=>n+(Number(x.excellent)||0),0);
  return [
    ['HORAS APONTADAS',arquemExecH_(hours)],
    ['APONTAMENTOS',String(Number(m.appointments)||0)],
    ['CHAMADOS TRABALHADOS',String(Number(m.tickets)||0)],
    ['COLABORADORES',String((Array.isArray(p.collaborators)&&p.collaborators.length?p.collaborators:quality).length)]
  ];
}

/** Projeções únicas compartilhadas entre PDF e Excel; não recalculam métricas. */
function arquemExecDistribution_(p) {
  if(p.productionFlow) return {
    kind:'flow', title:'Participação de entradas e saídas da Produção',
    rows:[['Fluxo','Quantidade'],
      ['Entradas',Number(p.productionFlow.entered)||0],
      ['Saídas',Number(p.productionFlow.exited)||0]]
  };
  if((p.customers||[]).length) return {
    kind:'customers', title:'Distribuição de horas por empresa',
    rows:[['Empresa','Horas'],...p.customers.slice(0,12).map(x=>[
      String(x.name||'Empresa'),Number(x.minutes||0)/60])]
  };
  if((p.activities||[]).length) return {
    kind:'activities', title:'Distribuição de horas por atividade',
    rows:[['Atividade','Horas'],...p.activities.slice(0,12).map(x=>[
      String(x.name||'Atividade'),Number(x.minutes||0)/60])]
  };
  return {kind:'none',title:'',rows:[]};
}
function arquemExecRiskRows_(p) {
  return [['Risco','Probabilidade','Impacto','Nível','Evidência','Tratamento','Responsável','Prazo'],
    ...(Array.isArray(p.riskMatrix)?p.riskMatrix.slice(0,30):[]).map(x=>[
      x.risk,x.probability,x.impact,x.level,x.evidence,x.action,x.owner,x.dueDate
    ].map(v=>v==null?'':String(v)))];
}
function arquemExecActionRows_(p) {
  return [['Ação','Prioridade','Responsável','Prazo','Status','Evidência','Resultado esperado','Observações'],
    ...(Array.isArray(p.actionPlan)?p.actionPlan.slice(0,50):[]).map(x=>[
      x.action,x.priority,x.owner,x.dueDate,x.status,x.evidence,x.expectedResult,x.notes
    ].map(v=>v==null?'':String(v)))];
}

/** Resumo do e-mail derivado das mesmas projeções e fontes dos anexos. */
function arquemExecEmailSummary_(p) {
  const riskRows=arquemExecRiskRows_(p).slice(1);
  const actionRows=arquemExecActionRows_(p).slice(1);
  const recommendations=Array.isArray(p.recommendations)?p.recommendations:[];
  return {
    distribution:arquemExecDistribution_(p),
    risks:riskRows.slice(0,5), riskTotal:riskRows.length,
    actions:actionRows.slice(0,5), actionTotal:actionRows.length,
    recommendations:recommendations.slice(0,5), recommendationTotal:recommendations.length
  };
}
function arquemAddExecutivePdfOverview_(body,p) {
  const v2=arquemReportTemplateStylesV2_(p);
  const navy=v2?v2.pdf.titleColor:'#082B55', blue=v2?v2.pdf.headingColor:'#124A83';
  const teal=v2?v2.excel.accentFill:'#08A6B8', pale='#EAF2F8', amber='#F2A900';
  const title=body.appendParagraph('ARQUEM SISTEMAS  |  CENTRAL DE AUDITORIA');
  title.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.editAsText().setBold(true).setFontSize(10).setForegroundColor(teal);
  if(v2) title.editAsText().setFontFamily(v2.pdf.fontFamily);
  const heading=body.appendParagraph(String(p.title||'Relatório Executivo de Auditoria'));
  heading.setHeading(DocumentApp.ParagraphHeading.TITLE);
  heading.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  heading.editAsText().setBold(true).setFontSize(v2?v2.pdf.layout.title.size:22).setForegroundColor(navy);
  if(v2) heading.editAsText().setFontFamily(v2.pdf.fontFamily);
  const period=body.appendParagraph('PERÍODO  '+String(p.from||'')+'  A  '+String(p.to||'')+
    (p.partial?'   •   DADOS PARCIAIS':''));
  period.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  period.editAsText().setFontSize(10).setForegroundColor(v2?v2.pdf.bodyColor:'#52677D');
  const cards=arquemMetricasExecutivas_(p);
  const cardCfg=v2?v2.pdf.layout.indicatorCards:{columns:4,gap:8,accentTopBorder:true};
  // Google Docs não oferece raio de borda em células de tabela; borderRadius é
  // validado e preservado no contrato, com fallback visual quadrado no PDF.
  const cardColumns=String(cardCfg.layout||'horizontal')==='vertical'?1:
    Math.max(1,Math.min(cards.length,Number(cardCfg.columns)||4));
  const cardRows=[];
  for(let start=0;start<cards.length;start+=cardColumns){
    const group=cards.slice(start,start+cardColumns);
    cardRows.push(group.map(()=>''),group.map(x=>x[0]),group.map(x=>x[1]));
  }
  const table=body.appendTable(cardRows);
  for(let start=0;start<cards.length;start+=cardColumns){
    const group=cards.slice(start,start+cardColumns),baseRow=(start/cardColumns)*3;
    for(let col=0;col<group.length;col++){
      const accent=table.getCell(baseRow,col),label=table.getCell(baseRow+1,col),value=table.getCell(baseRow+2,col);
      accent.setBackgroundColor(cardCfg.accentTopBorder?(v2?v2.brand.colors.accent:teal):navy);
      accent.setPaddingTop(2).setPaddingBottom(2);
      label.setBackgroundColor(navy);value.setBackgroundColor(pale);
      [label,value].forEach(cell=>cell.setPaddingTop(cardCfg.gap).setPaddingBottom(cardCfg.gap)
        .setPaddingLeft(Math.max(2,cardCfg.gap/2)).setPaddingRight(Math.max(2,cardCfg.gap/2))
        .setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER));
      label.editAsText().setFontSize(8).setBold(true)
        .setForegroundColor(v2?v2.pdf.layout.tables.headerText:'#FFFFFF');
      value.editAsText().setFontSize(15).setBold(true).setForegroundColor(blue);
      if(v2){label.editAsText().setFontFamily(v2.pdf.fontFamily);value.editAsText().setFontFamily(v2.pdf.fontFamily);}
    }
  }
  body.appendParagraph('');
  if(p.partial||p.historicalIncomplete){
    const note=body.appendParagraph('ATENÇÃO  •  Há limitações de cobertura ou sincronização neste período; interpretar os resultados conforme as observações metodológicas.');
    note.editAsText().setBold(true).setForegroundColor(amber);
  }
  const distribution=arquemExecDistribution_(p);
  if(distribution.rows.length>1){
    const flowChart=distribution.kind==='flow';
    let chartData=Charts.newDataTable()
      .addColumn(Charts.ColumnType.STRING,distribution.rows[0][0])
      .addColumn(Charts.ColumnType.NUMBER,distribution.rows[0][1]);
    distribution.rows.slice(1).forEach(row=>chartData.addRow(row));
    chartData=chartData.build();
    const builder=flowChart?Charts.newPieChart():Charts.newBarChart();
    builder.setDataTable(chartData).setDimensions(560,270).setTitle(distribution.title);
    if(flowChart){
      builder.setOption('pieHole',0.62).setOption('pieSliceText','percentage')
        .setOption('legend',{position:'right'}).setOption('colors',[blue,teal]);
    } else builder.setLegendPosition(Charts.Position.NONE);
    body.appendImage(builder.build().getAs('image/png'));
  }
  if(Array.isArray(p.riskMatrix)&&p.riskMatrix.length){
    arquemExecAddHeading_(body,'Matriz de riscos',p);
    const riskRows=arquemExecRiskRows_(p);
    arquemExecEstilizarTabelaPdf_(body.appendTable(riskRows),p);
  }
  if(Array.isArray(p.actionPlan)&&p.actionPlan.length){
    arquemExecAddActionPlanBand_(body,p);
    const actionRows=arquemExecActionRows_(p);
    arquemExecEstilizarTabelaPdf_(body.appendTable(actionRows),p);
  }
  if(Array.isArray(p.recommendations)&&p.recommendations.length){
    arquemExecAddHeading_(body,'Análise e recomendações',p);
    p.recommendations.slice(0,12).forEach(x=>body.appendListItem(String(x.text||x)));
  }
  body.appendHorizontalRule();
  const section=body.appendParagraph('VISÃO EXECUTIVA E DETALHAMENTO');
  section.setHeading(DocumentApp.ParagraphHeading.HEADING1);
  section.editAsText().setForegroundColor(navy).setBold(true);
}
function arquemAddExecutiveExcelDashboard_(ss,p) {
  const v2=arquemReportTemplateStylesV2_(p);
  const navy=v2?v2.excel.layout.title.fill:'#082B55', blue=v2?v2.excel.layout.sectionHeader.fill:'#124A83';
  const titleFont=v2?v2.excel.layout.title.fontColor:'#FFFFFF';
  const sectionFont=v2?v2.excel.layout.sectionHeader.fontColor:'#FFFFFF';
  const teal=v2?v2.excel.indicatorCards.accent:'#08A6B8', pale=v2?v2.excel.indicatorCards.fill:'#EAF2F8', white='#FFFFFF';
  const panelName=v2&&v2.excel.layout.sheetNames[0]?v2.excel.layout.sheetNames[0]:'Painel Executivo';
  const sh=ss.insertSheet(panelName,0);
  sh.setHiddenGridlines(true);
  sh.setColumnWidths(1,8,125);
  sh.setColumnWidth(1,190);
  sh.setColumnWidth(2,150);
  sh.getRange('A1:H1').merge().setValue('ARQUEM SISTEMAS  |  CENTRAL DE AUDITORIA');
  sh.getRange('A1:H1').setBackground(navy).setFontColor(sectionFont).setFontWeight('bold').setFontSize(12)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  if(v2) sh.getRange('A1:H1').setFontFamily(v2.excel.fontFamily).setFontSize(v2.excel.layout.sectionHeader.fontSize);
  sh.setRowHeight(1,30);
  sh.getRange('A2:H2').merge().setValue(String(p.title||'Relatório Executivo de Auditoria'));
  sh.getRange('A2:H2').setBackground(navy).setFontColor(titleFont).setFontWeight('bold').setFontSize(18)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  if(v2) sh.getRange('A2:H2').setFontFamily(v2.excel.fontFamily).setFontSize(v2.excel.layout.title.fontSize);
  sh.setRowHeight(2,42);
  sh.getRange('A3:H3').merge().setValue('Período: '+String(p.from||'')+' a '+String(p.to||'')+
    (p.partial?'  |  DADOS PARCIAIS':''));
  sh.getRange('A3:H3').setBackground(pale).setFontColor(blue).setFontSize(10)
    .setHorizontalAlignment('center');
  const cards=arquemMetricasExecutivas_(p);
  const configuredColumns=v2?Number(v2.excel.indicatorCards.columns)||4:4;
  const cardColumns=Math.max(1,Math.min(4,configuredColumns));
  const cardSpan=Math.max(1,Math.floor(8/cardColumns));
  cards.forEach((card,i)=>{
    const group=Math.floor(i/cardColumns),slot=i%cardColumns;
    const col=1+slot*cardSpan,rowBase=5+group*3;
    sh.getRange(rowBase,col,1,cardSpan).merge().setValue(card[0]);
    sh.getRange(rowBase+1,col,2,cardSpan).merge().setValue(card[1]);
    sh.getRange(rowBase,col,1,cardSpan).setBackground(teal).setFontColor(white).setFontWeight('bold')
      .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    sh.getRange(rowBase+1,col,2,cardSpan).setBackground(pale).setFontColor(blue).setFontWeight('bold')
      .setFontSize(18).setHorizontalAlignment('center').setVerticalAlignment('middle');
  });
  const cardBottom=5+Math.ceil(cards.length/cardColumns)*3-1;
  const distributionHeaderRow=cardBottom+2,distributionTableStart=distributionHeaderRow+2;
  sh.getRange(distributionHeaderRow,1,1,8).merge().setValue('INDICADORES E DISTRIBUIÇÃO');
  sh.getRange(distributionHeaderRow,1,1,8).setBackground(blue).setFontColor(sectionFont).setFontWeight('bold');
  const distribution=arquemExecDistribution_(p);
  const rows=distribution.rows;
  if(rows.length){
    sh.getRange(distributionTableStart,1,rows.length,2).setValues(rows);
    if(v2 && rows.length>1) sh.getRange(distributionTableStart+1,1,rows.length-1,2).setFontColor(v2.excel.bodyFontColor);
    sh.getRange(distributionTableStart,1,1,2).setBackground(v2?v2.excel.layout.tables.headerFill:teal)
      .setFontColor(v2?v2.excel.layout.tables.headerFontColor:white).setFontWeight('bold');
    if(rows.length>1){
      const isFlow=distribution.kind==='flow';
      const preferred=arquemExecPreferredChartType_(p,isFlow?'doughnut':'column',isFlow);
      const chartType=preferred==='line'?Charts.ChartType.LINE:
        (preferred==='bar'?Charts.ChartType.BAR:
        (preferred==='column'?Charts.ChartType.COLUMN:Charts.ChartType.PIE));
      const showLegend=!!(v2&&v2.excel.layout.charts.showLegend);
      const chart=sh.newChart().setChartType(chartType)
        .addRange(sh.getRange(distributionTableStart,1,rows.length,2))
        .setPosition(distributionTableStart,4,0,0)
        .setOption('title',distribution.title)
        .setOption('legend',showLegend?{position:'right'}:{position:'none'})
        .setOption('height',300).setOption('width',620)
        .setOption('pieHole',preferred==='doughnut'?0.62:0)
        .setOption('pieSliceText',preferred==='doughnut'?'percentage':'none')
        .setOption('colors',[blue,teal]).build();
      sh.insertChart(chart);
    }
  }
  // Reserva espaço abaixo do gráfico do painel antes das seções de risco/ação.
  let row=rows.length>1?
    Math.max(distributionTableStart+rows.length+13,distributionHeaderRow+6):
    distributionHeaderRow+6;
  if(p.riskMatrix && Array.isArray(p.riskMatrix) && p.riskMatrix.length){
    sh.getRange(row,1,1,8).merge().setValue('MATRIZ DE RISCOS');
    sh.getRange(row,1,1,8).setBackground(navy).setFontColor(white).setFontWeight('bold');row++;
    const riskRows=arquemExecRiskRows_(p);
    sh.getRange(row,1,riskRows.length,8).setValues(riskRows);
    if(v2 && riskRows.length>1) sh.getRange(row+1,1,riskRows.length-1,8).setFontColor(v2.excel.bodyFontColor);
    sh.getRange(row,1,1,8).setBackground(teal).setFontColor(white).setFontWeight('bold');row+=riskRows.length+1;
  }
  if(p.actionPlan && Array.isArray(p.actionPlan) && p.actionPlan.length){
    sh.getRange(row,1,1,8).merge().setValue('PLANO DE AÇÃO');
    sh.getRange(row,1,1,8).setBackground(navy).setFontColor(white).setFontWeight('bold');row++;
    const actions=arquemExecActionRows_(p);
    sh.getRange(row,1,actions.length,8).setValues(actions);
    if(v2 && actions.length>1) sh.getRange(row+1,1,actions.length-1,8).setFontColor(v2.excel.bodyFontColor);
    sh.getRange(row,1,1,8).setBackground(teal).setFontColor(white).setFontWeight('bold');
  }
  if(v2) {
    sh.getRange('A1:H40').setFontFamily(v2.excel.fontFamily);
    for(let i=0;i<cards.length;i++){
      const group=Math.floor(i/cardColumns),slot=i%cardColumns;
      const col=1+slot*cardSpan,rowBase=5+group*3;
      sh.getRange(rowBase,col,1,cardSpan).setBackground(v2.excel.indicatorCards.accent);
      sh.getRange(rowBase+1,col,2,cardSpan).setBackground(v2.excel.indicatorCards.fill);
    }
  }
  sh.getRange('A1:H40').setVerticalAlignment('middle').setWrap(true);
  sh.setFrozenRows(v2?v2.excel.layout.tables.freezeHeader?3:0:3);
}

function arquemExecPdf_(p, keep) {
  const prop=PropertiesService.getScriptProperties().getProperty('ARQUEM_PAPEL_TIMBRADO_DOC_ID');
  let file;
  if (prop) file=DriveApp.getFileById(prop).makeCopy('ARQUEM_relatorio_temporario_'+Date.now());
  else file=DriveApp.getFileById(DocumentApp.create('ARQUEM_relatorio_temporario_'+Date.now()).getId());
  keep.push(file.getId());
  const doc=DocumentApp.openById(file.getId()), body=doc.getBody();
  const v2=arquemReportTemplateStylesV2_(p||{});
  if(v2)arquemExecApplyPdfPageSetup_(file.getId(),v2.pdf.layout);
  if(!prop){
    const logo=body.appendParagraph('ARQUEM SISTEMAS');
    logo.setHeading(DocumentApp.ParagraphHeading.TITLE);
    logo.editAsText().setForegroundColor('#173b65');
    body.appendParagraph('CENTRAL DE AUDITORIA  |  RELATÓRIO GERENCIAL').editAsText().setForegroundColor('#218c89');
    body.appendHorizontalRule();
  }
  arquemAddExecutivePdfOverview_(body,p);
  const m=p.metrics||{};
  arquemExecAddHeading_(body,'Resumo executivo',p);
  if(p.productionFlow){
    const flow=p.productionFlow;
    // Uma única tabela, com os dois totais, evita duplicidade visual no resumo.
    arquemExecEstilizarTabelaPdf_(body.appendTable([
      ['ENTRADAS','SAÍDAS'],
      [String(Number(flow.entered)||0),String(Number(flow.exited)||0)]
    ]),p);
    const chartData=Charts.newDataTable()
      .addColumn(Charts.ColumnType.STRING,'Fluxo')
      .addColumn(Charts.ColumnType.NUMBER,'Quantidade')
      .addRow(['Entradas',Number(flow.entered)||0])
      .addRow(['Saídas',Number(flow.exited)||0]).build();
    // O gráfico de rosca já aparece no painel executivo; evita duplicar a visualização.
    arquemExecApplyPdfFooter_(doc,p);
    doc.saveAndClose();
    return DriveApp.getFileById(file.getId()).getAs(MimeType.PDF);
  }else{
    body.appendParagraph('Horas apontadas: '+arquemExecH_(m.minutes)+'  |  Apontamentos: '+
      (m.appointments||0)+'  |  Chamados trabalhados: '+(m.tickets||0));
  }
  if(p.historicalIncomplete){
    const warning=body.appendParagraph('ATENÇÃO: histórico do Movidesk em importação. Comparativos anuais são preliminares.');
    warning.editAsText().setForegroundColor('#a36618').setBold(true);
  }
  if(p.productionFlow && Array.isArray(p.productionWorkload)){
    arquemExecAddHeading_(body,'Equipe · horas e apontamentos',p);
    const lines=[['Colaborador','Horas','Apontamentos']];
    p.productionWorkload.slice(0,100).forEach(x=>lines.push([
      String(x.name||''),arquemExecH_(x.hoursMinutes),String(x.appointments||0)]));
    arquemExecEstilizarTabelaPdf_(body.appendTable(lines),p);
  } else if(p.productionQuality){
    arquemExecAddHeading_(body,'Qualidade dos colaboradores',p);
    const qs=p.productionQuality;
    const ratings=qs.reduce((sum,x)=>sum+Number(x.ratings||0),0);
    const excellent=qs.reduce((sum,x)=>sum+Number(x.excellent||0),0);
    body.appendParagraph('Avaliações: '+ratings+' | Notas excelentes (8–10): '+excellent+
      ' | Índice de qualidade: '+(ratings?(excellent/ratings*100).toFixed(2)+'%':'Sem avaliações'));
    body.appendParagraph('Notas 1–7: abaixo do padrão; 8–10: excelente. Sem avaliações não representa nota zero.');
    const lines=[['Colaborador','Horas','Apontamentos','Avaliações','Excelentes','Média']];
    qs.slice(0,100).forEach(x=>lines.push([
      String(x.name||''),arquemExecH_(x.hoursMinutes),String(x.appointments||0),
      String(x.ratings||0),String(x.excellent||0),
      x.average==null?'Sem avaliações':Number(x.average).toFixed(2)
    ]));
    arquemExecEstilizarTabelaPdf_(body.appendTable(lines),p);
  } else if ((p.collaborators||[]).length) {
    arquemExecAddHeading_(body,'Colaboradores · horas e jornada',p);
    const lines=[['Colaborador','Setor','Horas','Meta mínima','Jornada','Falta mínimo','Falta jornada']];
    p.collaborators.slice(0,70).forEach(x=>lines.push([
      String(x.name||''),String(x.sector||''),arquemExecH_(x.minutes),arquemExecH_(x.minimumMinutes),
      arquemExecH_(x.targetMinutes),arquemExecH_(x.minimumGap),arquemExecH_(x.targetGap)]));
    arquemExecEstilizarTabelaPdf_(body.appendTable(lines),p);
  }
  if ((p.csatRatings||[]).length) {
    arquemExecAddHeading_(body,'CSAT do Suporte · notas por atendimento',p);
    const items=p.csatRatings,stat=p.csat||{};
    body.appendParagraph('Notas positivas: 8 a 10. Avaliações detalhadas: '+items.length+
      ' | Positivas: '+(stat.excelente||0)+
      ' | CSAT: '+(stat.csatPercent==null?'Sem avaliações':stat.csatPercent+'%'));
    const rows=[['Data','Chamado','Colaborador','Canal','Nota','Fonte']];
    items.forEach(x=>rows.push([String(x.date||''),'#'+String(x.ticketId||''),
      String(x.collaborator||''),String(x.channel||''),String(x.score??''),String(x.source||'')]));
    const table=body.appendTable(rows);
    arquemExecEstilizarTabelaPdf_(table,p);
    items.forEach((x,i)=>{
      const id=String(x.ticketId||'');
      if(/^\d+$/.test(id))table.getCell(i+1,1).editAsText().setLinkUrl('https://arquem.movidesk.com/Ticket/Edit/'+id);
    });
  }
  if ((p.daily||[]).length) {
    arquemExecAddHeading_(body,'Horas por colaborador · dia a dia',p);
    const rows=[['Data','Colaborador','Setor','Horas','Jornada ref.','Meta mínima ref.']];
    p.daily.slice(0,90).forEach(x=>rows.push([
      String(x.date||''),String(x.person||''),String(x.sector||''),
      arquemExecH_(x.minutes),arquemExecH_(x.referenceMinutes),arquemExecH_(x.minimumMinutes)
    ]));
    arquemExecEstilizarTabelaPdf_(body.appendTable(rows),p);
    if(p.daily.length>90)body.appendParagraph('Exibindo os primeiros 90 de '+p.daily.length+' registros diários agrupados.');
  }
  if ((p.customers||[]).length){
    arquemExecAddHeading_(body,'Empresas que mais consomem tempo',p);
    arquemExecEstilizarTabelaPdf_(body.appendTable([['Empresa','Horas','Chamados']].concat(
      p.customers.slice(0,30).map(x=>[String(x.name||''),arquemExecH_(x.minutes),String(x.tickets||0)]))),p);
  }
  if ((p.tickets||[]).length){
    arquemExecAddHeading_(body,p.productionFlow?'Chamados movimentados na Produção':'Chamados que exigem atenção',p);
    const ticketRows=p.tickets.slice(0,65);
    if(p.productionFlow && p.tickets.length>65)body.appendParagraph('PDF: os primeiros 65 eventos aparecem abaixo. O Excel contém até 450 movimentações; os totais consolidados consideram todo o período.');
    const ticketTable=body.appendTable([['Chamado','Cliente','Responsável','Status','Tempo']].concat(
      ticketRows.map(x=>[
        '#'+String(x.id||''),String(x.client||''),String(x.owner||''),
        String(x.status||''),String(x.ageDays==null?'—':x.ageDays+' dias')
      ])));
    arquemExecEstilizarTabelaPdf_(ticketTable,p);
    ticketRows.forEach((x,i)=>{
      const id=String(x.id||'');
      if(/^\d+$/.test(id)){
        ticketTable.getCell(i+1,0).editAsText()
          .setLinkUrl('https://arquem.movidesk.com/Ticket/Edit/'+id)
          .setForegroundColor('#2467a8');
      }
    });
    body.appendParagraph('Clique no número do chamado no PDF para abrir o Movidesk.');
  }
  if(p.timing){
    arquemExecAddHeading_(body,'Posição dos apontamentos e ajustes posteriores',p);
    body.appendParagraph(String(p.timing.notice||''));
    const adjustments=p.timing.adjustments||[];
    if(adjustments.length){
      const rows=[['Data do trabalho','Colaborador / chamado','Antes → atual','Diferença','Identificado em']];
      adjustments.slice(0,100).forEach(x=>rows.push([
        String(x.date||''),String(x.person||'')+' / #'+String(x.ticketId||''),
        arquemExecH_(x.previousMinutes)+' → '+arquemExecH_(x.currentMinutes),
        (x.deltaMinutes<0?'-':'+')+arquemExecH_(Math.abs(x.deltaMinutes)),
        Utilities.formatDate(new Date(x.observedAt),'America/Sao_Paulo','dd/MM/yyyy HH:mm')
      ]));
      arquemExecEstilizarTabelaPdf_(body.appendTable(rows),p);
      body.appendParagraph('Identificado na atualização dos dados; a data exata do lançamento não é fornecida. As horas permanecem na data original do trabalho e não são somadas novamente ao dia atual.');
      if(adjustments.length>100)body.appendParagraph('Exibidos 100 de '+adjustments.length+' ajustes.');
    }
  }
  arquemExecAddHeading_(body,'Observações metodológicas',p);
  body.appendParagraph(p.productionFlow?
    'Contagens de chamados distintos por direção; um chamado pode entrar e sair no mesmo período. Finalizações não são transferências. Verifique a cobertura da sincronização.':
    'Dados da Central de Auditoria/Movidesk sincronizados. Horas apontadas não são controle de ponto. A ausência de registros não comprova ausência de trabalho. Categorias de risco podem se sobrepor.');
  arquemExecApplyPdfFooter_(doc,p);
  doc.saveAndClose();
  return DriveApp.getFileById(file.getId()).getAs(MimeType.PDF);
}
function arquemExecApplyV2ToWorkbook_(ss, packet) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  if(!v2||!ss)return false;
  ss.getSheets().forEach(function(sheet){
    if(sheet.getName()===(v2.excel.layout.sheetNames||[])[0])return;
    const lastRow=sheet.getLastRow(),lastCol=sheet.getLastColumn();
    if(!lastRow||!lastCol)return;
    const layout=v2.excel.layout, table=v2.excel.layout.tables;
    sheet.getRange(1,1,lastRow,lastCol).setFontFamily(v2.excel.fontFamily)
      .setFontColor(v2.excel.bodyFontColor);
    sheet.getRange(1,1,1,lastCol).setBackground(table.headerFill)
      .setFontColor(table.headerFontColor).setFontWeight('bold')
      .setFontFamily(v2.excel.fontFamily).setFontSize(layout.sectionHeader.fontSize);
    if(lastRow>1 && table.alternatingRows){
      const fills=[];
      for(let row=2;row<=lastRow;row++)fills.push(Array(lastCol).fill(row%2===0?v2.excel.alternateRowFill:'#FFFFFF'));
      sheet.getRange(2,1,lastRow-1,lastCol).setBackgrounds(fills)
        .setFontFamily(v2.excel.fontFamily);
    }
    if(table.freezeHeader && typeof sheet.setFrozenRows==='function')sheet.setFrozenRows(1);
    if(table.autoFilter && lastRow>1 && (!sheet.getFilter || !sheet.getFilter())){
      const filterRange=sheet.getRange(1,1,lastRow,lastCol);
      if(filterRange && typeof filterRange.createFilter==='function')filterRange.createFilter();
    }
  });
  return true;
}
function arquemExecXlsx_(p, keep) {
  const ss=SpreadsheetApp.create('ARQUEM_planilha_temporaria_'+Date.now());
  keep.push(ss.getId());
  const first=ss.getSheets()[0];
  const v2=arquemReportTemplateStylesV2_(p||{});
  const indicatorName=v2&&v2.excel.layout.sheetNames[1]?v2.excel.layout.sheetNames[1]:'Indicadores';
  first.setName(indicatorName);
  arquemAddExecutiveExcelDashboard_(ss,p);
  arquemExecSheet_(first,
    ['Indicador','Resultado'],
    (p.productionFlow?[
      ['Relatório',p.title],['Início',p.from],['Fim',p.to],
      ['Entradas',Number(p.productionFlow.entered)||0],
      ['Saídas',Number(p.productionFlow.exited)||0]
    ]:[['Relatório',p.title],['Início',p.from],['Fim',p.to],
     ['Horas apontadas',arquemExecExcelHora_(p.metrics&&p.metrics.minutes)],
     ['Apontamentos',Number(p.metrics&&p.metrics.appointments)||0],
     ['Chamados trabalhados',Number(p.metrics&&p.metrics.tickets)||0],
     ['Conciliação',p.partial?'Dados parciais':'Dados disponíveis'],
     ['Histórico',p.historicalIncomplete?'Comparativo anual PRELIMINAR':'Verificar cobertura']]));
  if(!p.productionFlow)first.getRange('B4').setNumberFormat('[h]:mm:ss');
  const dataName=v2&&v2.excel.layout.sheetNames[2]?v2.excel.layout.sheetNames[2]:'Dados';
  if(!ss.getSheetByName(dataName)){
    const m=p.metrics||{};
    const dataRows=[
      ['Relatório',String(p.title||'Relatório Executivo')],
      ['Período',String(p.from||'')+' a '+String(p.to||'')],
      ['Escopo',p.productionFlow?'Entradas e saídas agregadas da Produção':'Indicadores e detalhamento conforme permissões do relatório'],
      ['Origem','Dados fornecidos pela Central de Auditoria']
    ];
    if(p.productionFlow){
      dataRows.push(['Entradas',Number(p.productionFlow.entered)||0]);
      dataRows.push(['Saídas',Number(p.productionFlow.exited)||0]);
      dataRows.push(['Saldo', (Number(p.productionFlow.entered)||0)-(Number(p.productionFlow.exited)||0)]);
    }else{
      dataRows.push(['Minutos apontados',Number(m.minutes)||0]);
      dataRows.push(['Apontamentos',Number(m.appointments)||0]);
      dataRows.push(['Chamados trabalhados',Number(m.tickets)||0]);
      dataRows.push(['Colaboradores',Array.isArray(p.collaborators)?p.collaborators.length:0]);
    }
    const dataSheet=arquemExecCreateSheet_(ss,dataName,['Informação','Descrição'],dataRows);
    dataSheet.setTabColor(v2?v2.excel.accentFill:'#08A6B8');
  }
  if(p.productionFlow){
    // O gráfico executivo de rosca já está no Painel Executivo.
    // Evita duplicar um gráfico de barras no Resumo.
    SpreadsheetApp.flush();
  }
  if(p.productionFlow){
    const flow=p.productionFlow;
    const moves=flow.movements||[];
    const headers=['Chamado','Assunto','Cliente','Data/hora Brasília','Movimentação','Origem','Destino','Responsável','Movimentado por','Link Movidesk'];
    const toRow=m=>['#'+m.id,m.subject,m.client,
      Utilities.formatDate(new Date(m.at),'America/Sao_Paulo','dd/MM/yyyy HH:mm'),
      m.direction==='entry'?'Entrada':'Saída',m.fromTeam,m.toTeam,m.responsible,m.actor,
      'https://arquem.movidesk.com/Ticket/Edit/'+m.id];
    const sections=[['Entradas',moves.filter(m=>m.direction==='entry')],
      ['Saídas',moves.filter(m=>m.direction==='exit')],['Movimentações',moves]];
    sections.forEach(pair=>{
      const rows=pair[1],sheet=arquemExecCreateSheet_(ss,pair[0],headers,rows.map(toRow));
      if(rows.length){
        const refs=rows.map(m=>[SpreadsheetApp.newRichTextValue().setText('#'+m.id)
          .setLinkUrl('https://arquem.movidesk.com/Ticket/Edit/'+m.id).build()]);
        sheet.getRange(2,1,refs.length,1).setRichTextValues(refs).setFontColor('#2467a8');
        sheet.getRange(2,10,refs.length,1).setFontColor('#2467a8');
      }
    });
  }
  if(!p.productionFlow){
  if(p.productionFlow && Array.isArray(p.productionWorkload)){
    const work=arquemExecCreateSheet_(ss,'Equipe Produção',
      ['Colaborador','Horas apontadas','Apontamentos'],
      p.productionWorkload.map(x=>[x.name,arquemExecExcelHora_(x.hoursMinutes),Number(x.appointments)||0]));
    arquemExecFormatarHoras_(work,[2],p.productionWorkload.length);
  }
  if(p.productionQuality){
    const qs=p.productionQuality;
    const quality=arquemExecCreateSheet_(ss,'Qualidade',
      ['Colaborador','Horas apontadas','Apontamentos','Avaliações','Notas excelentes (8–10)','Média','Índice qualidade'],
      qs.map(x=>[x.name,arquemExecExcelHora_(x.hoursMinutes),Number(x.appointments)||0,
        Number(x.ratings)||0,Number(x.excellent)||0,
        x.average==null?'Sem avaliações':Number(x.average),
        Number(x.ratings)>0?Number(x.excellent)/Number(x.ratings):'Sem avaliações']));
    if(qs.length){
      quality.getRange(2,2,qs.length,1).setNumberFormat('[h]:mm:ss');
      quality.getRange(2,7,qs.length,1).setNumberFormat('0.00%');
    }
  }
  const people=arquemExecCreateSheet_(ss,'Colaboradores',
    ['Colaborador','Setor','Horas','Mínimo','Jornada','Falta mínimo','Falta jornada','Origem'],
    (p.productionQuality?[]:(p.collaborators||[])).map(x=>[x.name,x.sector,arquemExecExcelHora_(x.minutes),arquemExecExcelHora_(x.minimumMinutes),
     arquemExecExcelHora_(x.targetMinutes),arquemExecExcelHora_(x.minimumGap),arquemExecExcelHora_(x.targetGap),x.ruleSource||'Padrão']));
  arquemExecFormatarHoras_(people,[3,4,5,6,7],p.productionQuality?0:(p.collaborators||[]).length);
  if((p.csatRatings||[]).length){
    const items=p.csatRatings;
    const sheet=arquemExecCreateSheet_(ss,'CSAT - Notas',
      ['Data','Chamado','Colaborador','Canal','Nota','Classificação','Fonte','Link Movidesk'],
      items.map(x=>[x.date,'#'+x.ticketId,x.collaborator,x.channel,Number(x.score),
        Number(x.score)>=8?'Positiva (8–10)':'Abaixo do padrão (1–7)',x.source,
        /^\d+$/.test(String(x.ticketId))?'https://arquem.movidesk.com/Ticket/Edit/'+x.ticketId:'']));
    const links=items.map(x=>{
      const id=String(x.ticketId||''),rt=SpreadsheetApp.newRichTextValue().setText('#'+id);
      if(/^\d+$/.test(id))rt.setLinkUrl('https://arquem.movidesk.com/Ticket/Edit/'+id);
      return [rt.build()];
    });
    sheet.getRange(2,2,links.length,1).setRichTextValues(links).setFontColor('#2467a8');
  }
  const authorizedSections=p.reportSections||{};
  if(authorizedSections.daily_detail!==false){
  const daySheet=arquemExecCreateSheet_(ss,'Dia a dia',
    ['Data','Colaborador','Setor','Horas','Jornada','Mínimo','Situação'],
    (p.daily||[]).map(x=>[x.date,x.person,x.sector,arquemExecExcelHora_(x.minutes),
      arquemExecExcelHora_(x.referenceMinutes),arquemExecExcelHora_(x.minimumMinutes),x.status]));
  arquemExecFormatarHoras_(daySheet,[4,5,6],(p.daily||[]).length);
  }
  const ticketSheet=arquemExecCreateSheet_(ss,'Chamados',
    ['Chamado','Cliente','Responsável','Status','Idade (dias)','Link Movidesk'],
    (p.tickets||[]).map(x=>['#'+String(x.id||''),x.client,x.owner,x.status,x.ageDays,x.url]));
  if ((p.tickets||[]).length) {
    const rows=(p.tickets||[]).slice(0,500);
    // Número do chamado clicável, com destino Movidesk validado por ID numérico.
    const linked=rows.map(x=>{
      const id=String(x.id||'');
      const cell=SpreadsheetApp.newRichTextValue().setText('#'+id);
      if(/^[0-9]+$/.test(id))cell.setLinkUrl('https://arquem.movidesk.com/Ticket/Edit/'+id);
      return [cell.build()];
    });
    ticketSheet.getRange(2,1,linked.length,1).setRichTextValues(linked).setFontColor('#2467a8');
    ticketSheet.getRange(2,6,rows.length,1).setFontColor('#2467a8');
  }
  if(authorizedSections.customers!==false){
  const cust=arquemExecCreateSheet_(ss,'Empresas',
    ['Empresa','Horas','Chamados','Apontamentos'],
    (p.customers||[]).map(x=>[x.name,arquemExecExcelHora_(x.minutes),x.tickets,x.appointments]));
  arquemExecFormatarHoras_(cust,[2],(p.customers||[]).length);
  if((p.customers||[]).length>1){
    // Chart values use numeric hours to preserve comparability; displayed HHhMM remains in the table.
    cust.getRange(1,5).setValue('Horas (numérico)');
    (p.customers||[]).forEach((x,i)=>cust.getRange(i+2,5).setValue(Number(x.minutes||0)/60));
    const count=Math.min((p.customers||[]).length,12);
    const chart=cust.newChart().setChartType(Charts.ChartType.BAR)
      .addRange(cust.getRange(1,1,count+1,1))
      .addRange(cust.getRange(1,5,count+1,1))
      .setPosition(2,7,0,0)
      .setOption('title','Empresas que mais consomem tempo — horas')
      .setOption('legend',{position:'none'})
      .build();
    cust.insertChart(chart);
  }
  }
  if(authorizedSections.activities!==false){
    const acts=arquemExecCreateSheet_(ss,'Atividades',
      ['Atividade','Horas'],
      (p.activities||[]).map(x=>[x.name,arquemExecExcelHora_(x.minutes)]));
    arquemExecFormatarHoras_(acts,[2],(p.activities||[]).length);
  }
  // Defesa adicional: um relatório personalizado nunca pode exportar uma aba
  // cuja autorização foi revogada, mesmo se a montagem da planilha mudar.
  if(p.reportSections && typeof p.reportSections==='object'){
    const restricted=[
      ['daily_detail','Dia a dia'],
      ['customers','Empresas'],
      ['activities','Atividades']
    ];
    restricted.forEach(entry=>{
      const key=entry[0],sheet=entry[1];
      if(p.reportSections[key]===false && ss.getSheetByName(sheet))
        throw new Error('Exportação bloqueada: aba não autorizada '+sheet);
    });
  }
  }
  // Verificação antes de exportar: não aceitar uma planilha sem todas as abas e linhas exigidas.
  if(p.productionFlow){
    const moves=p.productionFlow.movements||[];
    for(const pair of [['Entradas','entry'],['Saídas','exit'],['Movimentações',null]]){
      const sh=ss.getSheetByName(pair[0]);
      const expected=pair[1]?moves.filter(x=>x.direction===pair[1]).length:moves.length;
      if(!sh||sh.getLastRow()!==expected+1)
        throw new Error('Rastreabilidade: aba incompleta '+pair[0]);
    }
  }
  if(Array.isArray(p.csatRatings)&&p.csatRatings.length){
    const sh=ss.getSheetByName('CSAT - Notas');
    if(!sh||sh.getLastRow()!==p.csatRatings.length+1)
      throw new Error('CSAT: nem todas as notas foram exportadas');
    const graded=sh.getRange(2,6,p.csatRatings.length,1).getValues();
    for(let i=0;i<graded.length;i++){
      const want=Number(p.csatRatings[i].score)>=8?'Positiva (8–10)':'Abaixo do padrão (1–7)';
      if(graded[i][0]!==want)throw new Error('CSAT: classificação divergente na planilha');
    }
  }
  if(p.timing&&!p.productionFlow){
    const timingSheet=arquemExecCreateSheet_(ss,'Posição dos dados',['Informação','Descrição'],[
      ['Data do trabalho',String(p.timing.notice||'')],
      ['Identificação dos ajustes','Data de identificação na atualização dos dados. Não comprova quando a pessoa lançou o apontamento.'],
      ['Acumulados','As horas permanecem na data original e não são somadas novamente ao dia atual.']
    ]);
    timingSheet.getRange('B2:B4').setWrap(true);timingSheet.setColumnWidth(2,500);
    const changes=p.timing.adjustments||[];
    if(changes.length){
      const sh=arquemExecCreateSheet_(ss,'Ajustes posteriores',
        ['Data do trabalho','Colaborador','Chamado','Antes','Atual','Diferença','Identificado em','Tratamento'],
        changes.map(x=>[x.date,x.person,'#'+x.ticketId,arquemExecExcelHora_(x.previousMinutes),arquemExecExcelHora_(x.currentMinutes),
          (x.deltaMinutes<0?'-':'+')+arquemExecH_(Math.abs(x.deltaMinutes)),
          Utilities.formatDate(new Date(x.observedAt),'America/Sao_Paulo','dd/MM/yyyy HH:mm'),
          x.inCurrentPeriod?'Incluído no período deste relatório':'Atualiza o período original; não somar ao dia atual']));
      arquemExecFormatarHoras_(sh,[4,5],changes.length);
      if(sh.getLastRow()!==changes.length+1)throw new Error('Ajustes posteriores: planilha incompleta');
    }
  }
  // Sem tokens V2, o helper não altera o tema legado.
  arquemExecApplyV2ToWorkbook_(ss,p);
  arquemExecApplyExcelNumberFormats_(ss,p);
  SpreadsheetApp.flush();
  const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(ss.getId())+
    '/export?mimeType='+encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const response=UrlFetchApp.fetch(url,{
    headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},
    muteHttpExceptions:true
  });
  if(response.getResponseCode()!==200)
    throw new Error('Exportação XLSX falhou: HTTP '+response.getResponseCode());
  return response.getBlob().setContentType(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function arquemExecCreateSheet_(ss,title,headers,rows){
  const sh=ss.insertSheet(title);
  return arquemExecSheet_(sh,headers,rows);
}
function arquemExecSheet_(sh,headers,rows){
  const head=headers.map(arquemExecCell_);
  sh.getRange(1,1,1,head.length).setValues([head]);
  sh.getRange(1,1,1,head.length).setBackground('#082B55')
    .setFontColor('#ffffff').setFontWeight('bold').setFontSize(11);
  sh.setRowHeight(1,34);
  sh.setHiddenGridlines(true);
  sh.setFrozenRows(1);
  if(rows.length){
    const data=rows.map(r=>headers.map((_,i)=>typeof r[i]==='number'?r[i]:arquemExecCell_(r[i])));
    sh.getRange(2,1,data.length,headers.length).setValues(data);
    sh.getRange(2,1,data.length,headers.length)
      .setBackgrounds(data.map((_,i)=>Array(headers.length).fill(i%2===0?'#EAF2F8':'#ffffff')))
      .setVerticalAlignment('middle').setFontSize(10);
    // Filtros para localizar chamados, setores, colaboradores e atividades rapidamente.
    sh.getRange(1,1,data.length+1,headers.length).createFilter();
  }
  sh.autoResizeColumns(1,Math.min(headers.length,8));
  for(let i=1;i<=Math.min(headers.length,12);i++){
    if(sh.getColumnWidth(i)>360)sh.setColumnWidth(i,360);
  }
  return sh;
}




/**
 * Monta o resumo executivo HTML para o corpo do e-mail.
 * Recebe o mesmo pacote real usado na geração de PDF/XLSX.
 * Links dos anexos são opcionais; os arquivos continuam anexados ao e-mail.
 */
function arquemEmailHtmlExecutivo_(packet, links) {
  const v2=arquemReportTemplateStylesV2_(packet||{});
  let p=arquemExecSanearPacote_(packet||{});
  // O corpo do e-mail deve respeitar a mesma restrição do PDF/XLSX da Keila.
  if(p.productionFlow) p=arquemPrepararPacoteKeila_(p);
  const l=links||{};
  const navy=v2?v2.email.primaryColor:'#082B55', blue=v2?v2.pdf.headingColor:'#124A83';
  const teal=v2?v2.email.accentColor:'#08A6B8', pale=v2?v2.email.backgroundColor:'#EAF2F8';
  const font=v2?v2.email.fontFamily:'Arial,sans-serif', maxWidth=v2?v2.email.maxWidth:760;
  const esc=function(v){
    return String(v===null||v===undefined?'':v).replace(/&/g,'&amp;')
      .replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
      .replace(/'/g,'&#39;');
  };
  const cards=arquemMetricasExecutivas_(p);
  const cardHtml=cards.map(function(x){
    return '<td style="padding:6px;width:25%;vertical-align:top"><div style="background:'+navy+
      ';color:#fff;padding:10px 8px;text-align:center;font:700 11px '+font+'">'+esc(x[0])+
      '</div><div style="background:'+pale+';color:'+blue+
      ';padding:15px 8px;text-align:center;font:700 20px '+font+'">'+esc(x[1])+
      '</div></td>';
  }).join('');
  let flowHtml='';
  if(p.productionFlow){
    const entered=Number(p.productionFlow.entered)||0, exited=Number(p.productionFlow.exited)||0;
    const total=entered+exited, entryPct=total?entered/total*100:0, exitPct=total?exited/total*100:0;
    flowHtml='<h3 style="color:'+blue+'">Composição das movimentações</h3>'+
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">'+
      '<tr><td width="'+entryPct+'%" style="height:15px;background:'+blue+'"></td>'+
      '<td width="'+exitPct+'%" style="height:15px;background:'+teal+'"></td></tr></table>'+
      '<p style="font:12px '+font+';color:'+(v2?v2.email.textColor:'#26384A')+'">Entradas: '+esc(entered)+' ('+entryPct.toFixed(1)+'%)'+
      ' &nbsp; | &nbsp; Saídas: '+esc(exited)+' ('+exitPct.toFixed(1)+'%)'+
      ' &nbsp; | &nbsp; Saldo: '+esc(entered-exited)+'</p>';
  }
  const summary=arquemExecEmailSummary_(p), highlights=[];
  if(p.productionFlow){
    highlights.push('Entradas no período: '+esc(p.productionFlow.entered));
    highlights.push('Saídas no período: '+esc(p.productionFlow.exited));
  }
  summary.risks.forEach(function(row){
    const details=[row[3]?'nível: '+row[3]:'',row[4]?'evidência: '+row[4]:'',
      row[6]?'responsável: '+row[6]:'',row[7]?'prazo: '+row[7]:''].filter(Boolean).join(' | ');
    highlights.push('Risco identificado: '+esc(String(row[0]||'Risco registrado')+
      (details?' — '+details:'')));
  });
  summary.actions.forEach(function(row){
    const details=[row[1]?'prioridade: '+row[1]:'',row[2]?'responsável: '+row[2]:'',
      row[3]?'prazo: '+row[3]:'',row[4]?'status: '+row[4]:'',
      row[5]?'evidência: '+row[5]:''].filter(Boolean).join(' | ');
    highlights.push('Ação: '+esc(String(row[0]||'Ação registrada')+(details?' — '+details:'')));
  });
  summary.recommendations.forEach(function(x){
    highlights.push('Recomendação: '+esc(x.text||x));
  });
  const summaryNotes=[];
  if(summary.riskTotal>summary.risks.length)summaryNotes.push('Riscos: '+summary.risks.length+' de '+summary.riskTotal);
  if(summary.actionTotal>summary.actions.length)summaryNotes.push('Ações: '+summary.actions.length+' de '+summary.actionTotal);
  if(summary.recommendationTotal>summary.recommendations.length)
    summaryNotes.push('Recomendações: '+summary.recommendations.length+' de '+summary.recommendationTotal);
  const summaryNote=summaryNotes.length?
    '<p style="font-size:11px;color:#52677D">Resumo do e-mail: '+esc(summaryNotes.join(' | '))+
    '. O detalhamento integral está nos anexos PDF e Excel.</p>':'';
  let distributionHtml='';
  if(summary.distribution.kind!=='none' && summary.distribution.kind!=='flow'){
    const rows=summary.distribution.rows;
    distributionHtml='<h3 style="color:'+blue+'">'+esc(summary.distribution.title)+'</h3>'+
      '<table role="presentation" width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse">'+
      rows.map(function(row,index){
        return '<tr>'+row.map(function(value){return '<td style="border:1px solid #DCE4ED;background:'+
          (index===0?navy:'#FFFFFF')+';color:'+(index===0?'#FFFFFF':(v2?v2.email.textColor:'#26384A'))+
          ';font:12px '+font+'">'+esc(value)+'</td>';}).join('')+'</tr>';
      }).join('')+'</table>';
  }
  const list=highlights.length?'<ul style="padding-left:20px;margin:8px 0">'+
    highlights.map(x=>'<li style="padding:3px 0">'+x+'</li>').join('')+'</ul>':
    '<p style="color:#52677D">Não há destaques adicionais estruturados neste pacote.</p>';
  const safeUrl=function(value){
    const raw=String(value||'').trim();
    return /^https:\/\/[^\s"'<>]+$/i.test(raw)?esc(raw):'';
  };
  const actions=[];
  const pdfUrl=safeUrl(l.pdfUrl),xlsxUrl=safeUrl(l.xlsxUrl);
  if(pdfUrl)actions.push('<a href="'+pdfUrl+'" style="display:inline-block;background:'+blue+
    ';color:#fff;text-decoration:none;padding:11px 16px;border-radius:4px;margin:4px">Abrir PDF</a>');
  if(xlsxUrl)actions.push('<a href="'+xlsxUrl+'" style="display:inline-block;background:'+teal+
    ';color:#fff;text-decoration:none;padding:11px 16px;border-radius:4px;margin:4px">Abrir Excel</a>');
  const caveat=(p.partial||p.historicalIncomplete)?
    '<p style="background:#FFF4D6;color:#805B00;padding:10px"><b>Atenção:</b> existem limitações de cobertura ou sincronização no período.</p>':'';
  return '<!doctype html><html><body style="margin:0;padding:20px;background:#F3F6FA">'+
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:'+maxWidth+'px;margin:auto;background:#fff;border-collapse:collapse">'+
    '<tr><td style="background:'+navy+';padding:20px 24px;text-align:center;color:#fff;font:700 13px '+font+';letter-spacing:1px">ARQUEM SISTEMAS | CENTRAL DE AUDITORIA</td></tr>'+
    '<tr><td style="padding:22px 24px 8px"><div style="font:700 23px '+font+';color:'+navy+'">'+
    esc(p.title||'Relatório Executivo de Auditoria')+'</div><div style="padding-top:8px;color:#52677D;font:13px '+font+'">Período: '+
    esc(p.from)+' a '+esc(p.to)+'</div></td></tr>'+
    '<tr><td style="padding:12px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'+
    cardHtml+'</tr></table></td></tr>'+
    '<tr><td style="padding:8px 24px 18px;color:'+(v2?v2.email.textColor:'#26384A')+';font:14px/1.55 '+font+'">'+flowHtml+
    distributionHtml+'<h3 style="color:'+blue+'">Destaques do período</h3>'+caveat+list+summaryNote+'</td></tr>'+
    (actions.length?'<tr><td style="padding:0 24px 22px;text-align:center">'+actions.join('')+'</td></tr>':'')+
    '<tr><td style="background:'+pale+';padding:14px 24px;text-align:center;color:#52677D;font:11px '+font+'">ARQUEM SISTEMAS • Central de Auditoria</td></tr>'+
    '</table></body></html>';
}


/** Teste isolado do HTML executivo; usa somente dados fictícios e não envia mensagens. */
function arquemTesteEmailHtmlExecutivoSemEnvio() {
  const sample={
    title:'Relatório de Homologação',
    from:'2026-11-02',to:'2026-11-08',
    metrics:{minutes:120,appointments:4,tickets:3},
    customers:[{name:'Cliente <teste>',minutes:60},{name:'Cliente B',minutes:60}],
    recommendations:['Revisar a fila prioritária'],
    riskMatrix:[{risk:'Fila crítica',level:'Alto'}],
    actionPlan:[{action:'Revisar fila',owner:'Gestão',dueDate:'2026-11-10'}]
  };
  const html=arquemEmailHtmlExecutivo_(sample,{
    pdfUrl:'https://example.invalid/relatorio.pdf',
    xlsxUrl:'javascript:alert(1)'
  });
  const checks={
    hasBrand:html.indexOf('ARQUEM SISTEMAS')>=0,
    hasTitle:html.indexOf('Relatório de Homologação')>=0,
    hasPeriod:html.indexOf('2026-11-02')>=0&&html.indexOf('2026-11-08')>=0,
    hasCards:html.indexOf('HORAS APONTADAS')>=0&&html.indexOf('APONTAMENTOS')>=0,
    escapesHtml:html.indexOf('Cliente &lt;teste&gt;')>=0,
    hasPdfLink:html.indexOf('Abrir PDF')>=0,
    blocksUnsafeLink:html.indexOf('javascript:')<0&&html.indexOf('Abrir Excel')<0,
    includesRisk:html.indexOf('Fila crítica')>=0,
    includesAction:html.indexOf('Revisar fila')>=0
  };
  const failed=Object.keys(checks).filter(function(k){return !checks[k];});
  const result={ok:failed.length===0,sent:false,checks:checks,failed:failed};
  console.log(JSON.stringify(result));
  if(failed.length)throw new Error('Falha no teste do HTML executivo: '+failed.join(', '));
  return result;
}
