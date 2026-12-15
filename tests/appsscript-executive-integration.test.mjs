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

test('main attachment entrypoint delegates to the real executive generator',()=>{
  assert.match(mainSource,/function arquemCreateReportAttachments_\(packet\)\s*\{[\s\S]*?return arquemExecCreateReportAttachments_\(packet\);/);
  assert.match(extensionSource,/function arquemExecCreateReportAttachments_\(packet\)/);
  assert.match(extensionSource,/const pdf\s*=\s*arquemExecPdf_\(packet, keep\)/);
  assert.match(extensionSource,/const xlsx\s*=\s*arquemExecXlsx_\(packet, keep\)/);
});

test('real PDF and XLSX renderers invoke the executive overview and dashboard',()=>{
  assert.match(extensionSource,/function arquemExecPdf_\(p, keep\)[\s\S]*?arquemAddExecutivePdfOverview_\(body,p\)/);
  assert.match(extensionSource,/function arquemExecXlsx_\(p, keep\)[\s\S]*?arquemAddExecutiveExcelDashboard_\(ss,p\)/);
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

test('homologation without sending never marks production ready',()=>{
  assert.match(extensionSource,/homologatedWithoutSend:true,productionReady:false/);
  assert.doesNotMatch(extensionSource,/productionReady:true/);
});
