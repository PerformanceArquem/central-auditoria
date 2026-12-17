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
