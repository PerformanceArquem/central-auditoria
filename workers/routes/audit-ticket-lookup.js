import { jsonResponse } from '../../lib/cloudflare-supabase-config.js';

const SUPABASE_URL_PATTERN = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const MAX_BEARER_LENGTH = 16000;
const MAX_PAYLOAD_BYTES = 1000000;
const AUTH_TIMEOUT_MS = 8000;
const DB_TIMEOUT_MS = 8000;

function fail(status, error, headers = {}) {
  return jsonResponse({ error }, status, headers);
}

async function readJsonLimited(response, maxBytes = MAX_PAYLOAD_BYTES) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Supabase ticket payload exceeded limit').catch(() => {});
        throw new Error('Resposta excede o limite de tamanho.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

function text(value, fallback, max) {
  const result = String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
  return result || fallback;
}

export async function onRequest({ request, env }) {
  if (request.method.toUpperCase() !== 'GET') {
    return fail(405, 'Método não permitido.', { Allow: 'GET' });
  }

  const url = new URL(request.url);
  const ids = url.searchParams.getAll('id');
  if (ids.length !== 1 || !/^\d{1,12}$/.test(String(ids[0] || '').trim())) {
    return fail(400, 'Número de chamado inválido.');
  }
  const id = String(ids[0]).trim();

  const base = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!SUPABASE_URL_PATTERN.test(base) || !serviceKey || serviceKey.length > 8192) {
    return fail(503, 'Supabase indisponível.');
  }

  const limiter = env.AUDIT_LOOKUP_RATE_LIMIT;
  if (!limiter || typeof limiter.limit !== 'function') {
    return fail(503, 'Proteção de volume da busca de chamados ainda não configurada no Cloudflare.');
  }

  const ip = String(request.headers.get('CF-Connecting-IP') || '').trim();
  if (!ip || ip.length > 80) {
    return fail(503, 'Identificação de origem indisponível para aplicar o limite de consultas.');
  }

  let decision;
  try {
    decision = await limiter.limit({ key: ip });
  } catch {
    return fail(503, 'Não foi possível validar o limite de consultas da busca.');
  }
  if (!decision || decision.success !== true) {
    return fail(429, 'Limite temporário de consultas da busca atingido.', { 'Retry-After': '60' });
  }

  const bearer = /^Bearer ([A-Za-z0-9._-]+)$/.exec(request.headers.get('Authorization') || '');
  if (!bearer || bearer[1].length > MAX_BEARER_LENGTH) {
    return fail(401, 'Entre no sistema para consultar o chamado.');
  }

  const serviceHeaders = {
    apikey: serviceKey,
    Authorization: 'Bearer ' + serviceKey,
    Accept: 'application/json'
  };

  try {
    // 1. Verify the session; do not trust the browser-supplied user identity.
    const authResponse = await fetch(base + '/auth/v1/user', {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: 'Bearer ' + bearer[1],
        Accept: 'application/json'
      },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS)
    });
    if (!authResponse.ok) {
      return [401, 403].includes(authResponse.status)
        ? fail(401, 'Sessão expirada.')
        : fail(503, 'Falha na validação de acesso.');
    }
    const user = await readJsonLimited(authResponse, 50000);
    if (!user?.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(user.id))) {
      return fail(401, 'Usuário inválido.');
    }

    // 2. Keep the existing active-admin rule.
    const aclUrl = new URL(base + '/rest/v1/audit_users');
    aclUrl.searchParams.set('select', 'role,is_active');
    aclUrl.searchParams.set('user_id', 'eq.' + user.id);
    aclUrl.searchParams.set('limit', '1');
    const aclResponse = await fetch(aclUrl, {
      method: 'GET',
      headers: serviceHeaders,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(DB_TIMEOUT_MS)
    });
    if (!aclResponse.ok) return fail(503, 'Falha na validação de acesso.');
    const acl = await readJsonLimited(aclResponse, 50000);
    if (!Array.isArray(acl) || !acl.some(row =>
      String(row?.role || '').toLowerCase() === 'admin' && row?.is_active !== false
    )) {
      return fail(403, 'Consulta reservada a administradores autorizados.');
    }

    // 3. Exact ticket lookup: one row and only the payload needed by the UI.
    const ticketUrl = new URL(base + '/rest/v1/audit_direct_tickets');
    ticketUrl.searchParams.set('select', 'ticket_id,payload');
    ticketUrl.searchParams.set('ticket_id', 'eq.' + id);
    ticketUrl.searchParams.set('limit', '1');
    const ticketResponse = await fetch(ticketUrl, {
      method: 'GET',
      headers: serviceHeaders,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(DB_TIMEOUT_MS)
    });
    if (!ticketResponse.ok) return fail(502, 'Não foi possível consultar o chamado.');
    const records = await readJsonLimited(ticketResponse, MAX_PAYLOAD_BYTES);
    if (!Array.isArray(records) || records.length > 1) {
      return fail(502, 'Resposta inesperada da consulta do chamado.');
    }
    if (!records.length) return jsonResponse({ found: false, id }, 200);

    const ticket = records[0]?.payload && typeof records[0].payload === 'object'
      ? records[0].payload : {};
    const client = Array.isArray(ticket.clients) ? ticket.clients[0] : null;
    const name = value => typeof value === 'string'
      ? value
      : (value?.businessName || value?.name || '');
    return jsonResponse({
      found: true,
      ticket: {
        id: text(records[0].ticket_id, id, 40),
        subject: text(ticket.subject, 'Sem assunto', 300),
        client: text(name(client?.organization) || name(client), 'Não informado', 150),
        status: text(ticket.status, 'Não informado', 100)
      }
    }, 200);
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return fail(504, 'Tempo de consulta do chamado excedido.');
    }
    if (String(error?.message || '').includes('limite de tamanho')) {
      return fail(502, 'Payload do chamado excede o limite permitido.');
    }
    return fail(502, 'Consulta indisponível; tente novamente.');
  }
}
