import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/index.js";

const request = (path, method = "GET") =>
  new Request(`https://central-auditoria-hml.invalid${path}`, { method });

test("GET /health informa que o scaffold não é operacional", async () => {
  const response = await handleRequest(request("/health"));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.service, "central-auditoria-worker");
  assert.equal(body.stage, "identity-admin-preview");
  assert.equal(body.operational, false);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("health rejeita métodos diferentes de GET", async () => {
  const response = await handleRequest(request("/health", "POST"));
  const body = await response.json();

  assert.equal(response.status, 405);
  assert.equal(body.error, "method_not_allowed");
});

test("rotas de API ainda não implementadas falham de forma explícita", async () => {
  const response = await handleRequest(request("/api/v1/monitoria/reviews"));
  const body = await response.json();

  assert.equal(response.status, 501);
  assert.equal(body.error, "not_implemented");
});

test("caminhos desconhecidos retornam 404", async () => {
  const response = await handleRequest(request("/nao-existe"));
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.error, "not_found");
});

test("respostas JSON impedem sniffing de conteúdo e cache compartilhado", async () => {
  const response = await handleRequest(request("/nao-existe"));

  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});
