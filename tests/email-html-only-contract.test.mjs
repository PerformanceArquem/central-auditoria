import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const edge=await readFile(new URL('../supabase/functions/audit-email-dispatch/index.ts',import.meta.url),'utf8');
const sender=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const renderer=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');

test('official dispatch requires the executive HTML capability, not PDF or Excel',()=>{
  assert.match(edge,/withExecutiveHtml=!!cleanReportData/);
  assert.match(edge,/formats\.includes\('html'\)/);
  assert.doesNotMatch(edge,/REPORT_ATTACHMENTS_ENABLED/);
  assert.doesNotMatch(edge,/formats\.includes\('pdf'\)|formats\.includes\('xlsx'\)/);
  assert.match(edge,/result\.formato!=='html'/);
});

test('Keila production flow uses the same HTML-only readiness contract',()=>{
  const start=edge.indexOf('async function requireKeilaGeneratorReady()');
  const end=edge.indexOf('async function dispatchKeilaProductionFlow',start);
  const block=edge.slice(start,end);
  assert.match(block,/formats\.includes\('html'\)/);
  assert.doesNotMatch(block,/pdf|xlsx|Excel/i);
});

test('Apps Script dispatch sends HTML body without attachment options',()=>{
  const start=sender.indexOf('function doPost(e)');
  const end=sender.indexOf('function arquemPrepararHtmlEmail_',start);
  const source=sender.slice(start,end);
  assert.match(source,/htmlBody/);
  const sendStart=source.indexOf('MailApp.sendEmail({');
  const sendEnd=source.indexOf('});',sendStart);
  assert.notEqual(sendStart,-1);
  assert.doesNotMatch(source.slice(sendStart,sendEnd),/attachments\\s*:/);
  assert.match(source,/formato:'html'/);
});
test('executive HTML includes late-adjustment summary and excludes document links',()=>{
  const start=renderer.indexOf('function arquemEmailHtmlExecutivo_');
  const end=renderer.indexOf('function arquemTesteEmailHtmlExecutivoSemEnvio',start);
  const block=renderer.slice(start,end);
  assert.match(block,/Posição dos apontamentos/);
  assert.doesNotMatch(block,/Abrir PDF|Abrir Excel/);
});

test('automatic email dispatch is restricted to 09h Brasília and noon partial is disabled',()=>{
  const dispatchStart=edge.indexOf('async function dispatch(payload');
  const dispatchEnd=edge.indexOf('async function isAdmin',dispatchStart);
  const dispatch=edge.slice(dispatchStart,dispatchEnd);
  assert.match(dispatch,/localHour!==9/);
  assert.match(dispatch,/09h00–09h59/);
  const noonStart=edge.indexOf('async function dispatchNoonPartial()');
  const noonEnd=edge.indexOf('async function handleRequest',noonStart);
  const noon=edge.slice(noonStart,noonEnd);
  assert.match(noon,/Envio parcial do meio-dia desativado/);
  assert.match(noon,/return json\(\{ok:true,skipped:/);
});

test('executive packet carries only evidence-based ticket risks and action items',()=>{
  const start=edge.indexOf('function reportPacket(');
  const end=edge.indexOf('async function sendMail(',start);
  const packet=edge.slice(start,end);
  assert.match(packet,/mainTickets:/);
  assert.match(packet,/riskMatrix:/);
  assert.match(packet,/actionPlan:/);
  assert.match(packet,/ticketMetrics\.overdue/);
  assert.match(packet,/ticketMetrics\.stalled/);
});

test('HTML renderer displays tickets, risk matrix, recommendations and action plan',()=>{
  const start=renderer.indexOf('function arquemEmailHtmlExecutivo_');
  const end=renderer.indexOf('function arquemTesteEmailHtmlExecutivoSemEnvio',start);
  const block=renderer.slice(start,end);
  for(const section of ['Principais chamados em aberto','Matriz de riscos','Análise e recomendações','Plano de ação']){
    assert.ok(block.includes(section),section+' section must be rendered');
  }
  assert.match(block,/mainTickets/);
  assert.match(block,/riskMatrix/);
  assert.match(block,/actionPlan/);
});

test('Apps Script capabilities report section and timing support only after real validation',()=>{
  const start=sender.indexOf("if (dados.action === 'capabilities')");
  const end=sender.indexOf("const email =",start);
  const block=sender.slice(start,end);
  assert.match(block,/arquemExecCapacidadesAnexos_/);
  assert.match(block,/validated\.sectionPermissionsSupported===true/);
  assert.match(block,/validated\.postCloseAdjustmentsSupported===true/);
  assert.doesNotMatch(block,/sectionPermissionsSupported:true|postCloseAdjustmentsSupported:true/);
});


test('preview_audit may return a partial preview without the historical checkpoint, while real sends stay blocked',()=>{
  const start=edge.indexOf('async function manualOfficial(');
  const end=edge.indexOf('// Disparo avulso explicitamente autorizado',start);
  const block=edge.slice(start,end);
  assert.match(block,/let checkpoint:R/);
  assert.match(block,/catch\(ex\)\s*\{\s*if\(!previewOnly\) throw ex/);
  assert.match(block,/checkpoint=\{completed:false,last_error:err\(ex\)\}/);
  assert.match(block,/const partial = !checkpoint\.completed \|\| !coverage\.ready/);
  const gateStart=edge.indexOf('async function requireProductionReady()');
  const gateEnd=edge.indexOf('async function source(',gateStart);
  assert.match(edge.slice(gateStart,gateEnd),/const s = await state\(\)/);
  assert.match(edge.slice(gateStart,gateEnd),/s\.completed !== true/);
});
