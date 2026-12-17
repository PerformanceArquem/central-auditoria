import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8');

function between(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(a, -1, `missing section: ${start}`);
  assert.notEqual(b, -1, `missing section end: ${end}`);
  return source.slice(a, b);
}

test('manual report preview returns the complete HTML body and never claims to send', () => {
  const manual = between('async function manualOfficial(payload: R)', '// Disparo avulso explicitamente autorizado');
  assert.match(manual, /if \(previewOnly\) return json\(\{ok:true,preview:true,sent:false,format:'html'/);
  assert.match(manual, /html:reportEmailHtml\(/);
  assert.match(manual, /text:report\.text\+overview\.text\+quality\.text/);
});

test('missing historical checkpoint degrades only the preview to partial', () => {
  const manual = between('async function manualOfficial(payload: R)', '// Disparo avulso explicitamente autorizado');
  assert.match(manual, /try \{ checkpoint=await state\(\); \}/);
  assert.match(manual, /if\(!previewOnly\) throw ex;/);
  assert.match(manual, /checkpoint=\{completed:false,last_error:err\(ex\)\}/);
});

test('official report dispatch is HTML-only and does not forward attachment packets', () => {
  const sender = between('async function sendMail(', 'async function isAdmin(');
  assert.doesNotMatch(sender, /withAttachments/);
  assert.doesNotMatch(sender, /action:\s*['"]capabilities['"]/);
  assert.doesNotMatch(sender, /reportData:\s*cleanReportData/);
  assert.match(sender, /html:\s*cleanHtml/);
  assert.match(sender, /assertEmailDeliveryEnabled\(db\)/);
});

test('HTML-only policy does not bypass the delivery pause guard', () => {
  const sender = between('async function sendMail(', 'async function isAdmin(');
  assert.ok(sender.indexOf('assertEmailDeliveryEnabled(db)') < sender.indexOf('const res = await fetch(endpoint'));
});

test('executive HTML includes ticket risk matrix, priority list, recommendations and action plan', () => {
  assert.match(source, /function ticketExecutiveHtml\(tickets:R\)/);
  assert.match(source, /Matriz de riscos/);
  assert.match(source, /Principais chamados para acompanhamento/);
  assert.match(source, /Análise e recomendações/);
  assert.match(source, /Plano de ação/);
  assert.match(source, /A definir pela gestão/);
  assert.match(source, /slaPaused:paused/);
});

test('all report rendering paths pass the real ticket snapshot into the executive section', () => {
  const calls = [...source.matchAll(/reportEmailHtml\(/g)].map(m => m.index);
  assert.ok(calls.length >= 8);
  const rendered = calls.slice(1).map(index => {
    const end = source.indexOf(');', index);
    return source.slice(index, end < 0 ? index + 600 : end + 2);
  });
  assert.ok(rendered.every(call => /,tickets\)|,alerts\)/.test(call)),
    'every report rendering call must pass its current ticket snapshot');
});

test('scheduled official reports do not request read receipts; manual test retains anonymous open tracking', () => {
  const receiptCalls = [...source.matchAll(/receiptContext\(key,/g)];
  assert.equal(receiptCalls.length, 1);
  const manual = between('async function manualOfficial(payload: R)', '// Disparo avulso explicitamente autorizado');
  assert.match(manual, /receiptContext\(key,rec,from,to\)/);
});

test('missing recent reconciliation checkpoint degrades only the preview to partial', () => {
  const manual = between('async function manualOfficial(payload: R)', '// Disparo avulso explicitamente autorizado');
  assert.match(manual, /try \{ coverage=await recentCoverage\(from,to\); \}/);
  assert.match(manual, /if\(!previewOnly\) throw ex;/);
  assert.match(manual, /coverage=\{ready:false,covered:false,fresh:false,lastError:err\(ex\)\}/);
});

test('deleted tickets are excluded for boolean and string deletion flags', () => {
  assert.match(source, /const isDeletedTicket=\(value:unknown\)=>value===true\|\|norm\(value\)==='true';/);
  assert.match(source, /isDeletedTicket\(t\.isDeleted\)/);
  const isDeletedTicket = value => value === true || String(value ?? '').normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '').trim().toLowerCase() === 'true';
  for (const value of [true, 'true', ' TRUE ', 'True']) assert.equal(isDeletedTicket(value), true);
  for (const value of [false, 'false', null, undefined, '', 1, 'deleted']) assert.equal(isDeletedTicket(value), false);
});
