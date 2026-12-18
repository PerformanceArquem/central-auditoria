import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import integrationSettingsHandler from "../cloudflare/integration-settings.mjs";

const ENV = {
  SUPABASE_URL: "https://dvaaicqajlppuigeyejr.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SERVICE_ROLE_KEY: "legacy-service-role-test"
};
const verifyAllowed = async () => ({ status: 200, email: "performance@arquem.com.br" });
const verifyDenied = async () => ({ status: 403, error: "denied" });

function request(method, body, extraHeaders = {}) {
  return new Request("https://homologation.example/api/admin/integrations", {
    method,
    headers: {
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

async function json(response) {
  return { status: response.status, body: await response.json() };
}

test("rejects users other than the explicitly authorized Google identity", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected network"); };
  try {
    const response = await integrationSettingsHandler(request("GET"), ENV, verifyDenied);
    assert.equal(response.status, 403);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects cross-origin requests before accessing Supabase", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected network"); };
  try {
    const response = await integrationSettingsHandler(
      request("GET", undefined, { Origin: "https://attacker.example" }), ENV, verifyAllowed
    );
    assert.equal(response.status, 403);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("status endpoint returns metadata only and never credential values", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes("integration_secret_registry")) {
      return Response.json([{
        integration_key: "movidesk",
        portal_url: "https://arquem.movidesk.com",
        updated_at: "2026-12-18T12:00:00Z",
        last_test_at: null,
        last_test_ok: null
      }]);
    }
    if (value.includes("integration_config_audit")) return Response.json([]);
    throw new Error("unexpected request " + value);
  };
  try {
    const response = await integrationSettingsHandler(request("GET"), ENV, verifyAllowed);
    const result = await json(response);
    assert.equal(result.status, 200);
    assert.equal(result.body.integrations.movidesk.configured, true);
    assert.equal(result.body.integrations.zenvia_voice.configured, false);
    assert.equal(JSON.stringify(result.body).includes("service-role"), false);
    assert.equal(JSON.stringify(result.body).includes("secret"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("save stores the secret through the Vault RPC and never returns it", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("/rpc/integration_secret_put")) return new Response(null, { status: 204 });
    if (String(url).includes("integration_config_audit")) return new Response(null, { status: 201 });
    throw new Error("unexpected request " + String(url));
  };
  try {
    const secret = "movidesk-token-not-for-response";
    const response = await integrationSettingsHandler(request("POST", {
      action: "save",
      integrationKey: "movidesk",
      secret,
      portalUrl: "https://arquem.movidesk.com"
    }), ENV, verifyAllowed);
    const result = await json(response);
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(JSON.stringify(result.body).includes(secret), false);
    const rpc = calls.find(call => call.url.includes("/rpc/integration_secret_put"));
    assert.ok(rpc);
    assert.equal(JSON.parse(rpc.options.body).p_secret, secret);
    assert.equal(rpc.options.headers.Authorization, "Bearer " + ENV.SUPABASE_SERVICE_ROLE_KEY);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Movidesk test uses a single GET and does not expose the saved token", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const target = String(url);
    if (target.includes("/rpc/integration_secret_get")) return Response.json("movidesk-token-hidden");
    if (target.includes("api.movidesk.com")) return Response.json([{ id: 1, subject: "test" }]);
    if (target.includes("integration_secret_registry")) return new Response(null, { status: 204 });
    if (target.includes("integration_config_audit")) return new Response(null, { status: 201 });
    throw new Error("unexpected request " + target);
  };
  try {
    const response = await integrationSettingsHandler(request("POST", {
      action: "test",
      integrationKey: "movidesk"
    }), ENV, verifyAllowed);
    const result = await json(response);
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(JSON.stringify(result.body).includes("movidesk-token-hidden"), false);
    const provider = calls.find(call => call.url.includes("api.movidesk.com"));
    assert.equal(provider.options.method, "GET");
    assert.equal(new URL(provider.url).searchParams.get("$top"), "1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Supabase table overview is limited to read-only count estimates", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify([{ id: 1 }]), {
      status: 200,
      headers: { "Content-Range": "0-0/123", "Content-Type": "application/json" }
    });
  };
  try {
    const response = await integrationSettingsHandler(request("POST", {
      action: "tables"
    }), ENV, verifyAllowed);
    const result = await json(response);
    assert.equal(result.status, 200);
    assert.equal(result.body.tables.length, 5);
    assert.ok(result.body.tables.every(item => item.available && item.estimate === 123));
    assert.equal(calls.length, 5);
    assert.ok(calls.every(call => call.options.method === "GET"));
    assert.ok(calls.every(call => call.options.headers.Range === "0-0"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("manual sync proxy calls the existing incremental function with the user session", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("/functions/v1/movidesk-incremental-sync")) {
      return Response.json({ ok: true, mode: "sync_next", read: 2, saved: 2 });
    }
    throw new Error("unexpected request " + String(url));
  };
  try {
    const response = await integrationSettingsHandler(request("POST", {
      action: "sync_movidesk"
    }, { Authorization: "Bearer user-session-token" }), ENV, verifyAllowed);
    const result = await json(response);
    assert.equal(result.status, 200);
    assert.equal(result.body.operation.read, 2);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.method, "POST");
    assert.equal(JSON.parse(calls[0].options.body).action, "sync_next");
    assert.equal(calls[0].options.headers.apikey, ENV.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(calls[0].options.headers.Authorization, "Bearer user-session-token");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Supabase connection test is read-only", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("/audit_users?")) return Response.json([]);
    if (String(url).includes("integration_config_audit")) return new Response(null, { status: 201 });
    throw new Error("unexpected request " + String(url));
  };
  try {
    const response = await integrationSettingsHandler(request("POST", {
      action: "test",
      integrationKey: "supabase"
    }), ENV, verifyAllowed);
    const result = await json(response);
    assert.equal(result.status, 200);
    assert.equal(calls[0].options.method, "GET");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("UI and migration keep secrets out of browser-facing structures", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261218193000_integration_settings_vault.sql", import.meta.url), "utf8");
  const incremental = await readFile(new URL("../supabase/functions/movidesk-incremental-sync/index.ts", import.meta.url), "utf8");
  const recent = await readFile(new URL("../supabase/functions/movidesk-recent-appointments/index.ts", import.meta.url), "utf8");
  const voice = await readFile(new URL("../api/voice-reconciliation.js", import.meta.url), "utf8");
  assert.match(html, /id="integrationMovideskToken" type="password"/);
  assert.match(html, /id="integrationZenviaToken" type="password"/);
  assert.match(html, /Credenciais protegidas pelo Supabase Vault/);
  assert.match(html, /integrationMovideskSync/);
  assert.match(html, /integrationSupabaseTables/);
  assert.match(migration, /alter table public\.integration_secret_registry enable row level security/i);
  assert.match(migration, /revoke all on function public\.integration_secret_get/i);
  assert.match(migration, /grant execute on function public\.integration_secret_get\(text\) to service_role/i);
  assert.match(voice, /x-arquem-zenvia-token/);
  assert.match(voice, /performance@arquem.com.br/);
  assert.match(incremental, /integration_secret_get/);
  assert.match(recent, /integration_secret_get/);
  assert.match(incremental, /performance@arquem/);
  assert.doesNotMatch(html, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
  const source = html.match(/<script type="text\/plain" id="tm-application-source">([\s\S]*?)<\/script>/);
  assert.ok(source, "application source block exists");
  assert.doesNotThrow(() => new vm.Script(source[1]), "application source parses");
});
