import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../cloudflare/worker.baseline.mjs', import.meta.url), 'utf8');

test('Cloudflare Worker sends Monitoria collaborator lookup to candidates handler', () => {
  assert.match(worker, /import monitoriaCandidatesHandler from ["']\.\.\/lib\/monitoria-candidates-handler\.js["']/);
  assert.match(worker, /monitoria === "candidates"[\s\S]*?invokeNodeHandler\(monitoriaCandidatesHandler, request\)/);
});

test('Cloudflare Worker sends Monitoria report/history requests to reviews handler', () => {
  assert.match(worker, /import monitoriaReviewsHandler from ["']\.\.\/lib\/monitoria-reviews-handler\.js["']/);
  assert.match(worker, /monitoria === "reviews"[\s\S]*?invokeNodeHandler\(monitoriaReviewsHandler, request\)/);
});

test('Worker passes the Cloudflare environment to Node-compatible handlers', () => {
  assert.match(worker, /async function invokeNodeHandler\\(handler, request, internalHeaders = \\{\\}, runtimeEnv = \\{\\}\\)/);
  assert.match(worker, /handler\\(req, res, runtimeEnv\\)/);
});

test('Monitoria alerts keep their dedicated Cloudflare implementation', () => {
  assert.match(worker, /monitoria === "reviews" && kind === "alerts"[\s\S]*?monitoriaAlerts\(request, env\)/);
});
