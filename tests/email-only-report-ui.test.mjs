import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html=await readFile(new URL('../index.html',import.meta.url),'utf8');

test('admin UI describes official report delivery as HTML/text without attachments',()=>{
  assert.match(html,/Relatórios oficiais são entregues no corpo do e-mail em HTML\/texto, sem anexos PDF ou XLSX/);
  assert.doesNotMatch(html,/emailAttachmentReadinessCard|emailAttachmentCheckButton|imAttachmentsCheck|imAttachmentsStatus/);
  assert.doesNotMatch(html,/Verificar PDF e Excel \(sem envio\)|Para ativar os anexos/);
});

test('admin UI no longer invokes an attachment health endpoint',()=>{
  assert.doesNotMatch(html,/action:'attachment_health'/);
  assert.doesNotMatch(html,/async function emailAttachmentCheck\(/);
  assert.doesNotMatch(html,/async function checkAttachments\(/);
  assert.match(html,/async function monitorDispatch\(/);
  assert.match(html,/action:'dispatch_health'/);
});
