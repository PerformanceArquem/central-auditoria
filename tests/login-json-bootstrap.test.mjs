import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const helperSource = await readFile(new URL('../ui/api-json.js', import.meta.url), 'utf8');
const browser = { window: {} };
vm.runInNewContext(helperSource, browser, { filename: 'ui/api-json.js' });
const readApiJson = browser.window.tmReadApiJson;

function response({status=200,body='{}',contentType='application/json; charset=utf-8'}={}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => name.toLowerCase()==='content-type' ? contentType : null },
    text: async () => body
  };
}

test('login API JSON helper reads valid public configuration', async () => {
  const result = await readApiJson(response({
    body: JSON.stringify({supabaseUrl:'https://project.supabase.co',supabaseAnonKey:'sb_publishable_test'})
  }), 'API de autenticação');
  assert.equal(result.supabaseUrl, 'https://project.supabase.co');
});

test('login API JSON helper converts an empty 404 into a readable error', async () => {
  await assert.rejects(
    readApiJson(response({status:404,body:'',contentType:''}), 'API de autenticação'),
    /indisponível \(HTTP 404\)/
  );
});

test('login API JSON helper rejects empty successful responses without JSON parse errors', async () => {
  await assert.rejects(
    readApiJson(response({body:''}), 'API de autenticação'),
    /resposta vazia/
  );
});

test('login API JSON helper rejects HTML even when the HTTP status is 200', async () => {
  await assert.rejects(
    readApiJson(response({body:'<!doctype html><title>Not Found</title>',contentType:'text/html'}), 'API de autenticação'),
    /não respondeu em JSON/
  );
});

test('login API JSON helper rejects malformed JSON with a clear message', async () => {
  await assert.rejects(
    readApiJson(response({body:'{"supabaseUrl":',contentType:'application/json'}), 'API de autenticação'),
    /JSON inválido/
  );
});

test('login API JSON helper preserves a server JSON error message', async () => {
  await assert.rejects(
    readApiJson(response({status:503,body:JSON.stringify({error:'Configuração ausente'})}), 'API de autenticação'),
    /Configuração ausente/
  );
});

test('login page validates the API response before creating the Supabase client', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const workerHtml = await readFile(new URL('../cloudflare/admin-settings-index.mjs', import.meta.url), 'utf8');
  assert.ok(html.includes(helperSource.trim()), 'the tested response reader must be embedded in the HTML returned at /');
  assert.match(html, /window\.tmReadApiJson\(response, 'API de autenticação'\)/);
  assert.doesNotMatch(html, /const config = await response\.json\(\)/);
  assert.match(html, /typeof config\.supabaseUrl !== 'string'/);
});
