import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../cloudflare/worker.baseline.mjs', import.meta.url), 'utf8');
const candidates = await readFile(new URL('../lib/monitoria-candidates-handler.js', import.meta.url), 'utf8');
const reviews = await readFile(new URL('../lib/monitoria-reviews-handler.js', import.meta.url), 'utf8');
const zenvia = await readFile(new URL('../lib/monitoria-zenvia-handler.js', import.meta.url), 'utf8');
const movidesk = await readFile(new URL('../lib/monitoria-movidesk-handler.js', import.meta.url), 'utf8');

test('legacy Monitoria static bundle removes obsolete manual extension-link instructions', () => {
  assert.ok(worker.includes('url.pathname === "/monitoria-selection.js" && request.method === "GET"'));
  assert.ok(worker.includes('const outdatedHint = ". Abra Configurações de ramais para confirmar o vínculo.";'));
  assert.ok(worker.includes('source.replaceAll(outdatedHint, ".")'));
  assert.ok(worker.includes('headers.set("Cache-Control", "no-store")'));
});

test('Cloudflare Worker sends Monitoria collaborator lookup to candidates handler with runtime env', () => {
  assert.match(worker, /import monitoriaCandidatesHandler from ["']\.\.\/lib\/monitoria-candidates-handler\.js["']/);
  assert.match(worker, /monitoria === "candidates"[\s\S]*?invokeNodeHandler\(monitoriaCandidatesHandler, request, \{\}, env\)/);
});

test('Cloudflare Worker sends Monitoria report/history requests to reviews handler with runtime env', () => {
  assert.match(worker, /import monitoriaReviewsHandler from ["']\.\.\/lib\/monitoria-reviews-handler\.js["']/);
  assert.match(worker, /monitoria === "reviews"[\s\S]*?invokeNodeHandler\(monitoriaReviewsHandler, request, \{\}, env\)/);
});

test('Node-compatible adapter forwards runtime env as the handler third argument', () => {
  assert.match(worker, /async function invokeNodeHandler\(handler, request, internalHeaders = \{\}, runtimeEnv = \{\}\)/);
  assert.match(worker, /handler\(req, res, runtimeEnv\)/);
});

test('Monitoria handlers read Supabase bindings directly from Cloudflare runtime env', () => {
  assert.match(candidates, /handler\(req,res,runtimeEnv=\{\}\)/);
  assert.match(candidates, /runtimeEnv\.SUPABASE_URL/);
  assert.match(candidates, /runtimeEnv\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(reviews, /authenticate\(req,runtimeEnv=\{\}(?:,|\))/);
  assert.match(reviews, /runtimeEnv\.SUPABASE_URL/);
  assert.match(reviews, /runtimeEnv\.SUPABASE_SERVICE_ROLE_KEY/);
});

test('Monitoria alerts keep their dedicated Cloudflare implementation', () => {
  assert.match(worker, /monitoria === "reviews" && kind === "alerts"[\s\S]*?monitoriaAlerts\(request, env\)/);
});

test('Cloudflare Worker sends Monitoria voice requests to the dedicated Zenvia handler with runtime env', () => {
  assert.match(worker, /import monitoriaZenviaHandler from ["']\.\.\/lib\/monitoria-zenvia-handler\.js["']/);
  assert.match(worker, /monitoria === "zenvia"[\s\S]*?invokeNodeHandler\(monitoriaZenviaHandler, request, \{\}, env\)/);
  assert.match(zenvia, /handler\(req,res,runtimeEnv=\{\}\)/);
  assert.match(zenvia, /env\.ZENVIA_ACCESS_TOKEN/);
  assert.match(zenvia, /env\.SUPABASE_SERVICE_ROLE_KEY/);
});


test('Cloudflare Worker routes Monitoria Movidesk history reads to the dedicated handler with runtime env', () => {
  assert.match(worker, /import monitoriaMovideskHandler from ["']\.\.\/lib\/monitoria-movidesk-handler\.js["']/);
  assert.match(worker, /monitoria === "movidesk"[\s\S]*?invokeNodeHandler\(monitoriaMovideskHandler, request, \{\}, env\)/);
});

test('Movidesk monitoria handler reads Cloudflare bindings from runtime env and does not use invalid redirects', () => {
  assert.match(movidesk, /handler\(req,res,runtimeEnv=\{\}\)/);
  assert.match(movidesk, /authorize\(req,env\)/);
  assert.match(movidesk, /env\.SUPABASE_URL/);
  assert.match(movidesk, /env\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(movidesk, /env\.MOVIDESK_TOKEN/);
  assert.match(movidesk, /redirect:'manual'/);
  assert.doesNotMatch(movidesk, /process\.env\./);
});
