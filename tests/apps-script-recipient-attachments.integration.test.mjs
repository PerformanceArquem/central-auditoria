import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Executa somente o handler do Apps Script em VM isolada.
// MailApp.sendEmail é substituído por um coletor em memória: nenhum e-mail sai.
const source = readFileSync(
  new URL('../apps-script/central-auditoria-emails-completo.gs', import.meta.url),
  'utf8'
);
const start = source.indexOf('function doPost(e) {');
assert.notEqual(start, -1, 'handler doPost deve existir');
const nextFunction = source.indexOf('\nfunction ', start + 1);
const handlerSource = source.slice(start, nextFunction === -1 ? source.length : nextFunction);

function makeHarness() {
  const sent = [];
  const props = new Map([
    ['MAIL_SECRET', 'test-secret'],
    ['ARQUEM_ATTACHMENTS_VALIDATED', 'true']
  ]);
  const sandbox = {
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => props.get(key) ?? null })
    },
    MailApp: {
      getRemainingDailyQuota: () => 100,
      sendEmail: message => sent.push(message)
    },
    arquemCapacidadesAnexos_: () => ({ paperTemplateConfigured: true }),
    arquemCreateReportAttachments_: () => [
      { name: 'relatorio.pdf', contentType: 'application/pdf' },
      { name: 'relatorio.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
    ],
    resposta: value => value,
    console: { error() {} }
  };
  vm.runInNewContext(handlerSource + '\nthis.doPost = doPost;', sandbox);
  return { doPost: sandbox.doPost, sent };
}

function request(data) {
  return { postData: { contents: JSON.stringify(data) } };
}

test('destinatário sem reportData é enviado sem propriedade attachments', () => {
  const { doPost, sent } = makeHarness();
  const result = doPost(request({
    token: 'test-secret',
    email: 'performance@arquem.com.br',
    assunto: 'Teste simulado sem anexos',
    texto: 'Corpo de teste'
  }));

  assert.equal(result.sucesso, true);
  assert.equal(result.anexos, 0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'performance@arquem.com.br');
  assert.equal(Object.hasOwn(sent[0], 'attachments'), false);
});

test('destinatário com reportData validado mantém PDF e XLSX', () => {
  const { doPost, sent } = makeHarness();
  const result = doPost(request({
    token: 'test-secret',
    email: 'inteligencia.gerencia@arquem.com.br',
    assunto: 'Teste simulado com anexos',
    texto: 'Corpo de teste',
    reportData: { schema: 'arquem-mail-v1' }
  }));

  assert.equal(result.sucesso, true);
  assert.equal(result.anexos, 2);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].attachments.length, 2);
});

test('token inválido não chama MailApp.sendEmail', () => {
  const { doPost, sent } = makeHarness();
  const result = doPost(request({
    token: 'wrong-secret',
    email: 'performance@arquem.com.br',
    assunto: 'Teste',
    texto: 'Corpo'
  }));

  assert.equal(result.sucesso, false);
  assert.equal(sent.length, 0);
});
