import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261210090000_email_retention_cleanup.sql', import.meta.url), 'utf8');

test('retention migration deletes only expired ready prepared reports', () => {
  assert.match(sql, /p\.expires_at < now\(\)/);
  assert.match(sql, /p\.status = 'ready'/);
  assert.match(sql, /d\.status = 'processing'/);
  assert.match(sql, /not exists\s*\([\s\S]*audit_email_sector_dispatches[\s\S]*\)/);
});

test('technical and morning data use the approved retention windows', () => {
  assert.match(sql, /audit_email_run_logs[\s\S]*created_at < now\(\) - interval '30 days'/);
  assert.match(sql, /audit_report_morning_preparations[\s\S]*prepared_at < now\(\) - interval '90 days'/);
  assert.match(sql, /audit_triage_snapshots[\s\S]*created_at < now\(\) - interval '30 days'/);
});

test('triage snapshots with dispatch references and dispatch history are preserved', () => {
  assert.match(sql, /not exists\s*\([\s\S]*audit_triage_dispatches d[\s\S]*d\.snapshot_id = s\.id[\s\S]*\)/);
  assert.doesNotMatch(sql, /delete from public\.audit_email_sector_dispatches/i);
  assert.doesNotMatch(sql, /delete from public\.audit_triage_dispatches/i);
  assert.doesNotMatch(sql, /delete from public\.audit_email_read_receipts/i);
});

test('cron history is pruned to 30 days and the daily job is scheduled once', () => {
  assert.match(sql, /cron\.job_run_details[\s\S]*coalesce\(end_time, start_time\) < now\(\) - interval '30 days'/);
  assert.match(sql, /where jobname = 'audit-cleanup-transient-records-daily'/);
  assert.match(sql, /'20 6 \* \* \*'/);
});

test('routine execution is restricted to postgres and runs as invoker', () => {
  assert.match(sql, /security invoker/i);
  assert.match(sql, /revoke all on function public\.audit_cleanup_transient_records\(\)[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(sql, /grant execute on function public\.audit_cleanup_transient_records\(\) to postgres/i);
});
