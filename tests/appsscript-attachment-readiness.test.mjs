import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const backend=readFileSync('supabase/functions/audit-email-dispatch/index.ts','utf8');
const send=backend.slice(backend.indexOf('async function sendMail('),backend.indexOf('async function isAdmin('));

test('official report delivery is HTML/text only and does not request Apps Script attachments',()=>{
  assert.ok(send.includes('texto: cleanText, html: cleanHtml'));
  assert.ok(!send.includes('reportData:cleanReportData'));
  assert.ok(!backend.includes('attachment_health'));
  assert.ok(!backend.includes('attachment_probe'));
  assert.ok(!backend.includes('attachmentIntegration'));
});

test('legacy attachment generator is not part of the active backend flow',()=>{
  assert.ok(!backend.includes('arquemCreateReportAttachments_'));
  assert.ok(!backend.includes('REPORT_ATTACHMENTS_ENABLED'));
  assert.ok(!backend.includes('capabilities.attachmentsVersion'));
});
