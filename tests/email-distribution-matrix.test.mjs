import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../email-report-catalog.js',import.meta.url),'utf8');

test('catálogo separa visualmente diretoria/gerências e relatórios setoriais',()=>{
  assert.match(source,/1\. Diretoria e gerências/);
  assert.match(source,/2\. Relatórios setoriais/);
  assert.match(source,/r\.scope==='management'/);
  assert.match(source,/r\.scope!=='management'/);
});

test('catálogo destaca relatórios especiais em seção própria e mantém alertas separados',()=>{
  assert.match(source,/Fluxo da Produção/);
  assert.match(source,/Cobranças manuais/);
  assert.match(source,/emailCatalogSpecialRows/);
  assert.match(source,/specialRecipients/);
  assert.match(source,/Alertas operacionais são gerenciados separadamente em “Alertas e pendências”/);
});

test('catálogo sinaliza e-mails duplicados sem excluir nem alterar cadastros',()=>{
  assert.match(source,/Mesmo endereço em/);
  assert.match(source,/endereço\(s\) duplicado\(s\) para revisar/);
  assert.doesNotMatch(source,/\.delete\(/);
});

test('regra de anexos fica apenas informativa na matriz e não dispara mensagens',()=>{
  assert.match(source,/PDF e Excel preservados/);
  assert.match(source,/Sem PDF\/Excel/);
  assert.doesNotMatch(source,/MailApp\.sendEmail|functions\.invoke\(['"]audit-email-dispatch/);
});

// Preview trigger: validate the grouped email distribution matrix in Cloudflare Pages.
