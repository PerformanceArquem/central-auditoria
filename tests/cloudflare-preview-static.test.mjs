import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../cloudflare-preview/index.html', import.meta.url), 'utf8');
const headers = readFileSync(new URL('../cloudflare-preview/_headers', import.meta.url), 'utf8');
const docs = readFileSync(new URL('../ops/CLOUDFLARE_FREE_MIGRATION_AUDIT.md', import.meta.url), 'utf8');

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
});

test('Cloudflare preview allows local report switching and browser PDF printing', () => {
  assert.match(html, /id="tab-intelligence"/);
  assert.match(html, /id="tab-support"/);
  assert.match(html, /id="printBtn"/);
  assert.match(html, /window\.print\(\)/);
});

test('Cloudflare deployment instructions restrict output and branch scope', () => {
  assert.match(docs, /Build output directory: `cloudflare-preview`/);
  assert.match(docs, /Automatic production branch deployments: \*\*desativar\*\*/);
  assert.match(docs, /homologacao\/\*/);
  assert.match(docs, /Access policy/i);
});
