import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const helperSource = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/audit-email-dispatch/personal-report-exclusions.ts', import.meta.url), 'utf8'));
const {isExcludedPersonalAppointmentRecipient} = await import('data:text/javascript;base64,' + Buffer.from(helperSource).toString('base64'));
const dispatchSource = readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8');

test('excludes only personal daily/weekly/monthly/annual profile candidates for Keila and Carla', () => {
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'sector',collaborator_name:'Keila Carolyne'}), true);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'sector',collaborator_names:['Carla Cristina Canestraro']}), true);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'individual',collaborator_name:'Carla Cristina Canestraro'}), true);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'sector',collaborator_name:'Alan Reis'}), false);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'sector',collaborator_names:['Keila Carolyne','Alan Reis']}), false);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'sector',collaborator_name:null,collaborator_names:[]}), false);
});

test('preserves all management/team profiles, including those that name Keila or Carla', () => {
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'management',name:'Keila — Inteligência',sectors:['Qualidade','Sucesso do Cliente']}), false);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'management',name:'Direção',collaborator_names:['Keila Carolyne','Carla Cristina Canestraro']}), false);
  assert.equal(isExcludedPersonalAppointmentRecipient({scope:'sector',name:'Carla — Balancete do Suporte',sectors:['Suporte'],collaborator_name:null}), false);
});

test('scheduled report planner applies the exclusion before creating periodic jobs', () => {
  const match = dispatchSource.match(/function scheduledReports\([\s\S]*?return tasks\.sort/);
  assert.ok(match, 'scheduledReports definition must remain discoverable');
  assert.match(match[0], /isExcludedPersonalAppointmentRecipient\(r\)\)continue/);
});


test('also blocks manual individual report previews/sends and failed-delivery retries', () => {
  const manualStart = dispatchSource.indexOf('async function manualOfficial');
  const retryStart = dispatchSource.indexOf('async function failedReportAction');
  assert.ok(manualStart >= 0 && retryStart >= 0);
  const manualBlock = dispatchSource.slice(manualStart, manualStart + 1800);
  const retryBlock = dispatchSource.slice(retryStart, retryStart + 1200);
  assert.match(manualBlock, /if\(isExcludedPersonalAppointmentRecipient\(rec\)\)/);
  assert.match(retryBlock, /if\(isExcludedPersonalAppointmentRecipient\(rec\)\)/);
});
