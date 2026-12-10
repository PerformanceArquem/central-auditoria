import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const policy=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/audit-email-dispatch/report-data-query.ts',import.meta.url),'utf8'));
const {reportClientTicketIds,comparisonHistoryFilter}=await import('data:text/javascript;base64,'+Buffer.from(policy).toString('base64'));

test('client lookup is restricted to unique numeric ticket IDs used by report data',()=>{
 const ids=reportClientTicketIds([
  {ticket_id:1001},{ticket_id:'1002'},{ticket_id:1001},{ticket_id:'not-a-ticket'},{ticket_id:null}
 ],{attachmentTickets:[{id:'1003'},{id:1002},{id:'../../unsafe'}]});
 assert.deepEqual(ids,['1001','1002','1003']);
});

test('history query uses indexed update-date lower bound and keeps local Sao Paulo offset',()=>{
 assert.equal(
  comparisonHistoryFilter('2026-12-01'),
  'last_update_source=gte.2026-12-01T00%3A00%3A00-03%3A00'
 );
});

test('invalid calendar dates are rejected before building a database filter',()=>{
 for(const value of ['2026-02-30','2026-13-01','2026-12-1','not-a-date'])
  assert.throws(()=>comparisonHistoryFilter(value));
});

test('dispatcher no longer downloads the full client view or unbounded ticket histories',()=>{
 const source=readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts',import.meta.url),'utf8');
 assert.doesNotMatch(source,/clientSource\(\)/);
 assert.match(source,/ticket_id=in\.\('\+batch\+'\)/);
 assert.match(source,/comparisonHistoryFilter\(start\)/);
 assert.match(source,/withPhase\('comparativos\/histórico de chamados'/);
 assert.match(source,/withPhase\('métricas de Voz\/Chat'/);
 assert.match(source,/withPhase\('conexão Apps Script\/Gmail'/);
});
