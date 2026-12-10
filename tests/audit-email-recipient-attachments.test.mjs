import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8');

test('anexos desativados somente para os destinatários individuais definidos', () => {
  const match = source.match(/const ATTACHMENTLESS_RECIPIENT_EMAILS = new Set\\(\\[([\\s\\S]*?)\\]\\);/);
  assert.ok(match, 'lista explícita de destinatários sem anexos');
  const emails = [...match[1].matchAll(/'([^']+@arquem\\.com\\.br)'/g)].map(item => item[1]);
  assert.deepEqual(emails.sort(), [
    'implantacao@arquem.com.br',
    'performance@arquem.com.br',
    'qa@arquem.com.br',
    'sucessocliente@arquem.com.br',
    'treinamento@arquem.com.br'
  ].sort());
  assert.ok(!emails.includes('inteligencia.gerencia@arquem.com.br'), 'consolidado da Keila mantém anexos');
  assert.match(source, /const withAttachments=!!cleanReportData && !attachmentlessRecipient;/);
  assert.match(source, /if\\(cleanReportData && !attachmentlessRecipient && E\\('REPORT_ATTACHMENTS_ENABLED'\\)!=='true'\\)/);
});

test('o payload do e-mail omite reportData quando o destinatário não recebe anexos', () => {
  assert.match(source, /\\.\\.\\.\\(withAttachments\\?\\{reportData:cleanReportData\\}:\\{\\}\\)/);
  assert.match(source, /if\\(previewOnly\\)return \\{subject:cleanSubject,html:cleanHtml,text:cleanText\\};/);
});
