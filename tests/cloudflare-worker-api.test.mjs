import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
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

test("triagem: remove chamados com exclusão explícita antes de calcular indicadores", async t => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  const now = new Date();
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    identities: [{
      provider: "google",
      identity_data: { email: "performance@arquem.com.br", email_verified: true }
    }]
  };
  const ticket = (id) => ({
    ticket_id: id,
    payload: {
      id, subject: "T1 - teste de triagem", ownerTeam: "Inteligência",
      serviceFirstLevel: "Triagem", status: "Em andamento", baseStatus: "InProgress",
      ownerHistories: [{ ownerTeam: "Inteligência", changedDate: new Date(now.getTime() - 86400000).toISOString() }]
    },
    created_at_source: new Date(now.getTime() - 2 * 86400000).toISOString(),
    closed_at_source: null,
    source_synced_at: now.toISOString()
  });
  globalThis.fetch = async input => {
    const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    requested.push(url);
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/audit_users") return Response.json([{ role: "admin", is_active: true }]);
    if (url.pathname === "/rest/v1/audit_direct_tickets") return Response.json([ticket("123"), ticket("124")]);
    if (url.pathname === "/rest/v1/audit_reporting_excluded_ticket_ids") {
      assert.equal(url.searchParams.get("select"), "ticket_id");
      return Response.json([{ ticket_id: "123" }]);
    }
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://hml.test/api/audit-production-metrics?mode=triage", {
    headers: { Authorization: "Bearer test.access.token" }
  });
  const response = await routeApi(request, env, "/api/audit-production-metrics");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.total, 1);
  assert.deepEqual(body.items.map(item => item.id), ["124"]);
  assert.ok(requested.some(url => url.pathname === "/rest/v1/audit_reporting_excluded_ticket_ids"));
});


test("previsões: sinaliza atualidade da origem separadamente da geração do snapshot", async t => {
  const originalFetch = globalThis.fetch;
  const now = Date.now();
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
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/audit_users") return Response.json([{ role: "admin", is_active: true }]);
    if (url.pathname === "/rest/v1/audit_forecast_variance_snapshots") return Response.json([
      { ticket_id: "1001", subject: "T1 - recente", client_name: "Cliente A", sector: "Suporte", status: "Fechado", estimated_hours: 8, actual_minutes: 240, variance_percent: 50, evidence: "Histórico", confidence: "alta", updated_at: new Date(now).toISOString() },
      { ticket_id: "1002", subject: "T2 - antigo", client_name: "Cliente B", sector: "Produção", status: "Fechado", estimated_hours: 12, actual_minutes: 60, variance_percent: 90, evidence: "Histórico", confidence: "baixa", updated_at: new Date(now).toISOString() }
    ]);
    if (url.pathname === "/rest/v1/audit_direct_tickets") return Response.json([
      { ticket_id: "1001", source_synced_at: new Date(now - 86400000).toISOString(), last_update_source: new Date(now - 2 * 86400000).toISOString() },
      { ticket_id: "1002", source_synced_at: new Date(now - 12 * 86400000).toISOString(), last_update_source: new Date(now - 45 * 86400000).toISOString() }
    ]);
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://hml.test/api/audit-forecast-variances", {
    headers: { Authorization: "Bearer test.access.token" }
  });
  const response = await routeApi(request, env, "/api/audit-forecast-variances");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.freshnessSummary.recent, 1);
  assert.equal(body.freshnessSummary.stale, 1);
  assert.equal(body.items.find(item => item.id === "1001").freshness, "recente");
  assert.equal(body.items.find(item => item.id === "1002").freshness, "defasado");
  assert.equal(body.items.find(item => item.id === "1002").freshnessReasons.length, 2);
});


test("interface: exibe atualidade da origem e exporta evidências de defasagem", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const inlineScripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1]);
  const appScript = inlineScripts.find(script => script.includes("function renderForecastAudit()"));
  assert.ok(appScript, "script principal da auditoria de previsões encontrado");
  assert.doesNotThrow(() => new Script(appScript), "script principal deve manter sintaxe JavaScript válida");
  assert.match(html, /<th>Atualidade da origem<\/th>/);
  assert.match(appScript, /forecastSnapshotFreshnessSummary/);
  assert.match(appScript, /p\.freshness==='defasado'\?'Defasado'/);
  assert.match(appScript, /Última sincronização/);
  assert.match(appScript, /Motivo da defasagem/);
});


test("monitoria: colaboradores são carregados por rota própria e somente para Qualidade admin", async t => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  const user = { id: "11111111-1111-4111-8111-111111111111" };
  globalThis.fetch = async input => {
    const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    requested.push(url);
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/audit_users") return Response.json([{ role: "admin", is_active: true }]);
    if (url.pathname === "/rest/v1/audit_direct_appointments") return Response.json([
      { collaborator_name: "Bruna" },
      { collaborator_name: "Alan" },
      { collaborator_name: "Bruna" },
      { collaborator_name: "Carlos" }
    ]);
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://hml.test/api/ticket-manager?monitoria=candidates&mode=people", {
    headers: { Authorization: "Bearer test.access.token" }
  });
  const response = await routeApi(request, env, "/api/ticket-manager");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.people.map(person => person.name), ["Alan", "Bruna", "Carlos"]);
  assert.equal(body.partial, false);
  assert.equal(body.source, "support_recent_appointments");
  const peopleQuery = requested.find(url => url.pathname === "/rest/v1/audit_direct_appointments");
  assert.equal(peopleQuery.searchParams.get("sector"), "eq.Suporte");
  assert.match(peopleQuery.searchParams.get("appointment_date"), /^gte\.\d{4}-\d{2}-\d{2}$/);
});

test("monitoria: rota de colaboradores exige sessão antes de consultar o banco", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("fetch não deveria ser chamado"); };
  try {
    const request = new Request("https://hml.test/api/ticket-manager?monitoria=candidates&mode=people");
    const response = await routeApi(request, env, "/api/ticket-manager");
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("monitoria: Zenvia usa credencial do cofre e lista ramais sem expor o token", async t => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const user = { id: "11111111-1111-4111-8111-111111111111" };
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    calls.push({ url, options });
    if (url.pathname === "/rest/v1/rpc/integration_secret_get") return Response.json("test-zenvia-token");
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/audit_users") return Response.json([{ role: "admin", is_active: true }]);
    if (url.hostname === "voice-api.zenvia.com" && url.pathname === "/ramal/relatorio") {
      assert.equal(new Headers(options.headers).get("Access-Token"), "test-zenvia-token");
      return Response.json({ sucesso: true, dados: { relatorio: [{ id: 321, nome: "Ramal Suporte 1" }] } });
    }
    throw new Error("Rota inesperada no teste: " + url.href);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://hml.test/api/ticket-manager?monitoria=zenvia&action=extensions", {
    headers: { Authorization: "Bearer test.access.token" }
  });
  const response = await routeApi(request, env, "/api/ticket-manager");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.extensions, [{ id: "321", name: "Ramal Suporte 1" }]);
  assert.equal(JSON.stringify(body).includes("test-zenvia-token"), false);
  assert.ok(calls.some(call => call.url.pathname === "/rest/v1/rpc/integration_secret_get"));
  assert.ok(calls.some(call => call.url.hostname === "voice-api.zenvia.com"));
});


test("integrações: painel administrativo exige sessão antes de consultar o cofre", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("fetch não deveria ser chamado"); };
  try {
    const response = await routeApi(new Request("https://hml.test/api/admin/integrations"), env, "/api/admin/integrations");
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("integrações: status Zenvia não revela credenciais e identifica ausência de cadastro", async t => {
  const originalFetch = globalThis.fetch;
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
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/integration_secret_registry") return Response.json([]);
    if (url.pathname === "/rest/v1/integration_config_audit") return Response.json([]);
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const response = await routeApi(new Request("https://hml.test/api/admin/integrations", {
    headers: { Authorization: "Bearer test.access.token" }
  }), env, "/api/admin/integrations");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.integrations.zenvia_voice.configured, false);
  assert.equal(JSON.stringify(body).includes("test-credential"), false);
});

test("interface: painel de integração Zenvia usa campo protegido e ações explícitas", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="integrationAdminCard"/);
  assert.match(html, /id="integrationZenviaToken" type="password"/);
  assert.ok(html.includes("/api/admin/integrations"));
  assert.match(html, /integrationZenviaSave/);
  assert.match(html, /integrationZenviaTest/);
});


test("integrações: reconhece binding Zenvia existente sem revelar seu valor", async t => {
  const originalFetch = globalThis.fetch;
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
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/integration_secret_registry") return Response.json([]);
    if (url.pathname === "/rest/v1/integration_config_audit") return Response.json([]);
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const response = await routeApi(new Request("https://hml.test/api/admin/integrations", {
    headers: { Authorization: "Bearer test.access.token" }
  }), { ...env, ZENVIA_ACCESS_TOKEN: "binding-zenvia-secret" }, "/api/admin/integrations");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.integrations.zenvia_voice.configured, true);
  assert.equal(body.integrations.zenvia_voice.credentialSource, "worker_binding");
  assert.equal(JSON.stringify(body).includes("binding-zenvia-secret"), false);
});

test("integrações: testa Zenvia pelo binding protegido quando o cofre ainda não tem credencial", async t => {
  const originalFetch = globalThis.fetch;
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "performance@arquem.com.br",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    identities: [{
      provider: "google",
      identity_data: { email: "performance@arquem.com.br", email_verified: true }
    }]
  };
  const requests = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    requests.push({ url, options });
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/rest/v1/rpc/integration_secret_get") return Response.json(null);
    if (url.hostname === "voice-api.zenvia.com" && url.pathname === "/ramal/relatorio") {
      assert.equal(new Headers(options.headers).get("Access-Token"), "binding-zenvia-secret");
      return Response.json({ sucesso: true, dados: { relatorio: [] } });
    }
    if (url.pathname === "/rest/v1/integration_secret_registry") return new Response(null, { status: 204 });
    if (url.pathname === "/rest/v1/integration_config_audit") return new Response(null, { status: 204 });
    throw new Error("Rota inesperada no teste: " + url.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const response = await routeApi(new Request("https://hml.test/api/admin/integrations", {
    method: "POST",
    headers: { Authorization: "Bearer test.access.token", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "test", integrationKey: "zenvia_voice" })
  }), { ...env, ZENVIA_ACCESS_TOKEN: "binding-zenvia-secret" }, "/api/admin/integrations");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.match(body.message, /Zenvia Voice respondeu/);
  assert.equal(JSON.stringify(body).includes("binding-zenvia-secret"), false);
  assert.ok(requests.some(item => item.url.hostname === "voice-api.zenvia.com"));
});
