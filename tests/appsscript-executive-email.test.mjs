import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const start=source.indexOf('function arquemEmailHtmlExecutivo_(packet, links)');
assert.notEqual(start,-1,'executive email renderer must exist');
const end=source.indexOf('\nfunction ',start+20);
assert.notEqual(end,-1,'executive email renderer must have a clear end');
const html=source.slice(start,end);

test('executive email includes structured risks, actions and recommendations',()=>{
  assert.match(html,/p\.riskMatrix/);
  assert.match(html,/p\.actionPlan/);
  assert.match(html,/p\.recommendations/);
  assert.match(html,/Risco identificado:/);
  assert.match(html,/Recomendação:/);
  assert.match(html,/responsável:/);
  assert.match(html,/prazo:/);
});

test('executive email only creates HTTPS attachment links',()=>{
  assert.match(html,/safeUrl/);
  assert.match(html,/https:/);
  assert.match(html,/safeUrl\(l\.pdfUrl\)/);
  assert.match(html,/safeUrl\(l\.xlsxUrl\)/);
  assert.doesNotMatch(html,/href=.*esc\(l\.(?:pdf|xlsx)Url/);
});
