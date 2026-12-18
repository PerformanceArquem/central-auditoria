import integrationSettingsHandler, { getStoredIntegrationSecret } from "./integration-settings.mjs";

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
  let diagnosticStage = "auth";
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
    if (!alertsResponse.ok) return json(503, { ok: false, error: "Não foi possível carregar os alertas de monitoria" });
    const alerts = await alertsResponse.json();
    if (!Array.isArray(alerts)) return json(502, { ok: false, error: "Resposta inválida do serviço de monitoria" });
    const chatIds = [...new Set(alerts.map(alert => {
      const review = Array.isArray(alert.audit_monitoria_reviews) ? alert.audit_monitoria_reviews[0] : alert.audit_monitoria_reviews;
      return review?.channel === "chat" && /^\d{1,12}$/.test(String(review.source_id || "")) ? String(review.source_id) : null;
    }).filter(Boolean))];
    let excludedTicketIds = new Set();
    if (chatIds.length) {
      diagnosticStage = "audit_direct_tickets_deleted_check";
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
      excludedTicketIds = new Set(tickets.filter(ticket => ticket?.payload?.isDeleted === true).map(ticket => String(ticket.ticket_id)));

      diagnosticStage = "audit_reporting_excluded_ticket_ids_check";
      const exclusionsUrl = new URL(config.url + "/rest/v1/audit_reporting_excluded_ticket_ids");
      exclusionsUrl.search = new URLSearchParams({
        select: "ticket_id",
        ticket_id: "in.(" + chatIds.join(",") + ")",
        limit: String(Math.min(chatIds.length, 150))
      });
      const exclusionsResponse = await fetch(exclusionsUrl, { headers: serviceHeaders, signal, redirect: "follow" });
      if (!exclusionsResponse.ok) return json(503, { ok: false, error: "Não foi possível validar a lista de exclusões" });
      const exclusions = await exclusionsResponse.json();
      if (!Array.isArray(exclusions)) return json(502, { ok: false, error: "Resposta inválida na lista de exclusões" });
      for (const item of exclusions) {
        const id = String(item?.ticket_id || "").trim();
        if (id) excludedTicketIds.add(id);
      }
    }
    const activeAlerts = alerts.filter(alert => {
      const review = Array.isArray(alert.audit_monitoria_reviews) ? alert.audit_monitoria_reviews[0] : alert.audit_monitoria_reviews;
      return !(review?.channel === "chat" && excludedTicketIds.has(String(review.source_id)));
    });
    return json(200, { ok: true, alerts: activeAlerts, excludedDeleted: alerts.length - activeAlerts.length, mode: "polling", intervalSeconds: 15 });
  } catch (error) {
    console.warn("[monitoria-alerts]", JSON.stringify({ stage: diagnosticStage, failure: error?.name || "upstream" }));
    return json(503, { ok: false, error: "Não foi possível obter os alertas de monitoria", stage: diagnosticStage });
  }
}

async function monitoriaCandidatesPeople(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const bearer = /^Bearer ([A-Za-z0-9._-]{1,16000})$/.exec(request.headers.get("Authorization") || "");
  if (!bearer) return json(401, { ok: false, error: "Autenticação obrigatória" });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { ok: false, error: "Supabase indisponível" }); }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Serviço de monitoria não configurado" });
  const serviceHeaders = serviceKey.startsWith("sb_secret_")
    ? { apikey: serviceKey, Accept: "application/json" }
    : { apikey: serviceKey, Authorization: "Bearer " + serviceKey, Accept: "application/json" };
  const signal = AbortSignal.timeout(12000);
  let stage = "auth";
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + bearer[1] },
      signal, redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sessão inválida" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usuário inválido" });
    stage = "audit_users";
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "Falha ao validar permissão" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(row => row.is_active === true && String(row.role).toLowerCase() === "admin")) {
      return json(403, { ok: false, error: "Acesso restrito à Qualidade autorizada" });
    }

    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const names = new Set();
    let partial = false;
    for (let page = 0; page < 10; page++) {
      stage = "audit_direct_appointments";
      const url = new URL(config.url + "/rest/v1/audit_direct_appointments");
      url.search = new URLSearchParams({
        select: "collaborator_name",
        sector: "eq.Suporte",
        appointment_date: "gte." + since,
        order: "collaborator_name.asc",
        limit: "1000",
        offset: String(page * 1000)
      });
      const response = await fetch(url, { headers: serviceHeaders, signal, redirect: "error" });
      if (!response.ok) return json(503, { ok: false, error: "Cadastro de colaboradores indisponível" });
      const rows = await response.json();
      if (!Array.isArray(rows)) return json(502, { ok: false, error: "Resposta inválida do cadastro de colaboradores" });
      for (const row of rows) {
        const name = String(row?.collaborator_name || "").trim().slice(0, 160);
        if (name) names.add(name);
      }
      if (rows.length < 1000) break;
      if (page === 9) partial = true;
    }
    return json(200, {
      ok: true,
      people: [...names].sort((a, b) => a.localeCompare(b, "pt-BR")).map(name => ({ name })),
      partial,
      source: "support_recent_appointments"
    });
  } catch (error) {
    console.warn("[monitoria-candidates-people]", JSON.stringify({
      stage,
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(503, { ok: false, error: "Não foi possível carregar os colaboradores do Suporte" });
  }
}

async function ticketManagerSync(request, env) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || '';
  if (!['GET','POST'].includes(request.method)) return json(405, { error: 'Método não permitido' });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { error: access.error });
  let config;
  try { config = publicConfig(env); } catch (error) { return json(503, { error: error.message }); }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!key) return json(503, { error: 'Serviço administrativo não configurado' });
  const headers = key.startsWith('sb_secret_') ? { apikey: key, Accept: 'application/json' } : { apikey: key, Authorization: 'Bearer ' + key, Accept: 'application/json' };
  const db = async (path, method='GET', body=null, prefer='') => {
    const h = { ...headers };
    if (body !== null) h['Content-Type'] = 'application/json';
    if (prefer) h.Prefer = prefer;
    const serialized = body === null ? undefined : JSON.stringify(body);
    if (serialized !== undefined && new TextEncoder().encode(serialized).length > (path.startsWith('tm_state') ? 1000000 : 250000)) throw Object.assign(new Error('Dados excedem o limite seguro de transferência; cache local preservado'), { status: 413 });
    const response = await fetch(config.url + '/rest/v1/' + path, { method, headers: h, body: serialized, signal: AbortSignal.timeout(25000) });
    const raw = await response.text();
    let data = null; try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!response.ok) {
      console.warn('[ticket-manager]', JSON.stringify({ action, upstreamStatus: response.status, upstreamCode: /^[A-Z0-9_]{1,16}$/.test(data?.code || '') ? data.code : null }));
      throw new Error('Falha ao acessar os dados compartilhados (HTTP ' + response.status + ')');
    }
    return data;
  };
  try {
    if (request.method === 'GET' && action === 'loadState') {
      const rows = await db('tm_state?select=state,updated_at&id=eq.shared&limit=1');
      return json(200, { state: rows?.[0]?.state || {}, updated_at: rows?.[0]?.updated_at || null });
    }
    if (request.method === 'GET' && action === 'loadTickets') {
      const offset = Math.max(0, Math.min(1000000, Number.parseInt(url.searchParams.get('offset'), 10) || 0));
      const limit = Math.max(1, Math.min(150, Number.parseInt(url.searchParams.get('limit'), 10) || 150));
      const rows = await db('tm_tickets?select=data&order=id.asc&offset=' + offset + '&limit=' + limit);
      return json(200, { tickets: Array.isArray(rows) ? rows.map(x => x.data) : [] });
    }
    if (request.method === 'GET' && action === 'changes') {
      const since = url.searchParams.get('since') || '1970-01-01T00:00:00.000Z';
      if (!Number.isFinite(Date.parse(since))) return json(400, { error: 'Data since inválida' });
      const stamp = encodeURIComponent(new Date(since).toISOString());
      const rows = await db('tm_tickets?select=data&updated_at=gt.' + stamp + '&order=updated_at.asc&limit=1000');
      return json(200, { tickets: Array.isArray(rows) ? rows.map(x => x.data) : [] });
    }
    if (request.method === 'POST' && !['upsertTickets','saveState'].includes(action)) return json(400, { error: 'Ação não reconhecida ou método incorreto' });
    if (request.method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'Envie um objeto JSON válido' });
      if (action === 'upsertTickets') {
        if (!Array.isArray(body.tickets) || !body.tickets.length || body.tickets.length > 5) return json(400, { error: 'Envie de 1 a 5 chamados por lote' });
        const tickets = [];
        for (const ticket of body.tickets) {
          const id = String(ticket?.id ?? '').trim();
          if (!id || id.length > 100 || !ticket || typeof ticket !== 'object' || Array.isArray(ticket)) return json(400, { error: 'Ticket inválido' });
          tickets.push({ id, data: ticket, updated_at: new Date().toISOString() });
        }
        await db('tm_tickets?on_conflict=id', 'POST', tickets, 'resolution=merge-duplicates,return=minimal');
        return json(200, { ok: true, count: tickets.length });
      }
      if (action === 'saveState') {
        if (!body.state || typeof body.state !== 'object' || Array.isArray(body.state)) return json(400, { error: 'Configurações inválidas' });
        const safe = {};
        for (const [name, value] of Object.entries(body.state)) if (/^md_[a-z0-9_]+$/i.test(name) && !/token|key|secret|password|senha/i.test(name) && typeof value === 'string') safe[name] = value;
        await db('tm_state?on_conflict=id', 'POST', [{ id: 'shared', state: safe, updated_at: new Date().toISOString() }], 'resolution=merge-duplicates,return=minimal');
        return json(200, { ok: true });
      }
    }
    return json(400, { error: 'Ação não reconhecida ou método incorreto' });
  } catch (error) {
    console.warn('[ticket-manager]', JSON.stringify({ action, failure: error?.name || 'upstream', status: error?.status || null }));
    return json(error?.status === 413 ? 413 : 502, { error: error?.status === 413 ? error.message : 'Falha ao acessar os dados compartilhados' });
  }
}

async function auditDirectComparisons(request, env) {
  if (request.method !== 'GET') return json(405, { error: 'Método não permitido.' });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { error: access.error });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { error: 'Supabase indisponível' }); }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!key) return json(503, { error: 'Configuração Supabase ausente no servidor.' });
  const headers = key.startsWith('sb_secret_') ? { apikey: key } : { apikey: key, Authorization: 'Bearer ' + key };
  const signal = AbortSignal.timeout(50000);
  const fetchRows = async (table, columns) => {
    const found = [];
    for (let offset = 0; offset < 100000; offset += 1000) {
      const query = new URL(config.url + '/rest/v1/' + table);
      query.search = new URLSearchParams({ select: columns, limit: '1000', offset: String(offset) });
      const response = await fetch(query, { headers, signal });
      if (!response.ok) throw Object.assign(new Error('Consulta indisponível'), { stage: table, status: response.status });
      const batch = await response.json();
      if (!Array.isArray(batch)) throw Object.assign(new Error('Resposta inválida'), { stage: table });
      found.push(...batch);
      if (batch.length < 1000) return { rows: found, truncated: false };
    }
    return { rows: found, truncated: true };
  };
  try {
    const auth = await fetch(config.url + '/auth/v1/user', { headers: { apikey: config.key, Authorization: request.headers.get('Authorization') || '' }, signal });
    if (!auth.ok) return json(401, { error: 'Sessão inválida ou expirada.' });
    const user = await auth.json();
    const aclUrl = new URL(config.url + '/rest/v1/audit_users');
    aclUrl.search = new URLSearchParams({ select: 'role,is_active', user_id: 'eq.' + user.id, limit: '1' });
    const acl = await fetch(aclUrl, { headers, signal });
    if (!acl.ok) return json(503, { error: 'Não foi possível verificar o perfil administrativo.' });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(row => String(row.role).toLowerCase() === 'admin' && row.is_active !== false)) return json(403, { error: 'A visualização consolidada requer perfil administrador.' });
    const [appointments, tickets] = await Promise.all([
      fetchRows('audit_direct_appointments', 'appointment_date,ticket_id,duration_minutes'),
      fetchRows('audit_direct_tickets', 'ticket_id,created_at_source')
    ]);
    const brazilDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
    const monthly = new Map(), annual = new Map();
    const bucket = (map, key, year, month) => {
      if (!map.has(key)) map.set(key, { year, ...(month === undefined ? {} : { month }), minutes: 0, entries: 0, opened: 0, ticketIds: new Set() });
      return map.get(key);
    };
    for (const item of appointments.rows) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.appointment_date || '');
      if (!match) continue;
      const year = Number(match[1]), month = Number(match[2]), minutes = Number(item.duration_minutes) || 0, id = String(item.ticket_id || '').trim();
      for (const row of [bucket(monthly, year + '-' + month, year, month), bucket(annual, String(year), year)]) { row.minutes += minutes; row.entries += 1; if (id) row.ticketIds.add(id); }
    }
    for (const item of tickets.rows) {
      if (!item.created_at_source) continue;
      const date = new Date(item.created_at_source);
      if (!Number.isFinite(date.getTime())) continue;
      const parts = Object.fromEntries(brazilDate.formatToParts(date).map(part => [part.type, part.value]));
      const year = Number(parts.year), month = Number(parts.month);
      bucket(monthly, year + '-' + month, year, month).opened += 1;
      bucket(annual, String(year), year).opened += 1;
    }
    const normalize = map => [...map.values()].map(({ ticketIds, ...row }) => ({ ...row, tickets: ticketIds.size })).sort((a,b) => a.year-b.year || (a.month||0)-(b.month||0));
    const stateUrl = new URL(config.url + '/rest/v1/audit_direct_sync_state');
    stateUrl.search = new URLSearchParams({ select: 'next_offset,processed_tickets,completed,last_error,updated_at', job_name: 'eq.movidesk_backfill', limit: '1' });
    const stateResponse = await fetch(stateUrl, { headers, signal });
    const states = stateResponse.ok ? await stateResponse.json() : [];
    return json(200, { ok: true, monthly: normalize(monthly), annual: normalize(annual), sync: Array.isArray(states) ? states[0] || null : null, totals: { appointments: appointments.rows.length, tickets: tickets.rows.length }, truncated: appointments.truncated || tickets.truncated, generatedAt: new Date().toISOString() });
  } catch (error) {
    console.warn('[audit-direct-comparisons]', JSON.stringify({ stage: error?.stage || 'aggregate', upstreamStatus: error?.status || null, failure: error?.name || 'error' }));
    return json(502, { error: error?.name === 'AbortError' || error?.name === 'TimeoutError' ? 'Consulta demorou demais. Tente novamente.' : 'Falha ao obter os comparativos.' });
  }
}

async function auditForecastVariances(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { ok: false, error: "Supabase indisponível" }); }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Configuração Supabase ausente no servidor." });
  const serviceHeaders = serviceKey.startsWith("sb_secret_")
    ? { apikey: serviceKey }
    : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const signal = AbortSignal.timeout(15000);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal, redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sessão expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usuário inválido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers: serviceHeaders, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "Não foi possível validar acesso" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(row =>
      String(row.role).toLowerCase() === "admin" && row.is_active !== false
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
      return json(502, { ok: false, error: "Falha ao consultar auditoria de previsões" });
    }
    const records = await response.json();
    if (!Array.isArray(records)) return json(502, { ok: false, error: "Resposta inesperada" });
    const ids = [...new Set(records.map(row => String(row.ticket_id || "").trim()).filter(id => /^\d{1,12}$/.test(id)))];
    const sourceById = new Map();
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
        return json(502, { ok: false, error: "Não foi possível validar a atualidade dos dados de origem" });
      }
      const sourceRows = await sourceResponse.json();
      if (!Array.isArray(sourceRows)) return json(502, { ok: false, error: "Resposta inválida na validação de atualidade" });
      for (const sourceRow of sourceRows) sourceById.set(String(sourceRow.ticket_id), sourceRow);
    }
    const now = Date.now();
    const items = records.map(row => {
      const sourceRow = sourceById.get(String(row.ticket_id)) || {};
      const syncedAt = sourceRow.source_synced_at || null;
      const sourceUpdatedAt = sourceRow.last_update_source || null;
      const syncedMs = syncedAt ? Date.parse(syncedAt) : NaN;
      const updatedMs = sourceUpdatedAt ? Date.parse(sourceUpdatedAt) : NaN;
      const reasons = [];
      if (!Number.isFinite(syncedMs)) reasons.push("Sincronização de origem não identificada");
      else if (now - syncedMs > 7 * 86400000) reasons.push("Última sincronização há mais de 7 dias");
      if (!Number.isFinite(updatedMs)) reasons.push("Atualização na origem não identificada");
      else if (now - updatedMs > 30 * 86400000) reasons.push("Última atualização na origem há mais de 30 dias");
      const freshness = reasons.some(reason => reason.includes("não identificada")) ? "indeterminada" : reasons.length ? "defasado" : "recente";
      return {
        id: String(row.ticket_id),
        subject: String(row.subject || ""),
        client: String(row.client_name || ""),
        sector: String(row.sector || ""),
        status: String(row.status || ""),
        pl: Number(row.estimated_hours),
        h: Number(row.actual_minutes) / 60,
        percentage: Number(row.variance_percent),
        src: "Histórico Movidesk: " + String(row.evidence || ""),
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
        recent: items.filter(item => item.freshness === "recente").length,
        stale: items.filter(item => item.freshness === "defasado").length,
        indeterminate: items.filter(item => item.freshness === "indeterminada").length
      },
      items
    });
  } catch (error) {
    console.warn("[audit-forecast-variances]", JSON.stringify({
      stage: "request",
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(502, { ok: false, error: "Auditoria indisponível. Tente novamente." });
  }
}

async function auditProductionTriage(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const params = new URL(request.url).searchParams;
  if (params.get("mode") !== "triage") {
    return json(501, { ok: false, error: "Indicadores consolidados da Produção ainda não foram migrados." });
  }
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { ok: false, error: "Supabase indisponível" }); }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key) return json(503, { ok: false, error: "Configuração Supabase ausente no servidor." });
  const headers = key.startsWith("sb_secret_") ? { apikey: key } : { apikey: key, Authorization: "Bearer " + key };
  const signal = AbortSignal.timeout(30000);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal, redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sessão expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usuário inválido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "Não foi possível validar acesso" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(row =>
      String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Consulta reservada a administradores" });

    const rows = [];
    const now = new Date();
    const instant = now.getTime();
    const norm = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const typeOf = subject => /^\s*(T[1-4])(?=\D|$)/i.exec(String(subject || ""))?.[1]?.toUpperCase() || null;
    const name = value => String(value?.businessName || value?.name || value?.organization?.businessName || value?.organization?.name || "").trim();
    const dateTime = value => {
      const raw = String(value || "");
      if (!raw) return NaN;
      return Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(raw) ? raw : raw + "Z");
    };
    for (let offset = 0; offset < 10000; offset += 500) {
      const url = new URL(config.url + "/rest/v1/audit_direct_tickets");
      url.search = new URLSearchParams({
        select: "ticket_id,payload,created_at_source,closed_at_source,source_synced_at",
        "payload->>ownerTeam": "eq.Inteligência",
        "payload->>serviceFirstLevel": "eq.Triagem",
        closed_at_source: "is.null",
        order: "ticket_id.asc",
        limit: "500",
        offset: String(offset)
      });
      const response = await fetch(url, { headers, signal, redirect: "error" });
      if (!response.ok) {
        console.warn("[audit-production-triage]", JSON.stringify({ stage: "tickets_query", upstreamStatus: response.status }));
        return json(502, { ok: false, error: "Consulta da fila de triagem indisponível" });
      }
      const batch = await response.json();
      if (!Array.isArray(batch)) return json(502, { ok: false, error: "Resposta inválida da triagem" });
      rows.push(...batch);
      if (batch.length < 500) {
        // Exclusões explícitas são uma regra de negócio independente do sinal payload.isDeleted.
        // Consultar em blocos pequenos evita URLs extensas e falha fechada se a lista não puder ser validada.
        const candidateIds = [...new Set(rows.map(ticket => String(ticket?.ticket_id || ticket?.payload?.id || "").trim()).filter(id => /^\d{1,12}$/.test(id)))];
        const explicitlyExcludedIds = new Set();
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
            return json(503, { ok: false, error: "Não foi possível validar as exclusões explícitas da triagem" });
          }
          const exclusions = await exclusionsResponse.json();
          if (!Array.isArray(exclusions)) return json(502, { ok: false, error: "Resposta inválida na lista de exclusões da triagem" });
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
          if (ticket.closed_at_source || payload.isDeleted === true || explicitlyExcludedIds.has(ticketId) ||
              /^(closed|resolved|canceled|cancelled)$/.test(baseStatus) ||
              /fechad|cancelad|concluid|resolvid|encerrad|finalizad/.test(status)) continue;
          const histories = Array.isArray(payload.ownerHistories) ? payload.ownerHistories : [];
          const last = histories.filter(item => norm(item?.ownerTeam) === "inteligencia")
            .map(item => dateTime(item.changedDate)).filter(Number.isFinite).sort((a,b) => b-a)[0];
          if (!Number.isFinite(last) || last > instant) continue;
          const opened = dateTime(ticket.created_at_source || payload.createdDate);
          const client = Array.isArray(payload.clients) ? payload.clients[0] : null;
          const synced = dateTime(ticket.source_synced_at);
          const id = String(ticket.ticket_id || payload.id || "");
          const queueDays = Math.floor((instant - last) / 86400000);
          if (!id || queueDays < 0) continue;
          items.push({
            id, type, subject, client: name(client) || "Não identificado",
            status: String(payload.status || "—"),
            queueSince: new Date(last).toISOString(), queueDays,
            opened: Number.isFinite(opened) ? new Date(opened).toISOString() : null,
            ageDays: Number.isFinite(opened) ? Math.floor((instant-opened)/86400000) : null,
            forecast: String(payload.slaSolutionDate || "").trim() || null,
            owner: name(payload.owner) || "Não atribuído",
            syncedAt: Number.isFinite(synced) ? new Date(synced).toISOString() : null,
            nextStep: "A validar com a Inteligência",
            url: "https://arquem.movidesk.com/Ticket/Edit/" + encodeURIComponent(id)
          });
        }
        items.sort((a,b) => b.queueDays-a.queueDays || Date.parse(a.queueSince)-Date.parse(b.queueSince) || Number(a.id)-Number(b.id));
        return json(200, {
          ok: true, generatedAt: now.toISOString(),
          source: "Supabase · Movidesk sincronizado",
          criteria: "T1–T4; serviço Triagem; equipe Inteligência; não encerrados",
          caveat: "T1–T4 não confirma transferência para Produção; validar encaminhamento.",
          queueBasis: "Última entrada na equipe Inteligência, via histórico de responsáveis.",
          total: items.length, items
        });
      }
    }
    return json(502, { ok: false, error: "Consulta excedeu limite seguro de registros" });
  } catch (error) {
    console.warn("[audit-production-triage]", JSON.stringify({
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(502, { ok: false, error: "Consulta da triagem indisponível. Tente novamente." });
  }
}

async function voiceReconciliationDirectory(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { ok: false, error: "Supabase indisponível" }); }
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const movideskToken = String(env.MOVIDESK_TOKEN || "").trim();
  if (!serviceKey) return json(503, { ok: false, error: "Configuração Supabase ausente no servidor." });
  if (!movideskToken) return json(503, { ok: false, error: "Cadastro Movidesk não configurado no servidor." });
  const headers = serviceKey.startsWith("sb_secret_") ? { apikey: serviceKey } : { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const signal = AbortSignal.timeout(30000);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal, redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sessão expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usuário inválido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "Não foi possível validar acesso" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(row =>
      String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Consulta reservada a administradores" });

    const people = new Map();
    for (let skip = 0; skip < 5000; skip += 100) {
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
        return json(502, { ok: false, error: "Cadastro Movidesk indisponível" });
      }
      const batch = await response.json();
      if (!Array.isArray(batch)) return json(502, { ok: false, error: "Cadastro Movidesk inválido" });
      for (const person of batch) {
        if (person.isActive === false || ![1, 3].includes(Number(person.profileType))) continue;
        const id = String(person.id || "").trim();
        const name = String(person.businessName || "").trim().slice(0, 140);
        if (!id || !name) continue;
        const teams = [...new Set((Array.isArray(person.teams) ? person.teams : [])
          .filter(value => typeof value === "string").map(value => value.trim()).filter(Boolean))];
        people.set(id, { id, name, teams });
      }
      if (batch.length < 100) {
        const employees = [...people.values()].sort((a,b) => a.name.localeCompare(b.name, "pt-BR"));
        const sectors = [...new Set(employees.flatMap(person => person.teams))]
          .sort((a,b) => a.localeCompare(b, "pt-BR"));
        return json(200, { ok: true, sectors, employees });
      }
    }
    return json(502, { ok: false, error: "Cadastro Movidesk excedeu paginação" });
  } catch (error) {
    console.warn("[voice-reconciliation-directory]", JSON.stringify({
      failure: error?.name === "AbortError" || error?.name === "TimeoutError" ? "timeout" : "upstream"
    }));
    return json(502, { ok: false, error: "Não foi possível carregar setores e funcionários do Movidesk." });
  }
}

async function voiceReconciliationPending(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const params = new URL(request.url).searchParams;
  const action = params.get("action") || "report";
  if (!["report","recording"].includes(action)) return json(400, { ok: false, error: "Ação de reconciliação inválida." });
  if (action === "recording") {
    const callId = String(params.get("callId") || "");
    if (!/^[1-9]\d{0,14}$/.test(callId)) return json(400, { ok: false, error: "Identificador de ligação inválido." });
  } else {
    const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      !Number.isNaN(Date.parse(value + "T12:00:00Z")) &&
      new Date(value + "T12:00:00Z").toISOString().slice(0,10) === value;
    const start = String(params.get("start") || ""), end = String(params.get("end") || "");
    if (!date(start) || !date(end) || end < start ||
      (Date.parse(end + "T12:00:00Z") - Date.parse(start + "T12:00:00Z")) / 86400000 > 30) {
      return json(400, { ok: false, error: "Selecione até 31 dias corridos válidos." });
    }
  }
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  if (env.ZENVIA_URA_SCOPE_CONFIRMED !== "true") {
    return json(503, { ok: false, error: "Aguardando homologação dos números DID exclusivos da URA." });
  }
  // A integração Zenvia completa ainda não foi portada para este Worker.
  // Falha fechada: não consulta a conta, não busca gravações e não revela URLs.
  return json(503, { ok: false, error: "Reconciliação de voz ainda não habilitada nesta homologação." });
}

async function auditProductionMetrics(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "Método não permitido" });
  const params = new URL(request.url).searchParams;
  if (params.get("mode") === "triage") return auditProductionTriage(request, env);
  if (params.get("mode") === "zenvia") {
    return json(503, { ok: false, error: "Indicadores Zenvia permanecem desativados até a homologação do escopo de DIDs." });
  }
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { ok: false, error: access.error });
  let config;
  try { config = publicConfig(env); } catch { return json(503, { ok: false, error: "Supabase indisponível" }); }
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key) return json(503, { ok: false, error: "Configuração Supabase ausente no servidor." });
  const headers = key.startsWith("sb_secret_") ? { apikey: key } : { apikey: key, Authorization: "Bearer " + key };
  const signal = AbortSignal.timeout(50000);
  try {
    const auth = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: request.headers.get("Authorization") || "" },
      signal, redirect: "error"
    });
    if (!auth.ok) return json(401, { ok: false, error: "Sessão inválida ou expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { ok: false, error: "Usuário inválido" });
    const aclUrl = new URL(config.url + "/rest/v1/audit_users");
    aclUrl.search = new URLSearchParams({ select: "role,is_active", user_id: "eq." + user.id, limit: "1" });
    const acl = await fetch(aclUrl, { headers, signal, redirect: "error" });
    if (!acl.ok) return json(503, { ok: false, error: "Não foi possível validar seu perfil" });
    const profiles = await acl.json();
    if (!Array.isArray(profiles) || !profiles.some(row =>
      String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { ok: false, error: "Somente administradores podem consultar os indicadores consolidados" });

    const zone = "America/Sao_Paulo";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const addDays = (date, count) => new Date(Date.parse(date + "T12:00:00Z") + count * 86400000).toISOString().slice(0,10);
    const from = today.slice(0,7) + "-01", previousTo = addDays(from,-1), previousFrom = previousTo.slice(0,7) + "-01";
    const norm = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
    const name = value => typeof value === "string" ? value : String(value?.businessName || value?.name || "");
    const isClosed = value => /fechad|concluid|resolvid|encerrad|cancelad|finalizad/.test(norm(value));
    const days = (a,b) => Math.max(0,Math.floor((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/86400000));
    const dateOnly = value => String(value || "").slice(0,10);
    async function readAll(table, columns, filters = {}) {
      const all = [];
      for (let offset=0; offset<20000; offset+=1000) {
        const url = new URL(config.url + "/rest/v1/" + table);
        url.search = new URLSearchParams({ select: columns, order: table === "audit_direct_tickets" ? "ticket_id.asc" : table === "audit_direct_appointments" ? "appointment_key.asc" : "job_name.asc", limit:"1000", offset:String(offset), ...filters });
        const response = await fetch(url,{headers,signal,redirect:"error"});
        if (!response.ok) {
          console.warn("[audit-production-metrics]",JSON.stringify({table,status:response.status}));
          throw new Error("Consulta dos indicadores indisponível");
        }
        const page = await response.json();
        if (!Array.isArray(page)) throw new Error("Resposta inválida dos indicadores");
        all.push(...page);
        if (page.length < 1000) return all;
      }
      throw new Error("Limite de leitura atingido; reduza a janela do relatório");
    }
    const [tickets,appointments,sync] = await Promise.all([
      readAll("audit_direct_tickets","ticket_id,payload,created_at_source,closed_at_source,last_update_source",{"payload->>ownerTeam":"eq.Produção - CPO"}),
      readAll("audit_direct_appointments","appointment_key,ticket_id,collaborator_name,sector,activity,appointment_date,duration_minutes"),
      readAll("audit_recent_reconcile_state","completed,last_error,last_success_at,period_start,period_end",{job_name:"eq.movidesk_recent_reconcile"})
    ]);
    const known = new Map(tickets.map(ticket=>[String(ticket.ticket_id),ticket]));
    const relevant = appointments.filter(row=>/\bproducao\b|\bcpo\b/.test(norm(row.sector))||known.has(String(row.ticket_id)));
    const appByTicket = new Map();
    for (const row of relevant) {
      const id=String(row.ticket_id), item=appByTicket.get(id)||{minutes:0,entries:0,last:""};
      item.minutes+=Math.max(0,Number(row.duration_minutes)||0); item.entries++;
      if (row.appointment_date>item.last) item.last=row.appointment_date;
      appByTicket.set(id,item);
    }
    const details = new Map(known);
    const productionTickets = tickets.map(ticket=>{
      const p=ticket.payload||{},id=String(ticket.ticket_id),created=dateOnly(ticket.created_at_source||p.createdDate);
      const updated=dateOnly(ticket.last_update_source||p.lastUpdate)||created;
      const client=Array.isArray(p.clients)?p.clients[0]:null;
      return {id,subject:String(p.subject||"Sem assunto"),category:String(p.category||p.serviceFirstLevel||"Geral"),
        client:name(client?.organization)||name(client)||"Não informado",owner:name(p.owner)||"Não atribuído",
        status:String(p.status||"—"),created,updated,sla:dateOnly(p.slaSolutionDate||p.dueDate||p.forecastDate||p.expectedDate),
        closed:isClosed(p.status)||Boolean(ticket.closed_at_source),history:appByTicket.get(id)};
    });
    function aggregate(start,end) {
      const subset=relevant.filter(row=>row.appointment_date>=start&&row.appointment_date<=end);
      let minutes=0;const people=new Map(),byTicket=new Map(),dates=new Map(),daily=new Map();
      for (const row of subset) {
        const m=Math.max(0,Number(row.duration_minutes)||0),person=name(row.collaborator_name)||"Não informado";
        const id=String(row.ticket_id),day=String(row.appointment_date);minutes+=m;
        const p=people.get(person)||{name:person,minutes:0,appointments:0,tickets:new Set()};
        p.minutes+=m;p.appointments++;p.tickets.add(id);people.set(person,p);
        const t=byTicket.get(id)||{id,minutes:0,appointments:0,collaborators:new Set()};
        t.minutes+=m;t.appointments++;t.collaborators.add(person);byTicket.set(id,t);
        const d=daily.get(day+"|"+person)||{date:day,person,minutes:0};d.minutes+=m;daily.set(day+"|"+person,d);
        dates.set(day,(dates.get(day)||0)+1);
      }
      let workdays=0;for(let d=start;d<=end;d=addDays(d,1)){const w=new Date(d+"T12:00:00Z").getUTCDay();if(w>0&&w<6)workdays++;}
      const peopleRows=[...people.values()].map(p=>({...p,tickets:p.tickets.size})).sort((a,b)=>b.minutes-a.minutes);
      const tasks=[...byTicket.values()].map(t=>({...t,collaborators:[...t.collaborators].join(", "),
        subject:details.get(t.id)?.payload?.subject||"Sem assunto",category:details.get(t.id)?.payload?.category||"Geral",
        status:details.get(t.id)?.payload?.status||"—"})).sort((a,b)=>b.minutes-a.minutes);
      const dailyRows=[...daily.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.minutes-a.minutes).slice(0,150).map(d=>{
        const w=new Date(d.date+"T12:00:00Z").getUTCDay(),workday=w>0&&w<6,referenceMinutes=workday?480:0,minimumMinutes=workday?384:0;
        return {...d,workday,referenceMinutes,minimumMinutes,percent:referenceMinutes?Math.round(d.minutes/referenceMinutes*100):null,
          minimumGap:workday?Math.max(0,minimumMinutes-d.minutes):null,journeyGap:workday?Math.max(0,referenceMinutes-d.minutes):null,
          extraMinutes:workday?Math.max(0,d.minutes-referenceMinutes):null,
          status:!workday?"Dia não útil":d.minutes<minimumMinutes?"Abaixo do mínimo":d.minutes<referenceMinutes?"Dentro do mínimo":"Jornada atingida"};
      });
      return {minutes,appointments:subset.length,tickets:byTicket.size,people:people.size,workingDays:workdays,
        minutesPerWorkday:workdays?Math.round(minutes/workdays):0,peopleRows,tasks,dailyRows,dates};
    }
    const current=aggregate(from,today),previous=aggregate(previousFrom,previousTo);
    const open=productionTickets.filter(t=>!t.closed),overdue=open.filter(t=>t.sla&&t.sla<today);
    const stalled=open.filter(t=>t.updated&&days(t.updated,today)>=7),old=open.filter(t=>t.created&&days(t.created,today)>=90);
    const withoutForecast=open.filter(t=>t.created&&days(t.created,today)>=30&&!t.sla);
    const withoutAppointment=open.filter(t=>!t.history?.last||days(t.history.last,today)>=30);
    const alert=t=>({id:t.id,subject:t.subject,client:t.client,owner:t.owner,status:t.status,sla:t.sla,
      ageDays:days(t.updated||t.created,today),daysWithoutAction:days(t.updated||t.created,today)});
    const legacy=t=>({...alert(t),ageDays:days(t.created,today),lastAppointment:t.history?.last||null,
      noAppointmentEver:!t.history?.last,daysWithoutAppointment:t.history?.last?days(t.history.last,today):null,withoutForecast:!t.sla});
    const projects=current.tasks.filter(t=>/projeto|melhoria|integrac|desenvolv/i.test(norm(t.subject+" "+t.category))).slice(0,30);
    const weekdays=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"],weekdayStats=new Map(),dayCounts=new Map();
    for(const [date,count] of current.dates){const w=new Date(date+"T12:00:00Z").getUTCDay();weekdayStats.set(w,(weekdayStats.get(w)||0)+count);}
    for(let d=from;d<=today;d=addDays(d,1)){const w=new Date(d+"T12:00:00Z").getUTCDay();dayCounts.set(w,(dayCounts.get(w)||0)+1);}
    const syncRow=sync[0]||{};
    return json(200,{ok:true,from,to:today,previousFrom,previousTo,current:{...current,dates:undefined},
      previous:{...previous,dates:undefined,dailyRows:undefined,tasks:undefined},
      alertMetrics:{open:open.length,overdue:overdue.length,stalled:stalled.length,withoutSla:open.filter(t=>!t.sla).length},
      alerts:{overdue:overdue.slice(0,35).map(alert),stalled:stalled.slice(0,35).map(alert)},projects,gaps:[],hourly:[],
      weekdays:weekdays.map((weekday,i)=>({weekday,count:weekdayStats.get(i)||0,days:dayCounts.get(i)||0,
        average:dayCounts.get(i)?Number(((weekdayStats.get(i)||0)/dayCounts.get(i)).toFixed(1)):0})),
      dailyRows:current.dailyRows,
      legacyAlerts:{counts:{old90:old.length,withoutForecast30:withoutForecast.length,withoutAppointment30:withoutAppointment.length,withoutAction7:stalled.length},
        old:old.slice(0,100).map(legacy),withoutForecast:withoutForecast.slice(0,100).map(legacy),
        withoutAppointment:withoutAppointment.slice(0,100).map(legacy),withoutAction:stalled.slice(0,100).map(legacy)},
      partial:syncRow.completed!==true||Boolean(syncRow.last_error),generatedAt:new Date().toISOString(),
      source:"Supabase — apontamentos e chamados consolidados",
      limitations:"Horários intradiários não disponíveis nas tabelas consolidadas; picos e intervalos não são inferidos."});
  } catch(error) {
    console.warn("[audit-production-metrics]",JSON.stringify({failure:error?.name==="AbortError"?"timeout":"upstream"}));
    return json(502,{ok:false,error:"Não foi possível atualizar os indicadores da Produção. Tente novamente."});
  }
}

async function movideskReadProxy(request, env) {
  if (request.method !== "GET") return json(405, { error: "Método não permitido" });
  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json(access.status, { error: access.error });
  const token = String(env.MOVIDESK_TOKEN || "").trim();
  if (!token) return json(503, { error: "Integração Movidesk não configurada no servidor." });
  const incoming = new URL(request.url).searchParams;
  const allowed = ["$select","$expand","$filter","$orderby","$top","$skip"];
  const params = new URLSearchParams();
  for (const key of allowed) {
    const values = incoming.getAll(key);
    if (values.length > 1) return json(400, { error: "Parâmetro inválido: " + key });
    if (!values.length) continue;
    const value = values[0];
    if (value.length > 3000) return json(400, { error: "Parâmetro muito longo: " + key });
    params.set(key, value);
  }
  const top = Number(params.get("$top") || 100), skip = Number(params.get("$skip") || 0);
  if (!Number.isInteger(top) || top < 1 || top > 100 || !Number.isInteger(skip) || skip < 0 || skip > 1000000) {
    return json(400, { error: "Paginação inválida" });
  }
  params.set("$top",String(top)); params.set("$skip",String(skip)); params.set("token",token);
  const url = "https://api.movidesk.com/public/v1/tickets?" + params.toString();
  try {
    let response;
    for (let attempt=0; attempt<2; attempt++) {
      try {
        response = await fetch(url,{method:"GET",headers:{Accept:"application/json"},signal:AbortSignal.timeout(attempt===0?12000:10000),redirect:"error"});
        if (![429,502,503,504].includes(response.status) || attempt===1) break;
      } catch (error) {
        if (error?.name==="TimeoutError" || error?.name==="AbortError") {
          if (attempt===1) return json(504,{error:"Tempo de resposta do Movidesk excedido. Tente novamente.",source:"movidesk",retryable:true});
          continue;
        }
        throw error;
      }
    }
    if (!response?.ok) {
      console.warn("[movidesk-proxy]",JSON.stringify({upstreamStatus:response?.status||0}));
      if (response?.status===429) return json(429,{error:"Limite de requisições do Movidesk atingido",source:"movidesk",retryable:true});
      if (response?.status===401 || response?.status===403) return json(502,{error:"Movidesk recusou as credenciais configuradas no servidor",source:"movidesk"});
      return json(502,{error:"Falha na consulta Movidesk",source:"movidesk"});
    }
    let data;
    try { data=await response.json(); } catch { return json(502,{error:"Movidesk retornou JSON inválido ou incompleto",source:"movidesk",retryable:true}); }
    if (!Array.isArray(data)) return json(502,{error:"Resposta inesperada da API Movidesk",source:"movidesk"});
    return new Response(JSON.stringify(data),{status:200,headers:JSON_HEADERS});
  } catch (error) {
    console.warn("[movidesk-proxy]",JSON.stringify({failure:error?.name==="TimeoutError"||error?.name==="AbortError"?"timeout":"upstream"}));
    return json(502,{error:"Falha de comunicação com a API Movidesk"});
  }
}

async function emailDeliveryControlProxy(request, env) {
  if (request.method !== 'POST') return json(405, { ok: false, error: 'Método não permitido' });
  const authorization = request.headers.get('Authorization') || '';
  if (!/^Bearer [A-Za-z0-9._-]{1,16000}$/.test(authorization)) return json(401, { ok: false, error: 'Sessão expirada. Entre novamente.' });
  let config; try { config = publicConfig(env); } catch { return json(503, { ok: false, error: 'Supabase indisponível' }); }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body) || body.action !== 'email_delivery_control') return json(400, { ok: false, error: 'Ação não permitida' });
  try {
    const upstream = await fetch(config.url + '/functions/v1/audit-email-dispatch', {
      method: 'POST',
      headers: { apikey: config.key, Authorization: authorization, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    });
    const responseBody = await upstream.text();
    return new Response(responseBody, { status: upstream.status, headers: { 'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.warn('[email-delivery-proxy]', JSON.stringify({ failure: error?.name || 'network' }));
    return json(503, { ok: false, error: 'Serviço de controle de e-mails indisponível' });
  }
}

async function routeApi(request, env, pathname) {
  if (pathname === "/api/ticket-manager") {
    const url = new URL(request.url);
    if (url.searchParams.get("monitoria") === "candidates" && url.searchParams.get("mode") === "people") {
      return monitoriaCandidatesPeople(request, env);
    }
    if (url.searchParams.get("monitoria") === "reviews" && url.searchParams.get("kind") === "alerts") {
      return monitoriaAlerts(request, env);
    }
    if (url.searchParams.get("monitoria") === "zenvia") {
      return json(503, { ok: false, error: "Integração Zenvia ainda não foi conectada ao runtime Cloudflare." });
    }
    return ticketManagerSync(request, env);
  }

  if (pathname === "/api/admin/integrations") return integrationSettingsHandler(request, env, verifyAccess);
  if (pathname === "/api/audit-ticket-lookup") return ticketLookup(request, env);
  if (pathname === "/api/email-delivery-control") return emailDeliveryControlProxy(request, env);
  if (pathname === "/api/audit-direct-comparisons") return auditDirectComparisons(request, env);
  if (pathname === "/api/audit-forecast-variances") return auditForecastVariances(request, env);
  if (pathname === "/api/audit-production-metrics") return auditProductionMetrics(request, env);
  if (pathname === "/api/movidesk") return movideskReadProxy(request, env);
  if (pathname === "/api/voice-reconciliation") {
    if (new URL(request.url).searchParams.get("action") === "directory") return voiceReconciliationDirectory(request, env);
    return voiceReconciliationPending(request, env);
  }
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
