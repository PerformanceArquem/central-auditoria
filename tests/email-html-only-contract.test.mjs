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
