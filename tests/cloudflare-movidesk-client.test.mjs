import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function movideskPageGet() {
  const start = html.indexOf('  const get=async(exp,skip)=>{');
  assert.notEqual(start, -1, 'Movidesk page fetch helper must exist');
  const end = html.indexOf('\n  try{', start);
  assert.ok(end > start, 'Movidesk page fetch helper must end before the sync try block');
  return html.slice(start, end);
}

test('Movidesk page fetch makes exactly one request and does not retry HTTP 429', () => {
  const helper = movideskPageGet();
  assert.equal((helper.match(/window\.tmFetch\(/g) || []).length, 1);
  assert.match(helper, /if\(r\.status===429\)/);
  assert.match(helper, /e\.status=429;throw e/);
  assert.doesNotMatch(helper, /for\s*\(/);
  assert.doesNotMatch(helper, /while\s*\(/);
  assert.doesNotMatch(helper, /sleep\(20000\)/);
  assert.match(helper, /interrompida para evitar novas chamadas/);
});

test('Movidesk pagination remains bounded to 100 rows per page and 20,000 tickets total', () => {
  assert.match(html, /\$top:'100'/);
  assert.match(html, /while\(!done&&all\.length<20000\)/);
  assert.match(html, /const W=5/);
  assert.match(html, /skip\+=W\*100/);
});

test('Movidesk retry behavior documents the 250-per-minute full-sync allowance', () => {
  const docs = readFileSync(new URL('../ops/CLOUDFLARE_WORKER_MIGRATION.md', import.meta.url), 'utf8');
  const config = readFileSync(new URL('../wrangler.worker.toml', import.meta.url), 'utf8');
  assert.match(config, /name = "MOVIDESK_RATE_LIMIT"[\s\S]*?limit = 250/);
  assert.match(docs, /250 consultas por usuário por 60 segundos/);
  assert.match(docs, /não repete automaticamente uma página após HTTP 429/i);
});
