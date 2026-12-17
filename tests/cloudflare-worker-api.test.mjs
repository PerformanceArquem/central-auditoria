import test from "node:test";
import assert from "node:assert/strict";
import { routeApi } from "../cloudflare/worker.mjs";

const env = {
  SUPABASE_URL: "https://dvaaicqajlppuigeyejr.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testkey",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_testkey"
};

test("produção: rejeita chamada sem sessão antes de consultar serviços", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("fetch não deveria ser chamado"); };
  try {
    const response = await routeApi(new Request("https://hml.test/api/audit-production-metrics"), env, "/api/audit-production-metrics");
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("produção: rejeita método diferente de GET", async () => {
  const response = await routeApi(new Request("https://hml.test/api/audit-production-metrics", { method: "POST" }), env, "/api/audit-production-metrics");
  assert.equal(response.status, 405);
});

test("produção: consulta estado de reconciliação usando coluna de ordenação existente", async t => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    identities: [{
      provider: "google",
      identity_data: { email: "performance@arquem.com.br", email_verified: true }
    }]
  };
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    requested.push(url);
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/audit_users") return Response.json([{ role: "admin", is_active: true }]);
    if (url.pathname === "/rest/v1/audit_direct_tickets") return Response.json([]);
    if (url.pathname === "/rest/v1/audit_direct_appointments") return Response.json([]);
    if (url.pathname === "/rest/v1/audit_recent_reconcile_state") return Response.json([{
      job_name: "movidesk_recent_reconcile",
      completed: true,
      last_error: null,
      last_success_at: new Date().toISOString(),
      period_start: "2026-12-01",
      period_end: "2026-12-18"
    }]);
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://hml.test/api/audit-production-metrics", {
    headers: { Authorization: "Bearer test.access.token" }
  });
  const response = await routeApi(request, env, "/api/audit-production-metrics");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  const stateQuery = requested.find(url => url.pathname === "/rest/v1/audit_recent_reconcile_state");
  assert.ok(stateQuery, "consulta do estado de reconciliação foi executada");
  assert.equal(stateQuery.searchParams.get("order"), "job_name.asc");
});

test("Movidesk: falha fechada quando o segredo do servidor não está configurado", async t => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    identities: [{
      provider: "google",
      identity_data: { email: "performance@arquem.com.br", email_verified: true }
    }]
  };
  globalThis.fetch = async input => {
    const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    requested.push(url);
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    throw new Error("Não deve consultar Movidesk sem segredo configurado");
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://hml.test/api/movidesk?$top=10", {
    headers: { Authorization: "Bearer test.access.token" }
  });
  const response = await routeApi(request, env, "/api/movidesk");
  assert.equal(response.status, 503);
  assert.equal(requested.length, 1);
  assert.equal(requested[0].pathname, "/auth/v1/user");
});
