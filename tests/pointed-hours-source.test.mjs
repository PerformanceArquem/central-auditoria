import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const githubPath=new URL('../',import.meta.url);
const source=path=>readFileSync(new URL(path,githubPath),'utf8');

test('Movidesk timeAppointments workTime is the exclusive source of Horas Apontadas',()=>{
 for(const file of [
  'supabase/functions/movidesk-incremental-sync/index.ts',
  'supabase/functions/movidesk-recent-appointments/index.ts',
  'api/audit-report-source.js'
 ]){
  const code=source(file);
  assert.match(code,/p\.workTime/);
  assert.doesNotMatch(code,/p\.workTime\s*\?\?\s*p\.accountedTime/);
 }
});

test('recent appointments never substitute accountedTime for workTime',()=>{
 const code=source('supabase/functions/movidesk-recent-appointments/index.ts');
 assert.match(code,/push\(p\.workTime,/);
 assert.doesNotMatch(code,/p\.workTime\s*\?\?\s*p\.accountedTime/);
});

test('chat IA derives displayed Horas Apontadas from synchronized duration_minutes',()=>{
 const code=source('supabase/functions/audit-ai-reports/index.ts');
 assert.match(code,/metric:'Horas Apontadas \(workTime do Movidesk\)'/);
 assert.match(code,/minutes\+=r\.duration_minutes/);
 assert.match(code,/sum\(rows\)\/60/);
});

test('report source must never prefer accountedTime over workTime',()=>{
 const code=source('api/audit-report-source.js');
 assert.match(code,/append\(p\.workTime,/);
 assert.doesNotMatch(code,/append\(p\.accountedTime,/);
});

test('recent reconciliation persists only appointments inside the requested date window',()=>{
 const code=source('supabase/functions/movidesk-recent-appointments/index.ts');
 assert.match(code,/function extract\(t:Record<string,unknown>,periodStart:string,periodEnd:string\)/);
 assert.match(code,/when<periodStart\|\|when>=periodEnd/);
 assert.match(code,/save\(full,c\.claimed_start,c\.claimed_end\)/);
});

test('incremental checkpoint advances completed pages without moving its window into the future',()=>{
 const sql=source('ops/sql/homologacao_audit_incremental_finish_window.sql');
 assert.match(sql,/p_count < 5/);
 assert.match(sql,/window_seconds/);
 assert.match(sql,/s\.window_end < v_now/);
 assert.match(sql,/LEAST\(/);
 assert.match(sql,/next_offset = CASE[\s\S]*?WHEN p_success AND p_count < 5 THEN 0[\s\S]*?s\.next_offset \+ p_count/);
 assert.match(sql,/SECURITY INVOKER/);
});
