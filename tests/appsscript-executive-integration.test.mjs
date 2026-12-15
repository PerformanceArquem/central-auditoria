import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const mainSource=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const extensionSource=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const declarations=source=>[...source.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(x=>x[1]);

test('main and executive module have no duplicate global function declarations',()=>{
  const duplicates=declarations(mainSource).filter(name=>declarations(extensionSource).includes(name));
  assert.deepEqual(duplicates,[]);
});

test('attachment generator is lexical-private and not an editor-invocable global function',()=>{
  assert.match(mainSource,/arquemInternalCreateReportAttachments_\(dados\.reportData\)/);
  assert.match(extensionSource,/const arquemInternalCreateReportAttachments_ = \(function \(\) \{/);
  assert.doesNotMatch(extensionSource,/function arquemExecCreateReportAttachments_\(/);
  assert.match(extensionSource,/return function \(packet\)/);
  assert.match(extensionSource,/arquemExecPdf_\(packet, keep\)/);
  assert.match(extensionSource,/arquemExecXlsx_\(packet, keep\)/);
});

test('corporate homologation matrix covers configured areas and all four report cycles without Keila coupling',()=>{
  assert.match(extensionSource,/function arquemTesteRelatoriosCorporativosSemEnvio\(\)/);
  assert.match(extensionSource,/function arquemHomologarRelatoriosCorporativosSemEnvio\(\)/);
  assert.match(extensionSource,/ARQUEM_CORPORATE_REPORT_AREAS/);
  for(const period of ['diario','semanal','mensal','anual'])assert.match(extensionSource,new RegExp("type:'"+period+"'"));
  assert.match(extensionSource,/ARQUEM_CORPORATE_REPORTS_VALIDATED_VERSION:'arquem-corporate-matrix-v1'/);
  assert.match(extensionSource,/formats:\['pdf','xlsx','email-html'\]/);
  assert.match(extensionSource,/arquemEmailHtmlExecutivo_\(packet\)/);
  assert.match(mainSource,/corporateReportsReady,corporateAreas,executiveEmailBodySupported:corporateReportsReady/);
  assert.match(mainSource,/keilaQualityReady:/);
});

test('corporate matrix is guarded, synthetic-only and never sends email',()=>{
  const start=extensionSource.indexOf('function arquemTesteRelatoriosCorporativosSemEnvio()');
  const end=extensionSource.indexOf('function arquemHomologarRelatoriosCorporativosSemEnvio()',start);
  assert.notEqual(start,-1);
  assert.notEqual(end,-1);
  const body=extensionSource.slice(start,end);
  assert.match(body,/arquemExigirProjetoHomologacaoIsolado_\(\)/);
  assert.match(body,/HML-CORP-001/);
  assert.match(body,/Empresa demonstrativa/);
  assert.match(body,/Colaborador demonstrativo/);
  assert.doesNotMatch(body,/MailApp\.sendEmail|GmailApp\.sendEmail|UrlFetchApp/);
  assert.match(body,/ARQUEM_CORPORATE_REPORT_AREAS/);
  assert.match(body,/new Set\(areas\.map/);
});

test('real PDF and XLSX renderers invoke the executive overview and dashboard',()=>{
  assert.match(extensionSource,/function arquemExecPdf_\(p, keep\)[\s\S]*?arquemAddExecutivePdfOverview_\(body,p\)/);
  assert.match(extensionSource,/function arquemExecXlsx_\(p, keep\)[\s\S]*?arquemAddExecutiveExcelDashboard_\(ss,p\)/);
});

test('Keila flow-only sanitizer keeps aggregate totals and removes individual and quality data',()=>{
  const context={};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const sanitized=context.arquemPrepararPacoteKeila_({
    schema:'arquem-mail-v1',
    productionFlow:{entered:2,exited:1,movements:[{id:'101001'}]},
    productionQuality:[{name:'Pessoa teste',ratings:5,excellent:4}],
    collaborators:[{name:'Pessoa teste'}],
    tickets:[{id:'101001'}],
    metrics:{minutes:120}
  });
  assert.deepEqual(JSON.parse(JSON.stringify(sanitized.productionFlow)),{entered:2,exited:1});
  assert.deepEqual(JSON.parse(JSON.stringify(sanitized.metrics)),{entered:2,exited:1});
  for(const key of ['productionQuality','collaborators','tickets','daily','customers','activities','csatRatings','productionWorkload']){
    assert.deepEqual(JSON.parse(JSON.stringify(sanitized[key])),[],key+' must be excluded from the Keila flow-only report');
  }
  assert.doesNotMatch(JSON.stringify(sanitized),/101001|Pessoa teste/);
});

test('Keila flow-only sanitizer also removes executive email highlights',()=>{
  const context={};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const packet={
    schema:'arquem-mail-v1',title:'Fluxo da Produção',from:'2026-12-01',to:'2026-12-07',
    productionFlow:{entered:8,exited:5,movements:[{id:'101001'}]},
    riskMatrix:[{risk:'Risco de pessoa',level:'Alto'}],
    actionPlan:[{action:'Ação individual',owner:'Pessoa teste'}],
    recommendations:['Recomendação de qualidade'],
    metrics:{minutes:600,appointments:12,tickets:5}
  };
  const safe=context.arquemPrepararPacoteKeila_(packet);
  for(const key of ['riskMatrix','actionPlan','recommendations']){
    assert.deepEqual(JSON.parse(JSON.stringify(safe[key])),[],key+' must be excluded');
  }
  const html=context.arquemEmailHtmlExecutivo_(packet);
  assert.match(html,/ENTRADAS/);
  assert.match(html,/SAÍDAS/);
  assert.doesNotMatch(html,/Risco de pessoa|Ação individual|Pessoa teste|Recomendação de qualidade/);
});

test('Keila executive charts use doughnut-style entry and exit composition',()=>{
  assert.match(extensionSource,/flowChart\?Charts\.newPieChart\(\):Charts\.newBarChart\(\)/);
  assert.match(extensionSource,/setOption\('pieHole',0\.62\)/);
  assert.match(extensionSource,/setChartType\(p\.productionFlow\?Charts\.ChartType\.PIE:Charts\.ChartType\.BAR\)/);
  assert.match(extensionSource,/setOption\('pieSliceText',p\.productionFlow\?'percentage':'none'\)/);
});

test('Keila XLSX keeps one executive doughnut chart and no duplicate summary bar chart',()=>{
  const start=extensionSource.indexOf('function arquemExecXlsx_(p, keep)');
  const end=extensionSource.indexOf('function ',start+20);
  const xlsx=extensionSource.slice(start,end<0?undefined:end);
  assert.match(extensionSource,/setChartType\(p\.productionFlow\?Charts\.ChartType\.PIE:Charts\.ChartType\.BAR\)/);
  assert.doesNotMatch(xlsx,/first\.newChart\(\)/);
});

test('executive email shows proportional entry and exit composition for Keila flow',()=>{
  const context={};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const html=context.arquemEmailHtmlExecutivo_({
    title:'Fluxo Produção',from:'2026-12-01',to:'2026-12-07',
    productionFlow:{entered:8,exited:2}
  });
  assert.match(html,/Composição das movimentações/);
  assert.match(html,/Entradas: 8 \(80\.0%\)/);
  assert.match(html,/Saídas: 2 \(20\.0%\)/);
  assert.match(html,/Saldo: 6/);
});

test('Keila executive KPIs report only entries, exits, balance and period',()=>{
  const context={};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const cards=JSON.parse(JSON.stringify(context.arquemMetricasExecutivas_({
    from:'2026-12-01',to:'2026-12-07',
    productionFlow:{entered:8,exited:5},
    productionQuality:[{ratings:9,excellent:8}]
  })));
  assert.deepEqual(cards,[
    ['ENTRADAS','8'],['SAÍDAS','5'],['SALDO DO PERÍODO','3'],['PERÍODO','2026-12-01 a 2026-12-07']
  ]);
});

test('real executive email renderer includes metrics, risks, actions and safe links',()=>{
  const context={};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const html=context.arquemEmailHtmlExecutivo_({
    schema:'arquem-mail-v1',title:'Relatório de homologação',from:'2026-12-01',to:'2026-12-07',
    metrics:{minutes:600,appointments:12,tickets:5},
    riskMatrix:[{risk:'Fila crítica',level:'Alto'}],
    actionPlan:[{action:'Revisar fila',owner:'Gestor',dueDate:'2026-12-20'}],
    recommendations:[{text:'Acompanhar os prazos'}]
  },{
    pdfUrl:'https://relatorios.example.test/relatorio.pdf',
    xlsxUrl:'javascript:alert(1)'
  });
  assert.match(html,/Relatório de homologação/);
  assert.match(html,/HORAS APONTADAS/);
  assert.match(html,/Fila crítica/);
  assert.match(html,/Revisar fila/);
  assert.match(html,/Acompanhar os prazos/);
  assert.match(html,/https:\/\/relatorios\.example\.test/);
  assert.doesNotMatch(html,/javascript:alert/);
});

test('PDF executive overview helper renders its real title and KPI table with Docs mocks',()=>{
  const context={DocumentApp:{
    HorizontalAlignment:{CENTER:'CENTER'},
    ParagraphHeading:{TITLE:'TITLE',HEADING1:'HEADING1'},
    VerticalAlignment:{CENTER:'CENTER'}
  }};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const paragraphs=[],tables=[];
  const textStyle={setBold(){return this;},setFontSize(){return this;},setForegroundColor(){return this;}};
  const paragraph=label=>({label,setAlignment(){return this;},setHeading(){return this;},editAsText(){return textStyle;}});
  const body={
    appendParagraph(value){paragraphs.push(String(value));return paragraph(String(value));},
    appendTable(rows){tables.push(rows);return {getCell(){return {
      setBackgroundColor(){return this;},editAsText(){return textStyle;},setVerticalAlignment(){return this;}
    };}};},
    appendHorizontalRule(){}
  };
  context.arquemAddExecutivePdfOverview_(body,{
    title:'PDF executivo real',from:'2026-12-01',to:'2026-12-07',
    metrics:{minutes:600,appointments:12,tickets:5},collaborators:[{name:'Equipe'}]
  });
  assert.ok(paragraphs.includes('PDF executivo real'));
  assert.ok(paragraphs.some(x=>x.includes('VISÃO EXECUTIVA E DETALHAMENTO')));
  assert.equal(tables.length,1);
  assert.ok(tables[0][0].includes('HORAS APONTADAS'));
});

test('Excel executive dashboard helper builds its real title and KPI cells with Sheets mocks',()=>{
  const context={};
  vm.createContext(context);
  vm.runInContext(extensionSource,context);
  const values=[],sheetNames=[];
  const range={
    merge(){return this;},setValue(v){values.push(String(v));return this;},
    setValues(v){values.push(...v.flat().map(String));return this;},
    setBackground(){return this;},setFontColor(){return this;},setFontWeight(){return this;},
    setFontSize(){return this;},setHorizontalAlignment(){return this;},
    setVerticalAlignment(){return this;},setWrap(){return this;}
  };
  const sheet={
    setHiddenGridlines(){},setColumnWidths(){},setColumnWidth(){},setRowHeight(){},setRowHeights(){},
    getRange(){return range;},setFrozenRows(){}
  };
  const ss={insertSheet(name){sheetNames.push(name);return sheet;}};
  context.arquemAddExecutiveExcelDashboard_(ss,{
    title:'Excel executivo real',from:'2026-12-01',to:'2026-12-07',
    metrics:{minutes:600,appointments:12,tickets:5},collaborators:[{name:'Equipe'}]
  });
  assert.deepEqual(sheetNames,['Painel Executivo']);
  assert.ok(values.includes('ARQUEM SISTEMAS  |  CENTRAL DE AUDITORIA'));
  assert.ok(values.includes('Excel executivo real'));
  assert.ok(values.includes('HORAS APONTADAS'));
});

test('homologation without sending never marks production ready',()=>{
  assert.match(extensionSource,/homologatedWithoutSend:true,productionReady:false/);
  assert.doesNotMatch(extensionSource,/productionReady:true/);
});
