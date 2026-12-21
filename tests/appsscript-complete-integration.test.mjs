import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const backend=readFileSync('supabase/functions/audit-email-dispatch/index.ts','utf8');
const send=backend.slice(backend.indexOf('async function sendMail('),backend.indexOf('async function isAdmin('));

test('email transport receives only the rendered text and HTML report bodies',()=>{
  assert.ok(send.includes('texto: cleanText, html: cleanHtml'));
  assert.ok(!send.includes('reportData:cleanReportData'));
  assert.ok(!send.includes('attachments:'));
  assert.ok(!send.includes('result.anexos'));
});

test('obsolete attachment capabilities and probe endpoints are absent',()=>{
  assert.ok(!backend.includes('attachment_health'));
  assert.ok(!backend.includes('attachment_probe'));
  assert.ok(!backend.includes('attachmentIntegration'));
});
