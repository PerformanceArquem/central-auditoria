import test from "node:test";
import assert from "node:assert/strict";
import { publicConfig, routeApi } from "../cloudflare/worker.mjs";

const env = {
  SUPABASE_URL: "https://dvaaicqajlppuigeyejr.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key"
};

test("public config mantém contrato esperado pela interface", async () => {
  const response = await routeApi(new Request("https://hml.test/api/public-config"), env, "/api/public-config");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    supabaseUrl: env.SUPABASE_URL,
    supabaseAnonKey: env.SUPABASE_PUBLISHABLE_KEY
  });
});

test("auth GET mantém contrato url/key", async () => {
  const response = await routeApi(new Request("https://hml.test/api/auth"), env, "/api/auth");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { url: env.SUPABASE_URL, key: env.SUPABASE_PUBLISHABLE_KEY });
});

test("config ausente falha fechado sem expor segredos", async () => {
  const response = await routeApi(new Request("https://hml.test/api/public-config"), {}, "/api/public-config");
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /SUPABASE_URL/);
});

test("método não permitido em public-config", async () => {
  const response = await routeApi(new Request("https://hml.test/api/public-config", { method: "POST" }), env, "/api/public-config");
  assert.equal(response.status, 405);
});

test("auth POST sem bearer recusa acesso", async () => {
  const response = await routeApi(new Request("https://hml.test/api/auth", { method: "POST" }), env, "/api/auth");
  assert.equal(response.status, 401);
  assert.equal((await response.json()).authenticated, false);
});

test("rota ainda não portada não cai nos assets", async () => {
  const response = await routeApi(new Request("https://hml.test/api/ticket-manager"), env, "/api/ticket-manager");
  assert.equal(response.status, 501);
});

test("valida formato de URL e chave pública", () => {
  assert.throws(() => publicConfig({ SUPABASE_URL: "http://evil.test", SUPABASE_ANON_KEY: "secret" }));
});
