import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../apps-script/intelligence-triage-mail.gs', import.meta.url), 'utf8');

function fixture(initial, fail = false) {
  const properties = new Map(initial ? [['TRIAGE_digest', initial]] : []);
  const sent = [];
  const context = vm.createContext({
    console: { error() {} },
    Error,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => properties.get(key),
        setProperty: (key, value) => properties.set(key, value)
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: () => [],
      base64EncodeWebSafe: () => 'digest'
    },
    MailApp: {
      getRemainingDailyQuota: () => 100,
      sendEmail: message => { if (fail) throw Error('Resposta incerta'); sent.push(message); }
    }
  });
  vm.runInContext(code, context);
  const request = {
    action: 'triage_send_html_only',
    email: 'zanona@arquem.com.br',
    dispatchKey: 'intelligence-triage:2026-11-13:zanona@arquem.com.br',
    assunto: 'Triagem da Inteligência',
    texto: 'Relatório de triagem.',
    html: '<html><body><h1>Relatório de triagem</h1></body></html>',
    report: { schema: 'arquem-triage-v1', date: '2026-11-13', items: [], metrics: { total: 0 } }
  };
  return { properties, sent, request, run: value => context.arquemTriageAction_(value || request) };
}

test('validação HTML-only não envia e não cria anexos', () => {
  const f = fixture();
  const result = f.run({ ...f.request, action: 'triage_validate_html_only' });
  assert.equal(result.sucesso, true);
  assert.equal(result.htmlOnly, true);
  assert.equal(result.attachments, 0);
  assert.equal(result.sent, false);
  assert.equal(f.sent.length, 0);
});

test('envia somente corpo HTML/texto e deduplica a repetição', () => {
  const f = fixture();
  const first = f.run();
  assert.equal(first.accepted, true);
  assert.equal(first.attachments, 0);
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].to, 'zanona@arquem.com.br');
  assert.equal('attachments' in f.sent[0], false);
  assert.equal(f.run().deduplicated, true);
  assert.equal(f.sent.length, 1);
});

test('tentativa em andamento impede repetição incerta', () => {
  const f = fixture('2026-11-13T12:00:00Z');
  assert.equal(f.run().sucesso, false);
  assert.equal(f.sent.length, 0);
});

test('falha após início mantém bloqueio de duplicidade', () => {
  const f = fixture(null, true);
  assert.equal(f.run().sucesso, false);
  assert.ok(f.properties.get('TRIAGE_digest'));
  assert.equal(f.run().sucesso, false);
  assert.equal(f.sent.length, 0);
});

test('destinatário fora da lista não recebe mensagem', () => {
  const f = fixture();
  assert.equal(f.run({ ...f.request, email: 'outro@arquem.com.br' }).sucesso, false);
  assert.equal(f.sent.length, 0);
});

test('ação antiga de anexos fica desativada', () => {
  const f = fixture();
  assert.equal(f.run({ ...f.request, action: 'triage_send' }).sucesso, false);
  assert.equal(f.sent.length, 0);
});
