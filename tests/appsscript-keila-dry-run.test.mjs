import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const backend=readFileSync('supabase/functions/audit-email-dispatch/index.ts','utf8');
const flow=readFileSync('supabase/functions/audit-email-dispatch/production-flow-keila.ts','utf8');

test('Keila email payload contains aggregated entry and exit totals only',()=>{
  assert.ok(flow.includes('entered'));
  assert.ok(flow.includes('exited'));
  assert.ok(!flow.includes('movements'));
  assert.ok(!flow.includes('responsible'));
  assert.ok(!flow.includes('ticketId'));
});

test('Keila scheduled dispatch has no PDF/XLSX generator dependency',()=>{
  const start=backend.indexOf('async function dispatchKeilaProductionFlow(');
  const end=backend.indexOf('\ntype ReportTotals',start);
  assert.ok(start>=0&&end>start);
  const section=backend.slice(start,end);
  assert.ok(!section.includes('attachment'));
  assert.ok(!section.includes('reportData'));
  assert.ok(!section.includes('REPORT_ATTACHMENTS_ENABLED'));
});
