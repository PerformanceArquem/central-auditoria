import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const backend=readFileSync('supabase/functions/audit-email-dispatch/index.ts','utf8');
const send=backend.slice(backend.indexOf('async function sendMail('),backend.indexOf('async function isAdmin('));

test('official report delivery sends only HTML and text, never PDF/XLSX payloads',()=>{
  assert.ok(send.includes('assertCorporateCopy({cleanSubject,cleanText,cleanHtml,cleanReportData})'),
    'Keep corporate content validation before sending');
  assert.ok(send.includes('texto: cleanText, html: cleanHtml'),
    'Send the rendered report body');
  assert.ok(!send.includes('reportData:cleanReportData'),
    'Never pass report data to Apps Script for attachment generation');
  assert.ok(!send.includes('REPORT_ATTACHMENTS_ENABLED'),
    'Report delivery must not depend on an attachment feature flag');
  assert.ok(!send.includes('capabilities.attachmentsVersion'),
    'Report delivery must not negotiate an attachment generator');
  assert.ok(!send.includes('formats.includes'),
    'PDF/XLSX format capabilities must not gate report delivery');
  assert.ok(!send.includes('result.anexos'),
    'Do not expect attachment counts from Apps Script');
});


test('backend exposes no attachment health or probe path',()=>{
  assert.ok(!backend.includes("attachment_health"),'No obsolete attachment health action');
  assert.ok(!backend.includes("attachment_probe"),'No obsolete cron attachment probe');
  assert.ok(!backend.includes("attachmentIntegration"),'Dispatch health must not advertise attachment status');
});

test('Keila report remains isolated and scheduled dispatch remains idempotent',()=>{
  const start=backend.indexOf('async function dispatchKeilaProductionFlow(');
  const end=backend.indexOf('\ntype ReportTotals',start);
  assert.ok(start>=0&&end>start,'Scheduled Keila dispatch must exist');
  const section=backend.slice(start,end);
  assert.ok(section.includes("'production-flow-keila:'"),'Unique key per recipient and period');
  assert.ok(section.includes("':'+task.kind+':'+task.from+':'+task.to"),'Period and report kind in unique key');
  assert.ok(section.includes('if(existing.length)'),'Any preexisting delivery must suppress retries');
  assert.ok(section.includes('on_conflict=dispatch_key'),'Concurrent dispatches must reserve idempotently');
  assert.ok(section.includes('resolution=ignore-duplicates'),'Reservation conflict must not overwrite');
  assert.ok(section.includes('if(!inserted?.length)'),'Only the winner can send');
  assert.ok(section.includes("status:'failed'"),'Failure must be recorded for manual review');
  assert.ok(!section.includes("method:'DELETE'"),'Cannot delete deduplication record automatically');
  assert.ok(!section.includes('REPORT_ATTACHMENTS_ENABLED'),'Keila dispatch must not require PDF/XLSX');
});
