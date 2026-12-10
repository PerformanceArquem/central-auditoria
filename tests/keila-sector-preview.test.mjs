import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const edge = readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8');
const sectors = [
  'Treinamento',
  'Sucesso do Cliente',
  'Qualidade',
  'Testes (QA)',
  'Implantação',
  'Suporte',
  'Produção - CPO'
];

function manualOfficialSource() {
  const start = edge.indexOf('async function manualOfficial(payload: R)');
  assert.notEqual(start, -1, 'manualOfficial function must exist');
  const next = edge.indexOf('\nasync function ', start + 1);
  return edge.slice(start, next === -1 ? edge.length : next);
}

const manual = manualOfficialSource();

test('Keila preview explicitly allowlists all seven requested sectors', () => {
  const match = manual.match(/const allowedPreviewSectors = \[([^\]]+)\]/);
  assert.ok(match, 'sector allowlist must exist');
  const actual = [...match[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  assert.deepEqual(actual, sectors);
});

test('custom period and sector are rejected outside preview-only mode', () => {
  assert.match(manual, /if\s*\(!previewOnly\s*&&\s*customPreviewFields\)/);
  assert.match(manual, /Período e setor personalizados são permitidos somente em prévia/);
});

test('custom preview validates ISO dates, ordering, future dates and 370-day maximum', () => {
  assert.match(manual, /const validIsoDate = \(value: string\)/);
  assert.match(manual, /!validIsoDate\(fromValue\)/);
  assert.match(manual, /!validIsoDate\(toValue\)/);
  assert.match(manual, /fromValue > toValue/);
  assert.match(manual, /toValue > today/);
  assert.match(manual, /toValue > shift\(fromValue,369\)/);
});

test('report is scoped in memory to exactly the selected sector', () => {
  assert.match(manual, /\{\.\.\.rec, scope:'management', sector:null, sectors:\[customPreviewSector\]\}/);
  const build = buildReportSource();
  assert.match(build, /sameSector\(a\.sector\)/);
  assert.match(build, /const sameSector = \(sourceSector: unknown\) =>/);
});

test('preview response is read-only and returns before any delivery or dispatch write', () => {
  const previewBlock = manual.indexOf('if (customPreviewSector) {', manual.indexOf('const report = buildReport'));
  assert.notEqual(previewBlock, -1, 'custom preview early-return block must exist');
  const returnAt = manual.indexOf('return json({', previewBlock);
  const closing = manual.indexOf('\n  }', returnAt);
  assert.ok(returnAt > previewBlock && closing > returnAt, 'preview must return from manualOfficial');
  const deliveryAt = manual.indexOf('sendMail(', closing);
  assert.ok(deliveryAt > closing, 'ordinary manual delivery path should remain after the early return');
  assert.ok(returnAt < deliveryAt, 'custom preview must return before the delivery path');
  assert.match(manual.slice(returnAt, closing), /previewOnly:true/);
  assert.match(manual.slice(returnAt, closing), /readOnly:true/);
  assert.match(manual.slice(returnAt, closing), /sourceAppointments:report\.metrics\.appointments/);
});

function buildReportSource() {
  const start = edge.indexOf('function buildReport(');
  assert.notEqual(start, -1, 'buildReport function must exist');
  const next = edge.indexOf('\nfunction ', start + 1);
  return edge.slice(start, next === -1 ? edge.length : next);
}

test('legacy Sucesso alias remains mapped to Movidesk Sucesso do Cliente in the documented direction', () => {
  const build = buildReportSource();
  assert.match(build, /value === sector \|\| \(sector === 'sucesso' && value === 'sucesso do cliente'\)/);
  assert.match(manual, /sourceAppointments:report\.metrics\.appointments/);
});
