import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicConfig, routeApi } from "../cloudflare/worker.mjs";

const env = {
  SUPABASE_URL: "https://dvaaicqajlppuigeyejr.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key"
};

function authRequest(token = "valid.test.token") {
  return new Request("https://hml.test/api/auth", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
}

function mockSupabaseUser(user, status = 200) {
  mock.method(globalThis, "fetch", async (url, options = {}) => {
    const headers = new Headers(options.headers || {});
    assert.equal(String(url), env.SUPABASE_URL + "/auth/v1/user");
    assert.equal(headers.get("apikey"), env.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(headers.get("authorization"), "Bearer valid.test.token");
    return Response.json(user, { status });
  });
}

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

test("sessão Google válida do e-mail autorizado é aceita", async () => {
  mockSupabaseUser({
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-12-01T10:00:00Z",
    is_anonymous: false,
    identities: [{
      provider: "google",
      identity_data: { email: "performance@arquem.com.br", email_verified: true }
    }]
  });
  try {
    const response = await routeApi(authRequest(), env, "/api/auth");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { authenticated: true, email: "performance@arquem.com.br" });
  } finally { mock.restoreAll(); }
});

test("usuário autenticado com outro e-mail é recusado", async () => {
  mockSupabaseUser({
    email: "outra.conta@example.com",
    email_confirmed_at: "2026-12-01T10:00:00Z",
    is_anonymous: false,
    identities: [{ provider: "google", identity_data: { email: "outra.conta@example.com", email_verified: true } }]
  });
  try {
    const response = await routeApi(authRequest(), env, "/api/auth");
    assert.equal(response.status, 403);
    assert.equal((await response.json()).authenticated, false);
  } finally { mock.restoreAll(); }
});

test("conta autorizada sem identidade Google verificada é recusada", async () => {
  mockSupabaseUser({
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-12-01T10:00:00Z",
    is_anonymous: false,
    identities: [{ provider: "email", identity_data: { email: "performance@arquem.com.br", email_verified: true } }]
  });
  try {
    const response = await routeApi(authRequest(), env, "/api/auth");
    assert.equal(response.status, 403);
  } finally { mock.restoreAll(); }
});

test("token expirado é tratado como sessão expirada", async () => {
  mock.method(globalThis, "fetch", async () => new Response("{}", { status: 401 }));
  try {
    const response = await routeApi(authRequest(), env, "/api/auth");
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /Sessão expirada/);
  } finally { mock.restoreAll(); }
});

test("rota Ticket Manager portada valida ação obrigatória após autenticação", async () => {
  const securedEnv = { ...env, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test-only" };
  mockSupabaseUser({
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-12-01T10:00:00Z",
    is_anonymous: false,
    identities: [{ provider: "google", identity_data: { email: "performance@arquem.com.br", email_verified: true } }]
  });
  try {
    const response = await routeApi(new Request("https://hml.test/api/ticket-manager", {
      headers: { Authorization: "Bearer valid.test.token" }
    }), securedEnv, "/api/ticket-manager");
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Ação não reconhecida/);
  } finally { mock.restoreAll(); }
});

test("valida formato de URL e chave pública", () => {
  assert.throws(() => publicConfig({ SUPABASE_URL: "http://evil.test", SUPABASE_ANON_KEY: "secret" }));
});


test("manifesto de assets exclui fontes e operações de backend", () => {
  const ignore = readFileSync(new URL("../.assetsignore", import.meta.url), "utf8");
  for (const path of [
    ".github/", "api/", "alert-center/", "apps-script/", "cloudflare/",
    "config/", "docs/", "lib/*", "!lib/", "ops/", "scripts/", "server/",
    "supabase/", "tests/", "*.sql", ".env*", "!lib/ticket-manager-insights.mjs", "!lib/ticket-inspection.mjs", "!lib/preventive-risk-radar.mjs", "!lib/sector-traceability.mjs", "!lib/live-management-dashboard.mjs"
  ]) {
    assert.ok(ignore.split(/\r?\n/).includes(path), `padrão ausente em .assetsignore: ${path}`);
  }
});


test("consulta individual exige segredo administrativo no servidor", async () => {
  const response = await routeApi(new Request("https://hml.test/api/audit-ticket-lookup?id=123", { headers: { Authorization: "Bearer valid.test.token" } }), env, "/api/audit-ticket-lookup");
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /não configurada/);
});

test("consulta individual valida método e identificador antes de acessar o banco", async () => {
  const method = await routeApi(new Request("https://hml.test/api/audit-ticket-lookup?id=123", { method: "POST" }), env, "/api/audit-ticket-lookup");
  assert.equal(method.status, 405);
  const invalid = await routeApi(new Request("https://hml.test/api/audit-ticket-lookup?id=abc", { headers: { Authorization: "Bearer valid.test.token" } }), env, "/api/audit-ticket-lookup");
  assert.equal(invalid.status, 400);
});

test("consulta individual exige sessão e bloqueia não administradores", async () => {
  const securedEnv = { ...env, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test-only" };
  mock.method(globalThis, "fetch", async (url) => {
    const target = String(url);
    if (target.endsWith("/auth/v1/user")) return Response.json({ id: "user-1" });
    if (target.includes("/rest/v1/audit_users")) return Response.json([{ role: "agent", is_active: true }]);
    throw new Error("Rota inesperada");
  });
  try {
    const noToken = await routeApi(new Request("https://hml.test/api/audit-ticket-lookup?id=123"), securedEnv, "/api/audit-ticket-lookup");
    assert.equal(noToken.status, 401);
    const denied = await routeApi(new Request("https://hml.test/api/audit-ticket-lookup?id=123", { headers: { Authorization: "Bearer valid.test.token" } }), securedEnv, "/api/audit-ticket-lookup");
    assert.equal(denied.status, 403);
  } finally { mock.restoreAll(); }
});


test("falha HTTP upstream registra somente etapa e status, sem credenciais", async () => {
  const logs = [];
  const originalWarn = console.warn;
  console.warn = (...args) => logs.push(args.join(" "));
  mock.method(globalThis, "fetch", async () => new Response("sensitive-body", { status: 429 }));
  try {
    const response = await routeApi(authRequest("unique-secret-token"), env, "/api/auth");
    assert.equal(response.status, 503);
    const output = logs.join("\\n");
    assert.match(output, /supabase_auth_fetch/);
    assert.match(output, /429/);
    assert.doesNotMatch(output, /unique-secret-token|performance@arquem|sensitive-body|sb_publishable/);
  } finally {
    console.warn = originalWarn;
    mock.restoreAll();
  }
});

test("falha de rede registra categoria sanitizada e mantém resposta genérica", async () => {
  const logs = [];
  const originalWarn = console.warn;
  console.warn = (...args) => logs.push(args.join(" "));
  mock.method(globalThis, "fetch", async () => { throw new TypeError("private network detail"); });
  try {
    const response = await routeApi(authRequest("unique-secret-token"), env, "/api/auth");
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /verificar a sessão/);
    const output = logs.join("\\n");
    assert.match(output, /network_or_parse/);
    assert.doesNotMatch(output, /unique-secret-token|private network detail|performance@arquem|sb_publishable/);
  } finally {
    console.warn = originalWarn;
    mock.restoreAll();
  }
});

test("alertas de monitoria são servidos no Worker e excluem chats com chamados excluídos", async () => {
  const securedEnv = { ...env, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test-only" };
  const calls = [];
  mock.method(globalThis, "fetch", async (input, options = {}) => {
    const url = new URL(String(input));
    const headers = new Headers(options.headers || input.headers || {});
    calls.push(url.pathname);
    if (url.pathname.endsWith("/auth/v1/user")) {
      assert.equal(headers.get("apikey"), env.SUPABASE_PUBLISHABLE_KEY);
      assert.equal(headers.get("authorization"), "Bearer valid.test.token");
      return Response.json({ id: "11111111-1111-4111-8111-111111111111" });
    }
    if (url.pathname.endsWith("/rest/v1/audit_users")) {
      assert.equal(headers.get("apikey"), "sb_secret_test-only");
      assert.equal(headers.get("authorization"), null);
      return Response.json([{ role: "admin", is_active: true }]);
    }
    if (url.pathname.endsWith("/rest/v1/audit_monitoria_alerts")) return Response.json([
      { id: "a1", audit_monitoria_reviews: { channel: "chat", source_id: "1001" } },
      { id: "a2", audit_monitoria_reviews: { channel: "chat", source_id: "1002" } }
    ]);
    if (url.pathname.endsWith("/rest/v1/audit_direct_tickets")) return Response.json([
      { ticket_id: "1002", payload: { isDeleted: true } }
    ]);
    throw new Error("Rota inesperada");
  });
  try {
    const request = new Request("https://hml.test/api/ticket-manager?monitoria=reviews&kind=alerts", {
      headers: { Authorization: "Bearer valid.test.token" }
    });
    const response = await routeApi(request, securedEnv, "/api/ticket-manager");
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.alerts.length, 1);
    assert.equal(result.alerts[0].id, "a1");
    assert.equal(result.excludedDeleted, 1);
    assert.equal(result.mode, "polling");
    assert.ok(calls.some(path => path.endsWith("/rest/v1/audit_direct_tickets")));
  } finally { mock.restoreAll(); }
});

test("painel principal só é exibido após autenticação bem-sucedida", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const startApp = html.match(/const startApp = \(\) => \{[\s\S]*?\n          \};/)?.[0] || "";
  assert.match(startApp, /document\.body\.classList\.remove\('tm-locked'\)/);
  assert.match(startApp, /document\.getElementById\('app'\)\?\.classList\.remove\('hide'\)/);
  assert.ok(startApp.indexOf("document.getElementById('app')?.classList.remove('hide')") < startApp.indexOf("document.body.appendChild(script)"));
});
