import auditProductionFlowHandler from "../server/audit-production-flow.mjs";
import auditProductionMetricsHandler from "../api/audit-production-metrics.js";
import voiceReconciliationHandler from "../api/voice-reconciliation.js";
import auditTicketInspectionHandler from "../server/audit-ticket-inspection.mjs";
import integrationSettingsHandler, { getStoredIntegrationSecret } from "./integration-settings.mjs";
import adminIndexHtml from "./admin-settings-index.mjs";
import monitoriaCandidatesHandler from "../lib/monitoria-candidates-handler.js";
import monitoriaZenviaHandler from "../lib/monitoria-zenvia-handler.js";
import monitoriaReviewsHandler from "../lib/monitoria-reviews-handler.js";
import monitoriaMovideskHandler from "../lib/monitoria-movidesk-handler.js";
// Snapshot of the existing Cloudflare homologation Worker, captured for source control.
// Migration adapter: route /api/audit-production-flow through the Node req/res compatibility bridge.
// This is a generated/bundled baseline, not yet the maintainable source entry point.
// Secrets are read from Worker bindings; no secret values belong in this file.
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// cloudflare/worker.mjs
var ALLOWED_EMAIL = "performance@arquem.com.br";
var JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};
function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}
__name(json, "json");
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
    } catch {
    }
  }
  if (!publishable && !legacyAnon) {
    throw new Error("Configure SUPABASE_PUBLISHABLE_KEY ou SUPABASE_ANON_KEY com a chave p\xFAblica do projeto.");
  }
  return { url, key };
}
__name(publicConfig, "publicConfig");
async function verifyAccess(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match || match[1].length > 16e3) {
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
      signal: AbortSignal.timeout(1e4)
    });
    if (response.status >= 300 && response.status < 400) {
      console.warn("[movidesk-proxy]", JSON.stringify({ upstreamStatus: response.status, failure: "upstream_redirect" }));
      return json(502, { error: "Movidesk retornou um redirecionamento; por segurança, ele não foi seguido.", source: "movidesk", retryable: true, diagnostic: { category: "upstream_redirect", upstreamStatus: response.status } });
    }
    if (!response.ok) {
      console.warn("[auth-runtime]", JSON.stringify({ stage, upstreamStatus: response.status }));
      return response.status === 401 || response.status === 403 ? { status: 401, error: "Sess\xE3o expirada. Entre novamente." } : { status: 503, error: "N\xE3o foi poss\xEDvel verificar a sess\xE3o no Supabase." };
    }
    stage = "supabase_auth_json";
    const user = await response.json();
    const identities = Array.isArray(user.identities) ? user.identities : [];
    const googleIdentity = identities.some(
      (identity) => identity.provider === "google" && identity.identity_data?.email_verified === true && String(identity.identity_data.email || "").toLowerCase() === ALLOWED_EMAIL
    );
    // The approved account may authenticate through Supabase email/password as well as Google.
    // A matching email identity is accepted only when Supabase confirms the account email below.
    const confirmedEmailIdentity = identities.some(
      (identity) => identity.provider === "email" && String(identity.identity_data?.email || "").toLowerCase() === ALLOWED_EMAIL
    );
    if (user.is_anonymous || !user.email_confirmed_at || String(user.email || "").toLowerCase() !== ALLOWED_EMAIL || !(googleIdentity || confirmedEmailIdentity)) {
      return { status: 403, error: "Esta conta n\xE3o tem acesso ao Ticket Manager." };
    }
    return { status: 200, email: ALLOWED_EMAIL };
  } catch (error) {
    console.warn("[auth-runtime]", JSON.stringify({
      stage,
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "network_or_parse"
    }));
    return { status: 503, error: "N\xE3o foi poss\xEDvel verificar a sess\xE3o no Supabase." };
  }
}
__name(verifyAccess, "verifyAccess");
async function ticketLookup(request, env) {
  if (request.method !== "GET") return json(405, { error: "M\xE9todo n\xE3o permitido" });
  const id = new URL(request.url).searchParams.get("id")?.trim() || "";
  if (!/^\d{1,12}$/.test(id)) return json(400, { error: "N\xFAmero de chamado inv\xE1lido" });
  const bearer = /^Bearer ([A-Za-z0-9._-]{1,16000})$/.exec(request.headers.get("Authorization") || "");
  if (!bearer) return json(401, { error: "Entre no sistema para consultar o chamado" });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { error: "Supabase indispon\xEDvel" });
  }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
  if (!serviceKey) return json(503, { error: "Consulta administrativa ainda n\xE3o configurada nesta homologa\xE7\xE3o." });
  const signal = AbortSignal.timeout(12e3);
  const serviceHeaders = /^sb_secret_/.test(serviceKey) ? { apikey: serviceKey } : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + bearer[1] },
      signal,
      redirect: "error"
    });
    if (!auth.ok) return json(401, { error: "Sess\xE3o expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { error: "Usu\xE1rio inv\xE1lido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!acl.ok) return json(503, { error: "Falha na valida\xE7\xE3o de acesso" });
    const roles = await acl.json();
    if (!Array.isArray(roles) || !roles.some((row) => String(row.role).toLowerCase() === "admin" && row.is_active !== false)) {
      return json(403, { error: "Consulta reservada a administradores autorizados" });
    }
    const ticketUrl = new URL(config.url + "/rest/v1/audit_direct_tickets");
    ticketUrl.search = new URLSearchParams({ select: "ticket_id,payload", ticket_id: "eq." + id, limit: "1" });
    const result = await fetch(ticketUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!result.ok) return json(502, { error: "N\xE3o foi poss\xEDvel consultar o chamado" });
    const records = await result.json();
    if (!Array.isArray(records) || !records.length) return json(200, { found: false, id });
    const ticket = records[0].payload || {};
    const client = Array.isArray(ticket.clients) ? ticket.clients[0] : null;
    const name = /* @__PURE__ */ __name((value) => typeof value === "string" ? value : value?.businessName || value?.name || "", "name");
    return json(200, { found: true, ticket: {
      id: String(records[0].ticket_id),
      subject: String(ticket.subject || "Sem assunto").slice(0, 300),
      client: String(name(client?.organization) || name(client) || "N\xE3o informado").slice(0, 150),
      status: String(ticket.status || "N\xE3o informado").slice(0, 100)
    } });
  } catch {
    return json(502, { error: "Consulta indispon\xEDvel; tente novamente." });
  }
}
__name(ticketLookup, "ticketLookup");
async function monitoriaAlerts(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const bearer = /^Bearer ([A-Za-z0-9._-]{1,16000})$/.exec(request.headers.get("Authorization") || "");
  if (!bearer) return json(401, { ok: false, error: "Autentica\xE7\xE3o obrigat\xF3ria" });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { ok: false, error: "Supabase indispon\xEDvel" });
  }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Servi\xE7o de monitoria n\xE3o configurado", stage: "service_key_missing" });
  const isNewSecretKey = /^sb_secret_[A-Za-z0-9_-]+$/.test(serviceKey);
  const serviceHeaders = isNewSecretKey ? { apikey: serviceKey } : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const signal = AbortSignal.timeout(12e3);
  let diagnosticStage = "auth";
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + bearer[1] },
      signal,
      redirect: "follow"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sess\xE3o inv\xE1lida" });
    const user = await auth.json();
    if (!user?.id || !/^[0-9a-f-]{36}$/i.test(String(user.id))) return json(401, { ok: false, error: "Usu\xE1rio inv\xE1lido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "follow" });
    if (!acl.ok) {
      console.warn("[monitoria-alerts]", JSON.stringify({ stage: "audit_users", upstreamStatus: acl.status, keyType: isNewSecretKey ? "secret" : "legacy_service_role" }));
      return json(503, { ok: false, error: "Falha ao validar permiss\xE3o", stage: "audit_users", upstreamStatus: acl.status });
    }
    const profiles = await acl.json();
    const active = Array.isArray(profiles) ? profiles.filter((row) => row.is_active === true) : [];
    if (!active.length) return json(403, { ok: false, error: "Acesso n\xE3o autorizado" });
    const admin = active.some((row) => String(row.role).toLowerCase() === "admin");
    diagnosticStage = "audit_monitoria_alerts";
    const alertsUrl = new URL(config.url + "/rest/v1/audit_monitoria_alerts");
    const params = {
      select: "id,review_id,created_at,manager_user_id,sector,status,acknowledged_at,manager_feedback,audit_monitoria_reviews(channel,source_id,collaborator_name,score_suggested,critical_findings)",
      order: "created_at.desc",
      limit: "150"
    };
    if (!admin) params.manager_user_id = "eq." + user.id;
    alertsUrl.search = new URLSearchParams(params);
    const alertsResponse = await fetch(alertsUrl, { headers: serviceHeaders, signal, redirect: "follow" });
    if (!alertsResponse.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel carregar os alertas de monitoria" });
    const alerts = await alertsResponse.json();
    if (!Array.isArray(alerts)) return json(502, { ok: false, error: "Resposta inv\xE1lida do servi\xE7o de monitoria" });
    const chatIds = [...new Set(alerts.map((alert) => {
      const review = Array.isArray(alert.audit_monitoria_reviews) ? alert.audit_monitoria_reviews[0] : alert.audit_monitoria_reviews;
      return review?.channel === "chat" && /^\d{1,12}$/.test(String(review.source_id || "")) ? String(review.source_id) : null;
    }).filter(Boolean))];
    let excludedTicketIds = /* @__PURE__ */ new Set();
    if (chatIds.length) {
      diagnosticStage = "audit_direct_tickets_deleted_check";
      const ticketsUrl = new URL(config.url + "/rest/v1/audit_direct_tickets");
      ticketsUrl.search = new URLSearchParams({
        select: "ticket_id,payload",
        ticket_id: "in.(" + chatIds.join(",") + ")",
        limit: String(Math.min(chatIds.length, 150))
      });
      const ticketsResponse = await fetch(ticketsUrl, { headers: serviceHeaders, signal, redirect: "follow" });
      if (!ticketsResponse.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar chamados exclu\xEDdos" });
      const tickets = await ticketsResponse.json();
      if (!Array.isArray(tickets)) return json(502, { ok: false, error: "Resposta inv\xE1lida na valida\xE7\xE3o de chamados" });
      excludedTicketIds = new Set(tickets.filter((ticket) => ticket?.payload?.isDeleted === true).map((ticket) => String(ticket.ticket_id)));
      diagnosticStage = "audit_reporting_excluded_ticket_ids_check";
      const exclusionsUrl = new URL(config.url + "/rest/v1/audit_reporting_excluded_ticket_ids");
      exclusionsUrl.search = new URLSearchParams({
        select: "ticket_id",
        ticket_id: "in.(" + chatIds.join(",") + ")",
        limit: String(Math.min(chatIds.length, 150))
      });
      const exclusionsResponse = await fetch(exclusionsUrl, { headers: serviceHeaders, signal, redirect: "follow" });
      if (!exclusionsResponse.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar a lista de exclus\xF5es" });
      const exclusions = await exclusionsResponse.json();
      if (!Array.isArray(exclusions)) return json(502, { ok: false, error: "Resposta inv\xE1lida na lista de exclus\xF5es" });
      for (const item of exclusions) {
        const id = String(item?.ticket_id || "").trim();
        if (id) excludedTicketIds.add(id);
      }
    }
    const activeAlerts = alerts.filter((alert) => {
      const review = Array.isArray(alert.audit_monitoria_reviews) ? alert.audit_monitoria_reviews[0] : alert.audit_monitoria_reviews;
      return !(review?.channel === "chat" && excludedTicketIds.has(String(review.source_id)));
    });
    return json(200, { ok: true, alerts: activeAlerts, excludedDeleted: alerts.length - activeAlerts.length, mode: "polling", intervalSeconds: 15 });
  } catch (error) {
    console.warn("[monitoria-alerts]", JSON.stringify({ stage: diagnosticStage, failure: error?.name || "upstream" }));
    return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel obter os alertas de monitoria", stage: diagnosticStage });
  }
}
__name(monitoriaAlerts, "monitoriaAlerts");
async function ticketManagerSync(request, env) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "";
  if (!["GET", "POST"].includes(request.method)) return json(405, { error: "M\xE9todo n\xE3o permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { error: access.error });
  let config;
  try {
    config = publicConfig(env);
  } catch (error) {
    return json(503, { error: error.message });
  }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key) return json(503, { error: "Servi\xE7o administrativo n\xE3o configurado" });
  const headers = key.startsWith("sb_secret_") ? { apikey: key, Accept: "application/json" } : { apikey: key, Authorization: "Bearer " + key, Accept: "application/json" };
  const db = /* @__PURE__ */ __name(async (path, method = "GET", body = null, prefer = "") => {
    const h = { ...headers };
    if (body !== null) h["Content-Type"] = "application/json";
    if (prefer) h.Prefer = prefer;
    const serialized = body === null ? void 0 : JSON.stringify(body);
    if (serialized !== void 0 && new TextEncoder().encode(serialized).length > (path.startsWith("tm_state") ? 1e6 : 25e4)) throw Object.assign(new Error("Dados excedem o limite seguro de transfer\xEAncia; cache local preservado"), { status: 413 });
    const response = await fetch(config.url + "/rest/v1/" + path, { method, headers: h, body: serialized, signal: AbortSignal.timeout(25e3) });
    const raw = await response.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      console.warn("[ticket-manager]", JSON.stringify({ action, upstreamStatus: response.status, upstreamCode: /^[A-Z0-9_]{1,16}$/.test(data?.code || "") ? data.code : null }));
      throw new Error("Falha ao acessar os dados compartilhados (HTTP " + response.status + ")");
    }
    return data;
  }, "db");
  try {
    if (request.method === "GET" && action === "loadState") {
      const rows = await db("tm_state?select=state,updated_at&id=eq.shared&limit=1");
      return json(200, { state: rows?.[0]?.state || {}, updated_at: rows?.[0]?.updated_at || null });
    }
    if (request.method === "GET" && action === "loadTickets") {
      const offset = Math.max(0, Math.min(1e6, Number.parseInt(url.searchParams.get("offset"), 10) || 0));
      const limit = Math.max(1, Math.min(150, Number.parseInt(url.searchParams.get("limit"), 10) || 150));
      const rows = await db("tm_tickets?select=data&order=id.asc&offset=" + offset + "&limit=" + limit);
      return json(200, { tickets: Array.isArray(rows) ? rows.map((x) => x.data) : [] });
    }
    if (request.method === "GET" && action === "changes") {
      const since = url.searchParams.get("since") || "1970-01-01T00:00:00.000Z";
      if (!Number.isFinite(Date.parse(since))) return json(400, { error: "Data since inv\xE1lida" });
      const stamp = encodeURIComponent(new Date(since).toISOString());
      const rows = await db("tm_tickets?select=data&updated_at=gt." + stamp + "&order=updated_at.asc&limit=1000");
      return json(200, { tickets: Array.isArray(rows) ? rows.map((x) => x.data) : [] });
    }
    if (request.method === "POST" && !["upsertTickets", "saveState"].includes(action)) return json(400, { error: "A\xE7\xE3o n\xE3o reconhecida ou m\xE9todo incorreto" });
    if (request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "Envie um objeto JSON v\xE1lido" });
      if (action === "upsertTickets") {
        if (!Array.isArray(body.tickets) || !body.tickets.length || body.tickets.length > 5) return json(400, { error: "Envie de 1 a 5 chamados por lote" });
        const tickets = [];
        for (const ticket of body.tickets) {
          const id = String(ticket?.id ?? "").trim();
          if (!id || id.length > 100 || !ticket || typeof ticket !== "object" || Array.isArray(ticket)) return json(400, { error: "Ticket inv\xE1lido" });
          tickets.push({ id, data: ticket, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
        }
        await db("tm_tickets?on_conflict=id", "POST", tickets, "resolution=merge-duplicates,return=minimal");
        return json(200, { ok: true, count: tickets.length });
      }
      if (action === "saveState") {
        if (!body.state || typeof body.state !== "object" || Array.isArray(body.state)) return json(400, { error: "Configura\xE7\xF5es inv\xE1lidas" });
        const safe = {};
        for (const [name, value] of Object.entries(body.state)) if (/^md_[a-z0-9_]+$/i.test(name) && !/token|key|secret|password|senha/i.test(name) && typeof value === "string") safe[name] = value;
        await db("tm_state?on_conflict=id", "POST", [{ id: "shared", state: safe, updated_at: (/* @__PURE__ */ new Date()).toISOString() }], "resolution=merge-duplicates,return=minimal");
        return json(200, { ok: true });
      }
    }
    return json(400, { error: "A\xE7\xE3o n\xE3o reconhecida ou m\xE9todo incorreto" });
  } catch (error) {
    console.warn("[ticket-manager]", JSON.stringify({ action, failure: error?.name || "upstream", status: error?.status || null }));
    return json(error?.status === 413 ? 413 : 502, { error: error?.status === 413 ? error.message : "Falha ao acessar os dados compartilhados" });
  }
}
__name(ticketManagerSync, "ticketManagerSync");
async function auditDirectComparisons(request, env) {
  if (request.method !== "GET") return json(405, { error: "M\xE9todo n\xE3o permitido." });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { error: access.error });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { error: "Supabase indispon\xEDvel" });
  }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key) return json(503, { error: "Configura\xE7\xE3o Supabase ausente no servidor." });
  const headers = key.startsWith("sb_secret_") ? { apikey: key } : { apikey: key, Authorization: "Bearer " + key };
  const signal = AbortSignal.timeout(5e4);
  const fetchRows = /* @__PURE__ */ __name(async (table, columns) => {
    const found = [];
    for (let offset = 0; offset < 1e5; offset += 1e3) {
      const query = new URL(config.url + "/rest/v1/" + table);
      query.search = new URLSearchParams({ select: columns, limit: "1000", offset: String(offset) });
      const response = await fetch(query, { headers, signal });
      if (!response.ok) throw Object.assign(new Error("Consulta indispon\xEDvel"), { stage: table, status: response.status });
      const batch = await response.json();
      if (!Array.isArray(batch)) throw Object.assign(new Error("Resposta inv\xE1lida"), { stage: table });
      found.push(...batch);
      if (batch.length < 1e3) return { rows: found, truncated: false };
    }
    return { rows: found, truncated: true };
  }, "fetchRows");
  try {
    const auth = await fetch(config.url + "/auth/v1/user", { headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" }, signal });
    if (!auth.ok) return json(401, { error: "Sess\xE3o inv\xE1lida ou expirada." });
    const user = await auth.json();
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal });
    if (!acl.ok) return json(503, { error: "N\xE3o foi poss\xEDvel verificar o perfil administrativo." });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some((row) => String(row.role).toLowerCase() === "admin" && row.is_active !== false)) return json(403, { error: "A visualiza\xE7\xE3o consolidada requer perfil administrador." });
    const [appointments, tickets] = await Promise.all([
      fetchRows("audit_direct_appointments", "appointment_date,ticket_id,duration_minutes"),
      fetchRows("audit_direct_tickets", "ticket_id,created_at_source")
    ]);
    const brazilDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
    const monthly = /* @__PURE__ */ new Map(), annual = /* @__PURE__ */ new Map();
    const bucket = /* @__PURE__ */ __name((map, key2, year, month) => {
      if (!map.has(key2)) map.set(key2, { year, ...month === void 0 ? {} : { month }, minutes: 0, entries: 0, opened: 0, ticketIds: /* @__PURE__ */ new Set() });
      return map.get(key2);
    }, "bucket");
    for (const item of appointments.rows) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.appointment_date || "");
      if (!match) continue;
      const year = Number(match[1]), month = Number(match[2]), minutes = Number(item.duration_minutes) || 0, id = String(item.ticket_id || "").trim();
      for (const row of [bucket(monthly, year + "-" + month, year, month), bucket(annual, String(year), year)]) {
        row.minutes += minutes;
        row.entries += 1;
        if (id) row.ticketIds.add(id);
      }
    }
    for (const item of tickets.rows) {
      if (!item.created_at_source) continue;
      const date = new Date(item.created_at_source);
      if (!Number.isFinite(date.getTime())) continue;
      const parts = Object.fromEntries(brazilDate.formatToParts(date).map((part) => [part.type, part.value]));
      const year = Number(parts.year), month = Number(parts.month);
      bucket(monthly, year + "-" + month, year, month).opened += 1;
      bucket(annual, String(year), year).opened += 1;
    }
    const normalize = /* @__PURE__ */ __name((map) => [...map.values()].map(({ ticketIds, ...row }) => ({ ...row, tickets: ticketIds.size })).sort((a, b) => a.year - b.year || (a.month || 0) - (b.month || 0)), "normalize");
    const stateUrl = new URL(config.url + "/rest/v1/audit_direct_sync_state");
    stateUrl.search = new URLSearchParams({ select: "next_offset,processed_tickets,completed,last_error,updated_at", job_name: "eq.movidesk_backfill", limit: "1" });
    const stateResponse = await fetch(stateUrl, { headers, signal });
    const states = stateResponse.ok ? await stateResponse.json() : [];
    return json(200, { ok: true, monthly: normalize(monthly), annual: normalize(annual), sync: Array.isArray(states) ? states[0] || null : null, totals: { appointments: appointments.rows.length, tickets: tickets.rows.length }, truncated: appointments.truncated || tickets.truncated, generatedAt: (/* @__PURE__ */ new Date()).toISOString() });
  } catch (error) {
    console.warn("[audit-direct-comparisons]", JSON.stringify({ stage: error?.stage || "aggregate", upstreamStatus: error?.status || null, failure: error?.name || "error" }));
    return json(502, { error: error?.name === "AbortError" || error?.name === "TimeoutError" ? "Consulta demorou demais. Tente novamente." : "Falha ao obter os comparativos." });
  }
}
__name(auditDirectComparisons, "auditDirectComparisons");
async function auditForecastVariances(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { ok: false, error: "Supabase indispon\xEDvel" });
  }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Configura\xE7\xE3o Supabase ausente no servidor." });
  const serviceHeaders = serviceKey.startsWith("sb_secret_") ? { apikey: serviceKey } : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const signal = AbortSignal.timeout(15e3);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal,
      redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sess\xE3o expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usu\xE1rio inv\xE1lido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar acesso" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(
      (row) => String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Consulta reservada a administradores" });
    const query = new URL(config.url + "/rest/v1/audit_forecast_variance_snapshots");
    query.search = new URLSearchParams({
      select: "ticket_id,subject,client_name,sector,status,estimated_hours,actual_minutes,variance_percent,evidence,evidence_origin,confidence,updated_at",
      order: "variance_percent.desc,ticket_id.asc",
      limit: "500"
    });
    const response = await fetch(query, { headers: serviceHeaders, signal, redirect: "error" });
    if (!response.ok) {
      console.warn("[audit-forecast-variances]", JSON.stringify({ stage: "snapshot_query", upstreamStatus: response.status }));
      return json(502, { ok: false, error: "Falha ao consultar auditoria de previs\xF5es" });
    }
    const records = await response.json();
    if (!Array.isArray(records)) return json(502, { ok: false, error: "Resposta inesperada" });
    const ids = [...new Set(records.map((row) => String(row.ticket_id || "").trim()).filter((id) => /^\d{1,12}$/.test(id)))];
    const sourceById = /* @__PURE__ */ new Map();
    for (let offset = 0; offset < ids.length; offset += 150) {
      const chunk = ids.slice(offset, offset + 150);
      const sourceQuery = new URL(config.url + "/rest/v1/audit_direct_tickets");
      sourceQuery.search = new URLSearchParams({
        select: "ticket_id,source_synced_at,last_update_source",
        ticket_id: "in.(" + chunk.join(",") + ")",
        limit: String(chunk.length)
      });
      const sourceResponse = await fetch(sourceQuery, { headers: serviceHeaders, signal, redirect: "error" });
      if (!sourceResponse.ok) {
        console.warn("[audit-forecast-variances]", JSON.stringify({ stage: "source_freshness_query", upstreamStatus: sourceResponse.status }));
        return json(502, { ok: false, error: "N\xE3o foi poss\xEDvel validar a atualidade dos dados de origem" });
      }
      const sourceRows = await sourceResponse.json();
      if (!Array.isArray(sourceRows)) return json(502, { ok: false, error: "Resposta inv\xE1lida na valida\xE7\xE3o de atualidade" });
      for (const sourceRow of sourceRows) sourceById.set(String(sourceRow.ticket_id), sourceRow);
    }
    const now = Date.now();
    const items = records.map((row) => {
      const sourceRow = sourceById.get(String(row.ticket_id)) || {};
      const syncedAt = sourceRow.source_synced_at || null;
      const sourceUpdatedAt = sourceRow.last_update_source || null;
      const syncedMs = syncedAt ? Date.parse(syncedAt) : NaN;
      const updatedMs = sourceUpdatedAt ? Date.parse(sourceUpdatedAt) : NaN;
      const reasons = [];
      if (!Number.isFinite(syncedMs)) reasons.push("Sincroniza\xE7\xE3o de origem n\xE3o identificada");
      else if (now - syncedMs > 7 * 864e5) reasons.push("\xDAltima sincroniza\xE7\xE3o h\xE1 mais de 7 dias");
      if (!Number.isFinite(updatedMs)) reasons.push("Atualiza\xE7\xE3o na origem n\xE3o identificada");
      else if (now - updatedMs > 30 * 864e5) reasons.push("\xDAltima atualiza\xE7\xE3o na origem h\xE1 mais de 30 dias");
      const freshness = reasons.some((reason) => reason.includes("n\xE3o identificada")) ? "indeterminada" : reasons.length ? "defasado" : "recente";
      return {
        id: String(row.ticket_id),
        subject: String(row.subject || ""),
        client: String(row.client_name || ""),
        sector: String(row.sector || ""),
        status: String(row.status || ""),
        pl: Number(row.estimated_hours),
        h: Number(row.actual_minutes) / 60,
        percentage: Number(row.variance_percent),
        src: "Hist\xF3rico Movidesk: " + String(row.evidence || ""),
        confidence: String(row.confidence || "baixa"),
        evidence: String(row.evidence || ""),
        sourceSyncedAt: syncedAt,
        sourceUpdatedAt,
        freshness,
        freshnessReasons: reasons
      };
    });
    return json(200, {
      ok: true,
      source: "supabase-automatic",
      generatedAt: records[0]?.updated_at || null,
      freshnessPolicy: { recentSyncDays: 7, recentSourceUpdateDays: 30 },
      freshnessSummary: {
        recent: items.filter((item) => item.freshness === "recente").length,
        stale: items.filter((item) => item.freshness === "defasado").length,
        indeterminate: items.filter((item) => item.freshness === "indeterminada").length
      },
      items
    });
  } catch (error) {
    console.warn("[audit-forecast-variances]", JSON.stringify({
      stage: "request",
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(502, { ok: false, error: "Auditoria indispon\xEDvel. Tente novamente." });
  }
}
__name(auditForecastVariances, "auditForecastVariances");
async function auditProductionTriage(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const params = new URL(request.url).searchParams;
  if (params.get("mode") !== "triage") {
    return json(501, { ok: false, error: "Indicadores consolidados da Produ\xE7\xE3o ainda n\xE3o foram migrados." });
  }
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { ok: false, error: "Supabase indispon\xEDvel" });
  }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key) return json(503, { ok: false, error: "Configura\xE7\xE3o Supabase ausente no servidor." });
  const headers = key.startsWith("sb_secret_") ? { apikey: key } : { apikey: key, Authorization: "Bearer " + key };
  const signal = AbortSignal.timeout(3e4);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal,
      redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sess\xE3o expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usu\xE1rio inv\xE1lido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar acesso" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(
      (row) => String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Consulta reservada a administradores" });
    const rows = [];
    const now = /* @__PURE__ */ new Date();
    const instant = now.getTime();
    const norm = /* @__PURE__ */ __name((value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(), "norm");
    const typeOf = /* @__PURE__ */ __name((subject) => /^\s*(T[1-4])(?=\D|$)/i.exec(String(subject || ""))?.[1]?.toUpperCase() || null, "typeOf");
    const name = /* @__PURE__ */ __name((value) => String(value?.businessName || value?.name || value?.organization?.businessName || value?.organization?.name || "").trim(), "name");
    const dateTime = /* @__PURE__ */ __name((value) => {
      const raw = String(value || "");
      if (!raw) return NaN;
      return Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(raw) ? raw : raw + "Z");
    }, "dateTime");
    for (let offset = 0; offset < 1e4; offset += 500) {
      const url = new URL(config.url + "/rest/v1/audit_direct_tickets");
      url.search = new URLSearchParams({
        select: "ticket_id,payload,created_at_source,closed_at_source,source_synced_at",
        "payload->>ownerTeam": "eq.Intelig\xEAncia",
        "payload->>serviceFirstLevel": "eq.Triagem",
        closed_at_source: "is.null",
        order: "ticket_id.asc",
        limit: "500",
        offset: String(offset)
      });
      const response = await fetch(url, { headers, signal, redirect: "error" });
      if (!response.ok) {
        console.warn("[audit-production-triage]", JSON.stringify({ stage: "tickets_query", upstreamStatus: response.status }));
        return json(502, { ok: false, error: "Consulta da fila de triagem indispon\xEDvel" });
      }
      const batch = await response.json();
      if (!Array.isArray(batch)) return json(502, { ok: false, error: "Resposta inv\xE1lida da triagem" });
      rows.push(...batch);
      if (batch.length < 500) {
        const candidateIds = [...new Set(rows.map((ticket) => String(ticket?.ticket_id || ticket?.payload?.id || "").trim()).filter((id) => /^\d{1,12}$/.test(id)))];
        const explicitlyExcludedIds = /* @__PURE__ */ new Set();
        for (let index = 0; index < candidateIds.length; index += 150) {
          const chunk = candidateIds.slice(index, index + 150);
          const exclusionsUrl = new URL(config.url + "/rest/v1/audit_reporting_excluded_ticket_ids");
          exclusionsUrl.search = new URLSearchParams({
            select: "ticket_id",
            ticket_id: "in.(" + chunk.join(",") + ")",
            limit: String(chunk.length)
          });
          const exclusionsResponse = await fetch(exclusionsUrl, { headers, signal, redirect: "error" });
          if (!exclusionsResponse.ok) {
            console.warn("[audit-production-triage]", JSON.stringify({ stage: "explicit_exclusions_query", upstreamStatus: exclusionsResponse.status }));
            return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar as exclus\xF5es expl\xEDcitas da triagem" });
          }
          const exclusions = await exclusionsResponse.json();
          if (!Array.isArray(exclusions)) return json(502, { ok: false, error: "Resposta inv\xE1lida na lista de exclus\xF5es da triagem" });
          for (const exclusion of exclusions) {
            const id = String(exclusion?.ticket_id || "").trim();
            if (id) explicitlyExcludedIds.add(id);
          }
        }
        const items = [];
        for (const ticket of rows) {
          const payload = ticket.payload || {};
          const subject = String(payload.subject || "");
          const type = typeOf(subject);
          if (!type || norm(payload.ownerTeam) !== "inteligencia" || norm(payload.serviceFirstLevel) !== "triagem") continue;
          const status = norm(payload.status);
          const baseStatus = norm(payload.baseStatus);
          const ticketId = String(ticket.ticket_id || payload.id || "").trim();
          if (ticket.closed_at_source || payload.isDeleted === true || explicitlyExcludedIds.has(ticketId) || /^(closed|resolved|canceled|cancelled)$/.test(baseStatus) || /fechad|cancelad|concluid|resolvid|encerrad|finalizad/.test(status)) continue;
          const histories = Array.isArray(payload.ownerHistories) ? payload.ownerHistories : [];
          const last = histories.filter((item) => norm(item?.ownerTeam) === "inteligencia").map((item) => dateTime(item.changedDate)).filter(Number.isFinite).sort((a, b) => b - a)[0];
          if (!Number.isFinite(last) || last > instant) continue;
          const opened = dateTime(ticket.created_at_source || payload.createdDate);
          const client = Array.isArray(payload.clients) ? payload.clients[0] : null;
          const synced = dateTime(ticket.source_synced_at);
          const id = String(ticket.ticket_id || payload.id || "");
          const queueDays = Math.floor((instant - last) / 864e5);
          if (!id || queueDays < 0) continue;
          items.push({
            id,
            type,
            subject,
            client: name(client) || "N\xE3o identificado",
            status: String(payload.status || "\u2014"),
            queueSince: new Date(last).toISOString(),
            queueDays,
            opened: Number.isFinite(opened) ? new Date(opened).toISOString() : null,
            ageDays: Number.isFinite(opened) ? Math.floor((instant - opened) / 864e5) : null,
            forecast: String(payload.slaSolutionDate || "").trim() || null,
            owner: name(payload.owner) || "N\xE3o atribu\xEDdo",
            syncedAt: Number.isFinite(synced) ? new Date(synced).toISOString() : null,
            nextStep: "A validar com a Intelig\xEAncia",
            url: "https://arquem.movidesk.com/Ticket/Edit/" + encodeURIComponent(id)
          });
        }
        items.sort((a, b) => b.queueDays - a.queueDays || Date.parse(a.queueSince) - Date.parse(b.queueSince) || Number(a.id) - Number(b.id));
        return json(200, {
          ok: true,
          generatedAt: now.toISOString(),
          source: "Supabase \xB7 Movidesk sincronizado",
          criteria: "T1\u2013T4; servi\xE7o Triagem; equipe Intelig\xEAncia; n\xE3o encerrados",
          caveat: "T1\u2013T4 n\xE3o confirma transfer\xEAncia para Produ\xE7\xE3o; validar encaminhamento.",
          queueBasis: "\xDAltima entrada na equipe Intelig\xEAncia, via hist\xF3rico de respons\xE1veis.",
          total: items.length,
          items
        });
      }
    }
    return json(502, { ok: false, error: "Consulta excedeu limite seguro de registros" });
  } catch (error) {
    console.warn("[audit-production-triage]", JSON.stringify({
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(502, { ok: false, error: "Consulta da triagem indispon\xEDvel. Tente novamente." });
  }
}
__name(auditProductionTriage, "auditProductionTriage");
async function voiceReconciliationDirectory(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { ok: false, error: "Supabase indispon\xEDvel" });
  }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const movideskToken = String(env.MOVIDESK_TOKEN || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Configura\xE7\xE3o Supabase ausente no servidor." });
  if (!movideskToken) return json(503, { ok: false, error: "Cadastro Movidesk n\xE3o configurado no servidor." });
  const headers = serviceKey.startsWith("sb_secret_") ? { apikey: serviceKey } : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const signal = AbortSignal.timeout(3e4);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal,
      redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sess\xE3o expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usu\xE1rio inv\xE1lido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar acesso" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(
      (row) => String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Consulta reservada a administradores" });
    const people = /* @__PURE__ */ new Map();
    for (let skip = 0; skip < 5e3; skip += 100) {
      const url = new URL("https://api.movidesk.com/public/v1/persons");
      url.search = new URLSearchParams({
        token: movideskToken,
        "$select": "id,businessName,teams,profileType,isActive",
        "$filter": "profileType ne 2",
        "$orderby": "id",
        "$top": "100",
        "$skip": String(skip)
      });
      const response = await fetch(url, { headers: { Accept: "application/json" }, signal, redirect: "error" });
      if (!response.ok) {
        console.warn("[voice-reconciliation-directory]", JSON.stringify({ stage: "movidesk_directory", upstreamStatus: response.status }));
        return json(502, { ok: false, error: "Cadastro Movidesk indispon\xEDvel" });
      }
      const batch = await response.json();
      if (!Array.isArray(batch)) return json(502, { ok: false, error: "Cadastro Movidesk inv\xE1lido" });
      for (const person of batch) {
        if (person.isActive === false || ![1, 3].includes(Number(person.profileType))) continue;
        const id = String(person.id || "").trim();
        const name = String(person.businessName || "").trim().slice(0, 140);
        if (!id || !name) continue;
        const teams = [...new Set((Array.isArray(person.teams) ? person.teams : []).filter((value) => typeof value === "string").map((value) => value.trim()).filter(Boolean))];
        people.set(id, { id, name, teams });
      }
      if (batch.length < 100) {
        const employees = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        const sectors = [...new Set(employees.flatMap((person) => person.teams))].sort((a, b) => a.localeCompare(b, "pt-BR"));
        return json(200, { ok: true, sectors, employees });
      }
    }
    return json(502, { ok: false, error: "Cadastro Movidesk excedeu pagina\xE7\xE3o" });
  } catch (error) {
    console.warn("[voice-reconciliation-directory]", JSON.stringify({
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(502, { ok: false, error: "N\xE3o foi poss\xEDvel carregar setores e funcion\xE1rios do Movidesk." });
  }
}
__name(voiceReconciliationDirectory, "voiceReconciliationDirectory");
async function voiceReconciliationPending(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const params = new URL(request.url).searchParams;
  const action = params.get("action") || "report";
  if (!["report", "recording"].includes(action)) return json(400, { ok: false, error: "A\xE7\xE3o de reconcilia\xE7\xE3o inv\xE1lida." });
  if (action === "recording") {
    const callId = String(params.get("callId") || "");
    if (!/^[1-9]\d{0,14}$/.test(callId)) return json(400, { ok: false, error: "Identificador de liga\xE7\xE3o inv\xE1lido." });
  } else {
    const date = /* @__PURE__ */ __name((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T12:00:00Z")) && (/* @__PURE__ */ new Date(value + "T12:00:00Z")).toISOString().slice(0, 10) === value, "date");
    const start = String(params.get("start") || ""), end = String(params.get("end") || "");
    if (!date(start) || !date(end) || end < start || (Date.parse(end + "T12:00:00Z") - Date.parse(start + "T12:00:00Z")) / 864e5 > 30) {
      return json(400, { ok: false, error: "Selecione at\xE9 31 dias corridos v\xE1lidos." });
    }
  }
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  if (env.ZENVIA_URA_SCOPE_CONFIRMED !== "true") {
    return json(503, { ok: false, error: "Aguardando homologa\xE7\xE3o dos n\xFAmeros DID exclusivos da URA." });
  }
  return json(503, { ok: false, error: "Reconcilia\xE7\xE3o de voz ainda n\xE3o habilitada nesta homologa\xE7\xE3o." });
}
__name(voiceReconciliationPending, "voiceReconciliationPending");
async function auditProductionMetrics(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const params = new URL(request.url).searchParams;
  if (params.get("mode") === "triage") return auditProductionTriage(request, env);
  if (params.get("mode") === "zenvia") {
    return json(503, { ok: false, error: "Indicadores Zenvia permanecem desativados at\xE9 a homologa\xE7\xE3o do escopo de DIDs." });
  }
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { ok: false, error: "Supabase indispon\xEDvel" });
  }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key) return json(503, { ok: false, error: "Configura\xE7\xE3o Supabase ausente no servidor." });
  const headers = key.startsWith("sb_secret_") ? { apikey: key } : { apikey: key, Authorization: "Bearer " + key };
  const signal = AbortSignal.timeout(5e4);
  try {
    let aggregate = function(start, end) {
      const subset = relevant.filter((row) => row.appointment_date >= start && row.appointment_date <= end);
      let minutes = 0;
      const people = /* @__PURE__ */ new Map(), byTicket = /* @__PURE__ */ new Map(), dates = /* @__PURE__ */ new Map(), daily = /* @__PURE__ */ new Map();
      for (const row of subset) {
        const m = Math.max(0, Number(row.duration_minutes) || 0), person = name(row.collaborator_name) || "N\xE3o informado";
        const id = String(row.ticket_id), day = String(row.appointment_date);
        minutes += m;
        const p = people.get(person) || { name: person, minutes: 0, appointments: 0, tickets: /* @__PURE__ */ new Set() };
        p.minutes += m;
        p.appointments++;
        p.tickets.add(id);
        people.set(person, p);
        const t = byTicket.get(id) || { id, minutes: 0, appointments: 0, collaborators: /* @__PURE__ */ new Set() };
        t.minutes += m;
        t.appointments++;
        t.collaborators.add(person);
        byTicket.set(id, t);
        const d = daily.get(day + "|" + person) || { date: day, person, minutes: 0 };
        d.minutes += m;
        daily.set(day + "|" + person, d);
        dates.set(day, (dates.get(day) || 0) + 1);
      }
      let workdays = 0;
      for (let d = start; d <= end; d = addDays(d, 1)) {
        const w = (/* @__PURE__ */ new Date(d + "T12:00:00Z")).getUTCDay();
        if (w > 0 && w < 6) workdays++;
      }
      const peopleRows = [...people.values()].map((p) => ({ ...p, tickets: p.tickets.size })).sort((a, b) => b.minutes - a.minutes);
      const tasks = [...byTicket.values()].map((t) => ({
        ...t,
        collaborators: [...t.collaborators].join(", "),
        subject: details.get(t.id)?.payload?.subject || "Sem assunto",
        category: details.get(t.id)?.payload?.category || "Geral",
        status: details.get(t.id)?.payload?.status || "\u2014"
      })).sort((a, b) => b.minutes - a.minutes);
      const dailyRows = [...daily.values()].sort((a, b) => b.date.localeCompare(a.date) || b.minutes - a.minutes).slice(0, 150).map((d) => {
        const w = (/* @__PURE__ */ new Date(d.date + "T12:00:00Z")).getUTCDay(), workday = w > 0 && w < 6, referenceMinutes = workday ? 480 : 0, minimumMinutes = workday ? 384 : 0;
        return {
          ...d,
          workday,
          referenceMinutes,
          minimumMinutes,
          percent: referenceMinutes ? Math.round(d.minutes / referenceMinutes * 100) : null,
          minimumGap: workday ? Math.max(0, minimumMinutes - d.minutes) : null,
          journeyGap: workday ? Math.max(0, referenceMinutes - d.minutes) : null,
          extraMinutes: workday ? Math.max(0, d.minutes - referenceMinutes) : null,
          status: !workday ? "Dia n\xE3o \xFAtil" : d.minutes < minimumMinutes ? "Abaixo do m\xEDnimo" : d.minutes < referenceMinutes ? "Dentro do m\xEDnimo" : "Jornada atingida"
        };
      });
      return {
        minutes,
        appointments: subset.length,
        tickets: byTicket.size,
        people: people.size,
        workingDays: workdays,
        minutesPerWorkday: workdays ? Math.round(minutes / workdays) : 0,
        peopleRows,
        tasks,
        dailyRows,
        dates
      };
    };
    __name(aggregate, "aggregate");
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal,
      redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sess\xE3o inv\xE1lida ou expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usu\xE1rio inv\xE1lido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "N\xE3o foi poss\xEDvel validar seu perfil" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(
      (row) => String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Somente administradores podem consultar os indicadores consolidados" });
    const zone = "America/Sao_Paulo";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
    const addDays = /* @__PURE__ */ __name((date, count) => new Date(Date.parse(date + "T12:00:00Z") + count * 864e5).toISOString().slice(0, 10), "addDays");
    const from = today.slice(0, 7) + "-01", previousTo = addDays(from, -1), previousFrom = previousTo.slice(0, 7) + "-01";
    const norm = /* @__PURE__ */ __name((value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(), "norm");
    const name = /* @__PURE__ */ __name((value) => typeof value === "string" ? value : String(value?.businessName || value?.name || ""), "name");
    const isClosed = /* @__PURE__ */ __name((value) => /fechad|concluid|resolvid|encerrad|cancelad|finalizad/.test(norm(value)), "isClosed");
    const days = /* @__PURE__ */ __name((a, b) => Math.max(0, Math.floor((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5)), "days");
    const dateOnly = /* @__PURE__ */ __name((value) => String(value || "").slice(0, 10), "dateOnly");
    async function readAll(table, columns, filters = {}) {
      const all = [];
      for (let offset = 0; offset < 2e4; offset += 1e3) {
        const url = new URL(config.url + "/rest/v1/" + table);
        url.search = new URLSearchParams({ select: columns, order: table === "audit_direct_tickets" ? "ticket_id.asc" : table === "audit_direct_appointments" ? "appointment_key.asc" : "job_name.asc", limit: "1000", offset: String(offset), ...filters });
        const response = await fetch(url, { headers, signal, redirect: "error" });
        if (!response.ok) {
          console.warn("[audit-production-metrics]", JSON.stringify({ table, status: response.status }));
          throw new Error("Consulta dos indicadores indispon\xEDvel");
        }
        const page = await response.json();
        if (!Array.isArray(page)) throw new Error("Resposta inv\xE1lida dos indicadores");
        all.push(...page);
        if (page.length < 1e3) return all;
      }
      throw new Error("Limite de leitura atingido; reduza a janela do relat\xF3rio");
    }
    __name(readAll, "readAll");
    const [tickets, appointments, sync] = await Promise.all([
      readAll("audit_direct_tickets", "ticket_id,payload,created_at_source,closed_at_source,last_update_source", { "payload->>ownerTeam": "eq.Produ\xE7\xE3o - CPO" }),
      readAll("audit_direct_appointments", "appointment_key,ticket_id,collaborator_name,sector,activity,appointment_date,duration_minutes"),
      readAll("audit_recent_reconcile_state", "completed,last_error,last_success_at,period_start,period_end", { job_name: "eq.movidesk_recent_reconcile" })
    ]);
    const known = new Map(tickets.map((ticket) => [String(ticket.ticket_id), ticket]));
    const relevant = appointments.filter((row) => /\bproducao\b|\bcpo\b/.test(norm(row.sector)) || known.has(String(row.ticket_id)));
    const appByTicket = /* @__PURE__ */ new Map();
    for (const row of relevant) {
      const id = String(row.ticket_id), item = appByTicket.get(id) || { minutes: 0, entries: 0, last: "" };
      item.minutes += Math.max(0, Number(row.duration_minutes) || 0);
      item.entries++;
      if (row.appointment_date > item.last) item.last = row.appointment_date;
      appByTicket.set(id, item);
    }
    const details = new Map(known);
    const productionTickets = tickets.map((ticket) => {
      const p = ticket.payload || {}, id = String(ticket.ticket_id), created = dateOnly(ticket.created_at_source || p.createdDate);
      const updated = dateOnly(ticket.last_update_source || p.lastUpdate) || created;
      const client = Array.isArray(p.clients) ? p.clients[0] : null;
      return {
        id,
        subject: String(p.subject || "Sem assunto"),
        category: String(p.category || p.serviceFirstLevel || "Geral"),
        client: name(client?.organization) || name(client) || "N\xE3o informado",
        owner: name(p.owner) || "N\xE3o atribu\xEDdo",
        status: String(p.status || "\u2014"),
        created,
        updated,
        sla: dateOnly(p.slaSolutionDate || p.dueDate || p.forecastDate || p.expectedDate),
        closed: isClosed(p.status) || Boolean(ticket.closed_at_source),
        history: appByTicket.get(id)
      };
    });
    const current = aggregate(from, today), previous = aggregate(previousFrom, previousTo);
    const open = productionTickets.filter((t) => !t.closed), overdue = open.filter((t) => t.sla && t.sla < today);
    const stalled = open.filter((t) => t.updated && days(t.updated, today) >= 7), old = open.filter((t) => t.created && days(t.created, today) >= 90);
    const withoutForecast = open.filter((t) => t.created && days(t.created, today) >= 30 && !t.sla);
    const withoutAppointment = open.filter((t) => !t.history?.last || days(t.history.last, today) >= 30);
    const alert = /* @__PURE__ */ __name((t) => ({
      id: t.id,
      subject: t.subject,
      client: t.client,
      owner: t.owner,
      status: t.status,
      sla: t.sla,
      ageDays: days(t.updated || t.created, today),
      daysWithoutAction: days(t.updated || t.created, today)
    }), "alert");
    const legacy = /* @__PURE__ */ __name((t) => ({
      ...alert(t),
      ageDays: days(t.created, today),
      lastAppointment: t.history?.last || null,
      noAppointmentEver: !t.history?.last,
      daysWithoutAppointment: t.history?.last ? days(t.history.last, today) : null,
      withoutForecast: !t.sla
    }), "legacy");
    const projects = current.tasks.filter((t) => /projeto|melhoria|integrac|desenvolv/i.test(norm(t.subject + " " + t.category))).slice(0, 30);
    const weekdays = ["Domingo", "Segunda", "Ter\xE7a", "Quarta", "Quinta", "Sexta", "S\xE1bado"], weekdayStats = /* @__PURE__ */ new Map(), dayCounts = /* @__PURE__ */ new Map();
    for (const [date, count] of current.dates) {
      const w = (/* @__PURE__ */ new Date(date + "T12:00:00Z")).getUTCDay();
      weekdayStats.set(w, (weekdayStats.get(w) || 0) + count);
    }
    for (let d = from; d <= today; d = addDays(d, 1)) {
      const w = (/* @__PURE__ */ new Date(d + "T12:00:00Z")).getUTCDay();
      dayCounts.set(w, (dayCounts.get(w) || 0) + 1);
    }
    const syncRow = sync[0] || {};
    return json(200, {
      ok: true,
      from,
      to: today,
      previousFrom,
      previousTo,
      current: { ...current, dates: void 0 },
      previous: { ...previous, dates: void 0, dailyRows: void 0, tasks: void 0 },
      alertMetrics: { open: open.length, overdue: overdue.length, stalled: stalled.length, withoutSla: open.filter((t) => !t.sla).length },
      alerts: { overdue: overdue.slice(0, 35).map(alert), stalled: stalled.slice(0, 35).map(alert) },
      projects,
      gaps: [],
      hourly: [],
      weekdays: weekdays.map((weekday, i) => ({
        weekday,
        count: weekdayStats.get(i) || 0,
        days: dayCounts.get(i) || 0,
        average: dayCounts.get(i) ? Number(((weekdayStats.get(i) || 0) / dayCounts.get(i)).toFixed(1)) : 0
      })),
      dailyRows: current.dailyRows,
      legacyAlerts: {
        counts: { old90: old.length, withoutForecast30: withoutForecast.length, withoutAppointment30: withoutAppointment.length, withoutAction7: stalled.length },
        old: old.slice(0, 100).map(legacy),
        withoutForecast: withoutForecast.slice(0, 100).map(legacy),
        withoutAppointment: withoutAppointment.slice(0, 100).map(legacy),
        withoutAction: stalled.slice(0, 100).map(legacy)
      },
      partial: syncRow.completed !== true || Boolean(syncRow.last_error),
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      source: "Supabase \u2014 apontamentos e chamados consolidados",
      limitations: "Hor\xE1rios intradi\xE1rios n\xE3o dispon\xEDveis nas tabelas consolidadas; picos e intervalos n\xE3o s\xE3o inferidos."
    });
  } catch (error) {
    console.warn("[audit-production-metrics]", JSON.stringify({ failure: error?.name === "AbortError" ? "timeout" : "upstream" }));
    return json(502, { ok: false, error: "N\xE3o foi poss\xEDvel atualizar os indicadores da Produ\xE7\xE3o. Tente novamente." });
  }
}
__name(auditProductionMetrics, "auditProductionMetrics");
async function movideskReadProxy(request, env) {
  if (request.method !== "GET") return json(405, { error: "Método não permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { error: access.error });
  const managedToken = await getStoredIntegrationSecret(env, "movidesk");
  const token = String(managedToken || env.MOVIDESK_TOKEN || "").trim();
  if (!token) return json(503, { error: "Integração Movidesk não configurada no servidor." });
  const incoming = new URL(request.url).searchParams;
  const allowed = ["$select", "$expand", "$filter", "$orderby", "$top", "$skip"];
  const params = new URLSearchParams();
  for (const key of allowed) {
    const values = incoming.getAll(key);
    if (values.length > 1) return json(400, { error: "Parâmetro inválido: " + key });
    if (!values.length) continue;
    const value = values[0];
    if (value.length > 3e3) return json(400, { error: "Parâmetro muito longo: " + key });
    params.set(key, value);
  }
  const top = Number(params.get("$top") || 100), skip = Number(params.get("$skip") || 0);
  if (!Number.isInteger(top) || top < 1 || top > 100 || !Number.isInteger(skip) || skip < 0 || skip > 1e6) {
    return json(400, { error: "Paginação inválida" });
  }
  params.set("$top", String(top));
  params.set("$skip", String(skip));
  params.set("token", token);
  const url = "https://api.movidesk.com/public/v1/tickets?" + params.toString();
  try {
    const response = await fetch(url, { method: "GET", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30e3), redirect: "manual" });
    if (!response.ok) {
      console.warn("[movidesk-proxy]", JSON.stringify({ upstreamStatus: response.status }));
      if (response.status === 429) return json(429, { error: "Limite de requisições do Movidesk atingido", source: "movidesk", retryable: true });
      if (response.status === 401 || response.status === 403) return json(502, { error: "Movidesk recusou as credenciais configuradas no servidor", source: "movidesk" });
      return json(502, { error: "Falha na consulta Movidesk", source: "movidesk" });
    }
    let data;
    try { data = await response.json(); }
    catch { return json(502, { error: "Movidesk retornou JSON inválido ou incompleto", source: "movidesk", retryable: true }); }
    if (!Array.isArray(data)) return json(502, { error: "Resposta inesperada da API Movidesk", source: "movidesk" });
    return new Response(JSON.stringify(data), { status: 200, headers: JSON_HEADERS });
  } catch (error) {
    const safeLabel = value => typeof value === "string" && /^[A-Za-z0-9_.-]{1,48}$/.test(value) ? value : null;
    const classifyMessage = value => {
      const message = typeof value === "string" ? value : "";
      if (/getaddrinfo|dns|name resolution|ENOTFOUND|EAI_AGAIN/i.test(message)) return "dns_lookup";
      if (/tls|certificate|cert_|ssl|handshake/i.test(message)) return "tls_handshake";
      if (/ECONNREFUSED|connection refused/i.test(message)) return "connection_refused";
      if (/ECONNRESET|socket hang up|connection reset/i.test(message)) return "connection_reset";
      if (/timeout|timed out|ETIMEDOUT/i.test(message)) return "timeout";
      if (/fetch failed/i.test(message)) return "fetch_failed";
      if (/blocked|disallowed|forbidden/i.test(message)) return "blocked_or_policy";
      return message ? "other_error" : "no_message";
    };
    const chain = [];
    const seen = new Set();
    let current = error;
    for (let depth = 0; current && depth < 3 && !seen.has(current); depth++) {
      seen.add(current);
      let keys = [];
      try { keys = Object.getOwnPropertyNames(current).filter(key => /^[A-Za-z0-9_]{1,32}$/.test(key)).slice(0, 12); } catch {}
      const raw = current?.code;
      const code = typeof raw === "string" && /^[A-Z0-9_-]{1,48}$/i.test(raw) ? raw : null;
      chain.push({ depth, name: safeLabel(current?.name) || (depth === 0 ? "Error" : "Unknown"), code, messageClass: classifyMessage(current?.message), propertyNames: keys });
      current = current?.cause;
    }
    const cause = error?.cause || null;
    const rawCode = cause?.code || error?.code || "";
    const errorCode = typeof rawCode === "string" && /^[A-Z0-9_-]{1,40}$/i.test(rawCode) ? rawCode : "";
    const name = typeof error?.name === "string" ? error.name : "Error";
    const codes = chain.map(item => item.code).filter(Boolean);
    const failure = name === "TimeoutError" || name === "AbortError" || codes.includes("ETIMEDOUT") ? "timeout"
      : codes.some(code => ["ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH"].includes(code)) ? "dns"
      : codes.some(code => ["CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"].includes(code)) ? "tls"
      : codes.some(code => ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE"].includes(code)) ? "connection"
      : "network";
    const safeName = safeLabel(name) || "Error";
    const diagnostic = { category: failure, errorName: safeName, errorCode: errorCode || null, causeChain: chain };
    console.warn("[movidesk-proxy]", JSON.stringify({ failure, diagnostic }));
    return json(502, { error: "Falha de comunicação com a API Movidesk", source: "movidesk", retryable: true, diagnostic });
  }
}
__name(movideskReadProxy, "movideskReadProxy");
async function emailDeliveryControlProxy(request, env) {
  if (request.method !== "POST") return json(405, { ok: false, error: "M\xE9todo n\xE3o permitido" });
  const authorization = request.headers.get("Authorization") || "";
  if (!/^Bearer [A-Za-z0-9._-]{1,16000}$/.test(authorization)) return json(401, { ok: false, error: "Sess\xE3o expirada. Entre novamente." });
  let config;
  try {
    config = publicConfig(env);
  } catch {
    return json(503, { ok: false, error: "Supabase indispon\xEDvel" });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || body.action !== "email_delivery_control") return json(400, { ok: false, error: "A\xE7\xE3o n\xE3o permitida" });
  try {
    const upstream = await fetch(config.url + "/functions/v1/audit-email-dispatch", {
      method: "POST",
      headers: { apikey: config.key, Authorization: authorization, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2e4)
    });
    const responseBody = await upstream.text();
    return new Response(responseBody, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (error) {
    console.warn("[email-delivery-proxy]", JSON.stringify({ failure: error?.name || "network" }));
    return json(503, { ok: false, error: "Servi\xE7o de controle de e-mails indispon\xEDvel" });
  }
}
__name(emailDeliveryControlProxy, "emailDeliveryControlProxy");
async function invokeNodeHandler(handler, request, internalHeaders = {}, runtimeEnv = {}) {
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams.entries());
  const headers = Object.fromEntries([...request.headers.entries()].map(([key, value]) => [key.toLowerCase(), value]));
  delete headers["x-arquem-zenvia-token"];
  delete headers["x-arquem-movidesk-token"];
  Object.assign(headers, internalHeaders);
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const raw = await request.text();
    if (raw) {
      try { body = JSON.parse(raw); } catch { body = raw; }
    }
  }
  const req = { method: request.method, query, headers, body };
  let status = 200;
  let response = null;
  const responseHeaders = new Headers();
  const res = {
    setHeader(name, value) { responseHeaders.set(name, String(value)); return this; },
    status(code) { status = code; return this; },
    json(data) {
      responseHeaders.set("Content-Type", "application/json; charset=utf-8");
      response = new Response(JSON.stringify(data), { status, headers: responseHeaders });
      return response;
    },
    end() {
      response = new Response(null, { status, headers: responseHeaders });
      return response;
    }
  };
  const returned = await handler(req, res, runtimeEnv);
  if (returned instanceof Response) return returned;
  return response || json(500, { ok: false, error: "Resposta inválida do adaptador de compatibilidade." });
}
__name(invokeNodeHandler, "invokeNodeHandler");
async function routeApi(request, env, pathname) {
  if (pathname === "/api/ticket-manager") {
    const url = new URL(request.url);
    const monitoria = url.searchParams.get("monitoria");
    const kind = url.searchParams.get("kind");
    if (monitoria === "reviews" && kind === "alerts") {
      return monitoriaAlerts(request, env);
    }
    if (monitoria === "reviews") {
      return invokeNodeHandler(monitoriaReviewsHandler, request, {}, env);
    }
    if (monitoria === "candidates") {
      return invokeNodeHandler(monitoriaCandidatesHandler, request, {}, env);
    }
    if (monitoria === "movidesk") {
      return invokeNodeHandler(monitoriaMovideskHandler, request, {}, env);
    }
    if (monitoria === "zenvia") {
      return invokeNodeHandler(monitoriaZenviaHandler, request, {}, env);
    }
    return ticketManagerSync(request, env);
  }
  if (pathname === "/api/audit-ticket-lookup") return ticketLookup(request, env);
  if (pathname === "/api/admin/integrations") return integrationSettingsHandler(request, env, verifyAccess);
  if (pathname === "/api/audit-ticket-inspection") return invokeNodeHandler(auditTicketInspectionHandler, request);
  if (pathname === "/api/email-delivery-control") return emailDeliveryControlProxy(request, env);
  if (pathname === "/api/audit-direct-comparisons") return auditDirectComparisons(request, env);
  if (pathname === "/api/audit-forecast-variances") return auditForecastVariances(request, env);
  if (pathname === "/api/audit-production-metrics") return invokeNodeHandler(auditProductionMetricsHandler, request);
  if (pathname === "/api/movidesk") return movideskReadProxy(request, env);
  if (pathname === "/api/voice-reconciliation") {
    const voiceAccess = await verifyAccess(request, env);
    if (voiceAccess.status !== 200) return json(voiceAccess.status, { ok: false, error: voiceAccess.error });
    const [zenviaToken, movideskToken] = await Promise.all([
      getStoredIntegrationSecret(env, "zenvia_voice"),
      getStoredIntegrationSecret(env, "movidesk")
    ]);
    const internalHeaders = {};
    if (zenviaToken) internalHeaders["x-arquem-zenvia-token"] = zenviaToken;
    if (movideskToken) internalHeaders["x-arquem-movidesk-token"] = movideskToken;
    return invokeNodeHandler(voiceReconciliationHandler, request, internalHeaders);
  }
  if (pathname === "/api/public-config") {
    if (request.method !== "GET") return json(405, { error: "M\xE9todo n\xE3o permitido" });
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
      return new Response(JSON.stringify({ error: "M\xE9todo n\xE3o permitido." }), {
        status: 405,
        headers: { ...JSON_HEADERS, Allow: "GET, POST" }
      });
    }
    const result = await verifyAccess(request, env);
    return json(result.status, result.status === 200 ? { authenticated: true, email: result.email } : { authenticated: false, error: result.error });
  }
  if (pathname === "/api/audit-production-flow") return invokeNodeHandler(auditProductionFlowHandler, request);
  return json(501, { ok: false, error: "Esta rota ainda n\xE3o foi migrada para o runtime Cloudflare de homologa\xE7\xE3o." });
}
__name(routeApi, "routeApi");
async function normalizeLoginApiResponse(response) {
  const raw = await response.text().catch(() => "");
  let payload = null;
  try {
    payload = raw ? JSON.parse(raw) : null;
  } catch {
    payload = null;
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json(502, { error: "A API de autenticação retornou uma resposta vazia ou inválida." });
  }
  return new Response(JSON.stringify(payload), { status: response.status, headers: JSON_HEADERS });
}
__name(normalizeLoginApiResponse, "normalizeLoginApiResponse");
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        const response = await routeApi(request, env, url.pathname);
        if (url.pathname === "/api/public-config" || url.pathname === "/api/auth") {
          return normalizeLoginApiResponse(response);
        }
        return response;
      } catch (error) {
        console.error("[api-runtime]", JSON.stringify({
          path: url.pathname,
          failure: error?.name || "upstream"
        }));
        return json(500, { error: "A API do sistema está temporariamente indisponível. Tente novamente." });
      }
    }
    if (!env.ASSETS) return new Response("Assets binding n\xE3o configurado.", { status: 503 });
    // Compatibilidade para versões cujo bundle estático ainda contém a antiga orientação manual.
    if (url.pathname === "/monitoria-selection.js" && request.method === "GET") {
      const asset = await env.ASSETS.fetch(request);
      if (!asset.ok) return asset;
      // Rebuild the response after reading its body: returning the consumed
      // Response throws "Body is unusable" and turns this static route into 500.
      const source = await asset.text();
      const outdatedHint = ". Abra Configurações de ramais para confirmar o vínculo.";
      const normalizedSource = source.includes(outdatedHint)
        ? source.replaceAll(outdatedHint, ".")
        : source;
      const headers = new Headers(asset.headers);
      headers.delete("content-length");
      headers.delete("content-encoding");
      headers.delete("etag");
      headers.set("Cache-Control", "no-store");
      headers.set("Content-Type", "application/javascript; charset=utf-8");
      return new Response(normalizedSource, {
        status: asset.status,
        statusText: asset.statusText,
        headers
      });
    }
    if ((url.pathname === "/" || url.pathname === "/index.html") && request.method === "GET") {
      return new Response(adminIndexHtml, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }
    return env.ASSETS.fetch(request);
  }
};
export {
  worker_default as default,
  publicConfig,
  routeApi,
  verifyAccess
};
