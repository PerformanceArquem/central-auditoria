import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../cloudflare-preview/index.html', import.meta.url), 'utf8');
const headers = readFileSync(new URL('../cloudflare-preview/_headers', import.meta.url), 'utf8');
const notFound = readFileSync(new URL('../cloudflare-preview/404.html', import.meta.url), 'utf8');
const docs = readFileSync(new URL('../ops/CLOUDFLARE_WORKER_MIGRATION.md', import.meta.url), 'utf8');

test('Cloudflare visual preview contains both isolated collective balancete samples', () => {
  assert.match(html, /Balancete de equipe · Inteligência/);
  assert.match(html, /Balancete de equipe · Suporte/);
  assert.match(html, /Testes \(QA\)/);
  assert.match(html, /Sucesso do Cliente/);
  assert.match(html, /Treinamento/);
  assert.match(html, /Amostra sintética|AMOSTRA SINTÉTICA/);
  assert.match(html, /SIM-101/);
  assert.match(html, /SIM-106/);
});

test('Cloudflare preview has only local interactions and no backend/API integration', () => {
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|new WebSocket|EventSource|supabase-js/i);
  assert.doesNotMatch(html, /\/api\/(?:movidesk|audit|ticket-manager)/i);
  assert.match(headers, /connect-src 'none'/);
  assert.match(headers, /X-Robots-Tag: noindex, nofollow, noarchive/i);
  assert.match(notFound,/Recurso não disponível nesta prévia/);
  assert.match(notFound,/dados fictícios/);
});

test('Cloudflare preview allows local report switching and browser PDF printing', () => {
  assert.match(html, /id="tab-intelligence"/);
  assert.match(html, /id="tab-support"/);
  assert.match(html, /id="printBtn"/);
  assert.match(html, /window\.print\(\)/);
});

test('Cloudflare preview remains static-only and Worker is the API migration target', () => {
  assert.match(docs,/Pages: somente prévia visual/);
  assert.match(docs,/Workers Static Assets/);
  assert.match(docs,/run_worker_first/);
  assert.match(docs,/não são encaminhadas para a Vercel/);
  assert.match(docs,/Access Policy/);
});
