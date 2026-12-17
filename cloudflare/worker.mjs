const ALLOWED_EMAIL = "performance@arquem.com.br";
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function publicConfig(env) {
  const url = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
    throw new Error("Configure SUPABASE_URL com a URL do projeto Supabase.");
  }
  const publishable = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  let legacyAnon = false;
  if (!publishable) {
    try {
      const payload = key.split(".")[1];
      if (payload) {
        const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
        const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
        legacyAnon = JSON.parse(decoded).role === "anon";
      }
    } catch {}
  }
  if (!publishable && !legacyAnon) {
    throw new Error("Configure SUPABASE_PUBLISHABLE_KEY ou SUPABASE_ANON_KEY com a chave pública do projeto.");
  }
  return { url, key };
}

async function verifyAccess(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match || match[1].length > 16000) {
    return { status: 401, error: "Entre com sua Conta Google." };
  }
  let config;
  try {
    config = publicConfig(env);
  } catch (error) {
    return { status: 503, error: error.message };
  }
  let stage = "supabase_auth_fetch";
  try {
    const response = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + match[1] },
      // Allow the trusted Supabase endpoint to complete canonical redirects.
      // SUPABASE_URL is validated against the project's HTTPS hostname above.
      redirect: "follow",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      // Log only the upstream status and stage. Never log tokens, headers, email, or response bodies.
      console.warn("[auth-runtime]", JSON.stringify({ stage, upstreamStatus: response.status }));
      return response.status === 401 || response.status === 403
        ? { status: 401, error: "Sessão expirada. Entre novamente." }
        : { status: 503, error: "Não foi possível verificar a sessão no Supabase." };
    }
    stage = "supabase_auth_json";
    const user = await response.json();
    const googleIdentity = (user.identities || []).some(identity =>
      identity.provider === "google" &&
      identity.identity_data?.email_verified === true &&
      String(identity.identity_data.email || "").toLowerCase() === ALLOWED_EMAIL
    );
    if (user.is_anonymous || !user.email_confirmed_at ||
        String(user.email || "").toLowerCase() !== ALLOWED_EMAIL || !googleIdentity) {
      return { status: 403, error: "Esta conta não tem acesso ao Ticket Manager." };
    }
    return { status: 200, email: ALLOWED_EMAIL };
  } catch (error) {
    // Error name only: avoids leaking request details or credentials.
    console.warn("[auth-runtime]", JSON.stringify({
      stage,
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "network_or_parse"
    }));
    return { status: 503, error: "Não foi possível verificar a sessão no Supabase." };
  }
}


async function ticketLookup(request, env) {
  if (request.method !== "GET") return json(405, { error: "Método não permitido" });
  const id = new URL(request.url).searchParams.get("id")?.trim() || "";
  if (!/^\d{1,12}$/.test(id)) return json(400, { error: "Número de chamado inválido" });
  const bearer = /^Bearer ([A-Za-z0-9._-]{1,16000})$/.exec(request.headers.get("Authorization") || "");
  if (!bearer) return json(401, { error: "Entre no sistema para consultar o chamado" });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { error: "Supabase indisponível" }); }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
  if (!serviceKey) return json(503, { error: "Consulta administrativa ainda não configurada nesta homologação." });
  const signal = AbortSignal.timeout(12000);
  const serviceHeaders = /^sb_secret_/.test(serviceKey)
    ? { apikey: serviceKey }
    : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + bearer[1] },
      signal, redirect: "error"
    });
    if (!auth.ok) return json(401, { error: "Sessão expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { error: "Usuário inválido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!acl.ok) return json(503, { error: "Falha na validação de acesso" });
    const roles = await acl.json();
    if (!Array.isArray(roles) || !roles.some(row => String(row.role).toLowerCase() === "admin" && row.is_active !== false)) {
      return json(403, { error: "Consulta reservada a administradores autorizados" });
    }
    const ticketUrl = new URL(config.url + "/rest/v1/audit_direct_tickets");
    ticketUrl.search = new URLSearchParams({ select: "ticket_id,payload", ticket_id: "eq." + id, limit: "1" });
    const result = await fetch(ticketUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!result.ok) return json(502, { error: "Não foi possível consultar o chamado" });
    const records = await result.json();
    if (!Array.isArray(records) || !records.length) return json(200, { found: false, id });
    const ticket = records[0].payload || {};
    const client = Array.isArray(ticket.clients) ? ticket.clients[0] : null;
    const name = value => typeof value === "string" ? value : (value?.businessName || value?.name || "");
    return json(200, { found: true, ticket: {
      id: String(records[0].ticket_id),
      subject: String(ticket.subject || "Sem assunto").slice(0, 300),
      client: String(name(client?.organization) || name(client) || "Não informado").slice(0, 150),
      status: String(ticket.status || "Não informado").slice(0, 100)
    }});
  } catch {
    return json(502, { error: "Consulta indisponível; tente novamente." });
  }
}

async function monitoriaAlerts(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const bearer = /^Bearer ([A-Za-z0-9._-]{1,16000})$/.exec(request.headers.get("Authorization") || "");
  if (!bearer) return json(401, { ok: false, error: "Autenticação obrigatória" });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { ok: false, error: "Supabase indisponível" }); }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Serviço de monitoria não configurado", stage: "service_key_missing" });
  // Supabase sb_secret keys are API keys, not JWTs: send them only as apikey.
  const isNewSecretKey = /^sb_secret_[A-Za-z0-9_-]+$/.test(serviceKey);
  const serviceHeaders = isNewSecretKey
    ? { apikey: serviceKey }
    : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const signal = AbortSignal.timeout(12000);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + bearer[1] },
      signal, redirect: "follow"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sessão inválida" });
    const user = await auth.json();
    if (!user?.id || !/^[0-9a-f-]{36}$/i.test(String(user.id))) return json(401, { ok: false, error: "Usuário inválido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "follow" });
    if (!acl.ok) {
      console.warn("[monitoria-alerts]", JSON.stringify({ stage: "audit_users", upstreamStatus: acl.status, keyType: isNewSecretKey ? "secret" : "legacy_service_role" }));
      return json(503, { ok: false, error: "Falha ao validar permissão", stage: "audit_users", upstreamStatus: acl.status });
    }
    const profiles = await acl.json();
    const active = Array.isArray(profiles) ? profiles.filter(row => row.is_active === true) : [];
    if (!active.length) return json(403, { ok: false, error: "Acesso não autorizado" });
    const admin = active.some(row => String(row.role).toLowerCase() === "admin");
    const alertsUrl = new URL(config.url + "/rest/v1/audit_monitoria_alerts");
    const params = {
      select: "id,review_id,created_at,manager_user_id,sector,status,acknowledged_at,manager_feedback,audit_monitoria_reviews(channel,source_id,collaborator_name,score_suggested,critical_findings)",
      order: "created_at.desc",
      limit: "150"
    };
    if (!admin) params.manager_user_id = "eq." + user.id;
    alertsUrl.search = new URLSearchParams(params);
    const alertsResponse = await fetch(alertsUrl, { headers: serviceHeaders, signal, redirect: "follow" });
    if (!alertsResponse.ok) return json(503, { ok: false, error: "Não foi possível carregar os alertas de monitoria" });
    const alerts = await alertsResponse.json();
    if (!Array.isArray(alerts)) return json(502, { ok: false, error: "Resposta inválida do serviço de monitoria" });
    const chatIds = [...new Set(alerts.map(alert => {
      const review = Array.isArray(alert.audit_monitoria_reviews) ? alert.audit_monitoria_reviews[0] : alert.audit_monitoria_reviews;
      return review?.channel === "chat" && /^\d{1,12}$/.test(String(review.source_id || "")) ? String(review.source_id) : null;
    }).filter(Boolean))];
    let deletedIds = new Set();
    if (chatIds.length) {
      const ticketsUrl = new URL(config.url + "/rest/v1/audit_direct_tickets");
      ticketsUrl.search = new URLSearchParams({
        select: "ticket_id,payload",
        ticket_id: "in.(" + chatIds.join(",") + ")",
        limit: String(Math.min(chatIds.length, 150))
      });
      const ticketsResponse = await fetch(ticketsUrl, { headers: serviceHeaders, signal, redirect: "follow" });
      if (!ticketsResponse.ok) return json(503, { ok: false, error: "Não foi possível validar chamados excluídos" });
      const tickets = await ticketsResponse.json();
      if (!Array.isArray(tickets)) return json(502, { ok: false, error: "Resposta inválida na validação de chamados" });
      deletedIds = new Set(tickets.filter(ticket => ticket?.payload?.isDeleted === true).map(ticket => String(ticket.ticket_id)));
    }
    const activeAlerts = alerts.filter(alert => {
      const review = Array.isArray(alert.audit_monitoria_reviews) ? alert.audit_monitoria_reviews[0] : alert.audit_monitoria_reviews;
      return !(review?.channel === "chat" && deletedIds.has(String(review.source_id)));
    });
    return json(200, { ok: true, alerts: activeAlerts, excludedDeleted: alerts.length - activeAlerts.length, mode: "polling", intervalSeconds: 15 });
  } catch {
    return json(503, { ok: false, error: "Não foi possível obter os alertas de monitoria" });
  }
}

async function routeApi(request, env, pathname) {
  if (pathname === "/api/ticket-manager") {
    const url = new URL(request.url);
    if (url.searchParams.get("monitoria") === "reviews" && url.searchParams.get("kind") === "alerts") {
      return monitoriaAlerts(request, env);
    }
  }

  if (pathname === "/api/audit-ticket-lookup") return ticketLookup(request, env);
  if (pathname === "/api/public-config") {
    if (request.method !== "GET") return json(405, { error: "Método não permitido" });
    try {
      const config = publicConfig(env);
      return json(200, { supabaseUrl: config.url, supabaseAnonKey: config.key });
    } catch (error) {
      return json(503, { error: error.message });
    }
  }
  if (pathname === "/api/auth") {
    if (request.method === "GET") {
      try {
        return json(200, publicConfig(env));
      } catch (error) {
        return json(503, { error: error.message });
      }
    }
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Método não permitido." }), {
        status: 405, headers: { ...JSON_HEADERS, Allow: "GET, POST" }
      });
    }
    const result = await verifyAccess(request, env);
    return json(result.status, result.status === 200
      ? { authenticated: true, email: result.email }
      : { authenticated: false, error: result.error });
  }
  return json(501, { ok: false, error: "Esta rota ainda não foi migrada para o runtime Cloudflare de homologação." });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return routeApi(request, env, url.pathname);
    }
    if (!env.ASSETS) return new Response("Assets binding não configurado.", { status: 503 });
    return env.ASSETS.fetch(request);
  }
};

export { publicConfig, verifyAccess, routeApi };
