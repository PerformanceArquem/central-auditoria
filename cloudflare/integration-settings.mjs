const ALLOWED_EMAIL = "performance@arquem.com.br";
const INTEGRATIONS = new Set(["movidesk", "zenvia_voice"]);
const SECRET_CACHE = new Map();
const SECRET_CACHE_TTL_MS = 60000;
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function reply(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function serviceHeaders(key) {
  const headers = { apikey: key, "Content-Type": "application/json" };
  // Supabase's new sb_secret_* keys are sent in apikey only; legacy service_role
  // JWT keys still require the Authorization header.
  if (!key.startsWith("sb_secret_")) headers.Authorization = "Bearer " + key;
  return headers;
}

function projectRef(url) {
  try { return new URL(url).hostname.split(".")[0] || null; }
  catch { return null; }
}

function validPortalUrl(value) {
  if (value == null || value === "") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        url.search || url.hash || !/^[a-z0-9.-]+$/i.test(url.hostname) ||
        (url.pathname !== "/" && url.pathname !== "")) return undefined;
    return url.origin;
  } catch { return undefined; }
}

async function readBody(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 12000) return { error: "Dados enviados acima do limite permitido." };
  const raw = await request.text();
  if (raw.length > 12000) return { error: "Dados enviados acima do limite permitido." };
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Formato inválido." };
    return { value };
  } catch { return { error: "JSON inválido." }; }
}

function bindingSecret(env, integrationKey) {
  if (integrationKey === "movidesk") return String(env.MOVIDESK_TOKEN || "").trim();
  if (integrationKey === "zenvia_voice") {
    return String(env.ZENVIA_VOICE_ACCESS_TOKEN || env.ZENVIA_ACCESS_TOKEN || "").trim();
  }
  return "";
}

function supabaseConfig(env) {
  const url = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key) return null;
  return { url, key, headers: serviceHeaders(key) };
}

async function dbFetch(config, path, options = {}) {
  return fetch(config.url + path, {
    ...options,
    headers: { ...config.headers, ...(options.headers || {}) },
    redirect: "error",
    signal: AbortSignal.timeout(12000)
  });
}

async function loadSecret(config, integrationKey) {
  const response = await dbFetch(config, "/rest/v1/rpc/integration_secret_get", {
    method: "POST",
    body: JSON.stringify({ p_integration_key: integrationKey })
  });
  if (!response.ok) throw new Error("Não foi possível recuperar a credencial protegida.");
  const value = await response.json().catch(() => null);
  if (typeof value === "string" && value.trim()) return value;
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim()) return value[0];
  return null;
}


export async function getStoredIntegrationSecret(env, integrationKey) {
  if (!INTEGRATIONS.has(integrationKey)) return null;
  const binding = bindingSecret(env, integrationKey);
  const cached = SECRET_CACHE.get(integrationKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value || binding || null;
  const config = supabaseConfig(env);
  if (!config) return binding || null;
  try {
    const value = await loadSecret(config, integrationKey);
    const resolved = value || binding || null;
    SECRET_CACHE.set(integrationKey, { value: resolved, expiresAt: Date.now() + SECRET_CACHE_TTL_MS });
    return resolved;
  } catch {
    // Prefer the encrypted Vault value; retain the existing Worker secret binding as fallback.
    SECRET_CACHE.set(integrationKey, { value: binding || null, expiresAt: Date.now() + SECRET_CACHE_TTL_MS });
    return binding || null;
  }
}

async function audit(config, integrationKey, action, result, actorEmail) {
  const response = await dbFetch(config, "/rest/v1/integration_config_audit", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      integration_key: integrationKey,
      action,
      result,
      actor_email: actorEmail
    })
  });
  return response.ok;
}

async function updateTestStatus(config, integrationKey, ok) {
  const query = new URLSearchParams({ integration_key: "eq." + integrationKey });
  await dbFetch(config, "/rest/v1/integration_secret_registry?" + query.toString(), {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ last_test_at: new Date().toISOString(), last_test_ok: ok })
  }).catch(() => null);
}

async function testMovidesk(token) {
  const url = new URL("https://api.movidesk.com/public/v1/tickets");
  url.searchParams.set("token", token);
  url.searchParams.set("$top", "1");
  url.searchParams.set("$select", "id,subject");
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403
    ? "Movidesk recusou a credencial. Confira o token e as permissões."
    : "Não foi possível testar a conexão com o Movidesk.");
  const data = await response.json().catch(() => null);
  if (!Array.isArray(data)) throw new Error("O Movidesk retornou uma resposta inesperada.");
  return "Movidesk respondeu à consulta de teste.";
}

async function testZenvia(token) {
  const response = await fetch("https://voice-api.zenvia.com/ramal/relatorio", {
    method: "GET",
    headers: { "Access-Token": token, Accept: "application/json" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403
    ? "Zenvia recusou a credencial. Confira o token e as permissões."
    : "Não foi possível testar a conexão com a Zenvia.");
  const data = await response.json().catch(() => null);
  if (data?.sucesso === false || !Array.isArray(data?.dados?.relatorio)) {
    throw new Error("A Zenvia retornou uma resposta inesperada.");
  }
  return "Zenvia Voice respondeu à consulta de teste.";
}

async function testSupabase(config) {
  const response = await dbFetch(config, "/rest/v1/audit_users?select=user_id&limit=1", {
    method: "GET",
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Não foi possível consultar o projeto Supabase configurado.");
  const data = await response.json().catch(() => null);
  if (!Array.isArray(data)) throw new Error("O Supabase retornou uma resposta inesperada.");
  return "Supabase respondeu à consulta de leitura.";
}

const TABLE_OVERVIEW = [
  { table: "audit_direct_tickets", column: "ticket_id", label: "Chamados — base direta" },
  { table: "audit_direct_appointments", column: "appointment_key", label: "Apontamentos — base direta" },
  { table: "audit_reporting_tickets", column: "ticket_id", label: "Chamados — relatórios" },
  { table: "audit_reporting_appointments", column: "appointment_key", label: "Apontamentos — relatórios" },
  { table: "audit_monitoria_reviews", column: "id", label: "Monitorias de qualidade" }
];

async function inspectCoreTables(config) {
  return Promise.all(TABLE_OVERVIEW.map(async item => {
    const query = new URLSearchParams({ select: item.column, limit: "1" });
    try {
      const response = await dbFetch(config, "/rest/v1/" + item.table + "?" + query.toString(), {
        method: "GET",
        headers: { Accept: "application/json", Prefer: "count=estimated", Range: "0-0" }
      });
      if (!response.ok) return { table: item.table, label: item.label, available: false, estimate: null };
      const range = response.headers.get("Content-Range") || "";
      const match = /\/(\d+|\*)$/.exec(range);
      return {
        table: item.table,
        label: item.label,
        available: true,
        estimate: match && match[1] !== "*" ? Number(match[1]) : null
      };
    } catch {
      return { table: item.table, label: item.label, available: false, estimate: null };
    }
  }));
}

export default async function integrationSettingsHandler(request, env, verifyAccess) {
  if (!["GET", "POST"].includes(request.method)) {
    return reply(405, { ok: false, error: "Método não permitido." });
  }

  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return reply(403, { ok: false, error: "Origem não autorizada." });
      }
    } catch { return reply(403, { ok: false, error: "Origem não autorizada." }); }
  }

  const access = await verifyAccess(request, env);
  if (access?.status !== 200 || String(access.email || "").toLowerCase() !== ALLOWED_EMAIL) {
    return reply(access?.status === 401 ? 401 : 403, { ok: false, error: "Acesso restrito à conta administradora autorizada." });
  }

  const config = supabaseConfig(env);
  if (!config) return reply(503, { ok: false, error: "A conexão administrativa com o Supabase não está configurada." });

  if (request.method === "GET") {
    try {
      const query = new URLSearchParams({
        select: "integration_key,portal_url,updated_at,last_test_at,last_test_ok",
        order: "integration_key.asc"
      });
      const [registryResponse, auditResponse] = await Promise.all([
        dbFetch(config, "/rest/v1/integration_secret_registry?" + query.toString(), { method: "GET" }),
        dbFetch(config, "/rest/v1/integration_config_audit?select=integration_key,action,result,actor_email,created_at&order=created_at.desc&limit=20", { method: "GET" })
      ]);
      if (!registryResponse.ok || !auditResponse.ok) {
        return reply(200, {
          ok: true,
          ready: false,
          message: "A estrutura segura ainda aguarda aplicação da migration no Supabase de homologação.",
          integrations: {
            movidesk: { configured: false },
            zenvia_voice: { configured: false }
          },
          supabase: {
            connected: false,
            url: config.url,
            projectRef: projectRef(config.url),
            publishableConfigured: !!(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY)
          },
          history: []
        });
      }
      const registry = await registryResponse.json();
      const history = await auditResponse.json();
      const rows = Array.isArray(registry) ? registry : [];
      const configured = Object.fromEntries(["movidesk", "zenvia_voice"].map(key => {
        const row = rows.find(item => item.integration_key === key);
        const fallbackConfigured = !!bindingSecret(env, key);
        const latestTest = Array.isArray(history)
          ? history.find(item => item.integration_key === key && item.action === "test")
          : null;
        return [key, row ? {
          configured: true,
          credentialSource: "vault",
          portalUrl: key === "movidesk" ? row.portal_url : null,
          updatedAt: row.updated_at,
          lastTestAt: row.last_test_at,
          lastTestOk: row.last_test_ok
        } : fallbackConfigured ? {
          configured: true,
          credentialSource: "worker_binding",
          portalUrl: null,
          updatedAt: null,
          lastTestAt: latestTest?.created_at ?? null,
          lastTestOk: latestTest ? latestTest.result === "success" : null
        } : { configured: false, portalUrl: null, updatedAt: null, lastTestAt: null, lastTestOk: null }];
      }));
      return reply(200, {
        ok: true,
        integrations: configured,
        supabase: {
          connected: true,
          url: config.url,
          projectRef: projectRef(config.url),
          publishableConfigured: !!(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY)
        },
        history: Array.isArray(history) ? history : []
      });
    } catch {
      return reply(502, { ok: false, error: "Não foi possível carregar o status das integrações." });
    }
  }

  const parsed = await readBody(request);
  if (parsed.error) return reply(400, { ok: false, error: parsed.error });
  const body = parsed.value;
  const action = String(body.action || "");
  const integrationKey = String(body.integrationKey || "");

  if (action === "test" && integrationKey === "supabase") {
    try {
      const message = await testSupabase(config);
      await audit(config, "supabase", "test", "success", ALLOWED_EMAIL);
      return reply(200, { ok: true, message });
    } catch (error) {
      await audit(config, "supabase", "test", "failure", ALLOWED_EMAIL);
      return reply(502, { ok: false, error: error.message || "Falha no teste do Supabase." });
    }
  }

  if (action === "tables") {
    try {
      const tables = await inspectCoreTables(config);
      return reply(200, { ok: true, tables, note: "Consulta somente leitura; apenas nomes e estimativas de volume foram retornados." });
    } catch {
      return reply(502, { ok: false, error: "Não foi possível consultar as tabelas principais." });
    }
  }

  if (action === "sync_movidesk" || action === "sync_status") {
    const publishableKey = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "").trim();
    const userAuthorization = request.headers.get("Authorization") || "";
    if (!publishableKey || !/^Bearer\s+/.test(userAuthorization)) {
      return reply(503, { ok: false, error: "Não foi possível autenticar a sincronização incremental." });
    }
    try {
      const upstream = await fetch(config.url + "/functions/v1/movidesk-incremental-sync", {
        method: "POST",
        headers: {
          apikey: publishableKey,
          Authorization: userAuthorization,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ action: action === "sync_movidesk" ? "sync_next" : "status" }),
        redirect: "error",
        signal: AbortSignal.timeout(35000)
      });
      const result = await upstream.json().catch(() => null);
      if (!upstream.ok || !result?.ok) {
        return reply(upstream.status || 502, {
          ok: false,
          error: result?.error || "A rotina incremental do Movidesk não concluiu a operação."
        });
      }
      return reply(200, { ok: true, operation: result });
    } catch {
      return reply(502, { ok: false, error: "Não foi possível executar a rotina incremental do Movidesk." });
    }
  }

  if (!INTEGRATIONS.has(integrationKey)) {
    return reply(400, { ok: false, error: "Integração inválida." });
  }

  if (action === "save") {
    const secret = typeof body.secret === "string" ? body.secret.trim() : "";
    if (secret.length < 8 || secret.length > 4096 || /[\r\n\0]/.test(secret)) {
      return reply(400, { ok: false, error: "Informe uma credencial válida." });
    }
    const portalUrl = integrationKey === "movidesk" ? validPortalUrl(body.portalUrl) : null;
    if (integrationKey === "movidesk" && !portalUrl) {
      return reply(400, { ok: false, error: "Informe o endereço HTTPS válido do portal Movidesk." });
    }
    try {
      const response = await dbFetch(config, "/rest/v1/rpc/integration_secret_put", {
        method: "POST",
        body: JSON.stringify({
          p_integration_key: integrationKey,
          p_secret: secret,
          p_portal_url: portalUrl,
          p_actor_email: ALLOWED_EMAIL
        })
      });
      if (!response.ok) {
        await audit(config, integrationKey, "save", "failure", ALLOWED_EMAIL);
        return reply(503, { ok: false, error: "Não foi possível salvar a credencial protegida. Confira se a migration de configurações foi aplicada." });
      }
      SECRET_CACHE.delete(integrationKey);
      return reply(200, { ok: true, message: "Credencial armazenada com segurança. O valor não será exibido novamente." });
    } catch {
      await audit(config, integrationKey, "save", "failure", ALLOWED_EMAIL);
      return reply(502, { ok: false, error: "Falha ao salvar a credencial protegida." });
    }
  }

  if (action === "test") {
    try {
      const secret = await loadSecret(config, integrationKey) ||
        bindingSecret(env, integrationKey);
      if (!secret) return reply(409, { ok: false, error: "Cadastre a credencial antes de testar a conexão." });
      const message = integrationKey === "movidesk"
        ? await testMovidesk(secret)
        : await testZenvia(secret);
      await updateTestStatus(config, integrationKey, true);
      await audit(config, integrationKey, "test", "success", ALLOWED_EMAIL);
      return reply(200, { ok: true, message });
    } catch (error) {
      await updateTestStatus(config, integrationKey, false);
      await audit(config, integrationKey, "test", "failure", ALLOWED_EMAIL);
      return reply(502, { ok: false, error: error.message || "Falha no teste da integração." });
    }
  }

  return reply(400, { ok: false, error: "Ação inválida." });
}
