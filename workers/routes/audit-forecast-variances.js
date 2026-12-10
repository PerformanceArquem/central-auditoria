import { jsonResponse } from '../../lib/cloudflare-supabase-config.js';

const SUPABASE_URL_PATTERN = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const MAX_BEARER_LENGTH = 16000;
const MAX_ROWS = 500;
const MAX_RESPONSE_BYTES = 1000000;
const AUTH_TIMEOUT_MS = 8000;
const DB_TIMEOUT_MS = 8000;
const ALLOWED_FIELDS = [
  'ticket_id','subject','client_name','sector','status','estimated_hours',
  'actual_minutes','variance_percent','evidence','evidence_origin',
  'confidence','updated_at'
].join(',');

function fail(status, error, headers = {}) {
  return jsonResponse({ ok: false, error }, status, headers);
}

async function readJsonLimited(response, maxBytes = MAX_RESPONSE_BYTES) {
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
        await reader.cancel('Supabase response exceeded bounded report size').catch(() => {});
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

function boundedText(value, max = 600) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, max);
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function onRequest({ request, env }) {
  if (request.method.toUpperCase() !== 'GET') {
    return fail(405, 'Método não permitido.', { Allow: 'GET' });
  }

  const base = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!SUPABASE_URL_PATTERN.test(base) || !serviceKey || serviceKey.length > 8192) {
    return fail(503, 'Supabase não configurado para a auditoria administrativa.');
  }

  const limiter = env.AUDIT_FORECAST_RATE_LIMIT;
  if (!limiter || typeof limiter.limit !== 'function') {
    return fail(503, 'Proteção de volume da auditoria ainda não configurada no Cloudflare.');
  }

  const ip = String(request.headers.get('CF-Connecting-IP') || '').trim();
  if (!ip || ip.length > 80) {
    return fail(503, 'Identificação de origem indisponível para aplicar o limite de consultas.');
  }

  let rateDecision;
  try {
    rateDecision = await limiter.limit({ key: ip });
  } catch {
    return fail(503, 'Não foi possível validar o limite de consultas da auditoria.');
  }
  if (!rateDecision || rateDecision.success !== true) {
    return fail(429, 'Limite temporário de consultas da auditoria atingido.', { 'Retry-After': '60' });
  }

  const authorization = request.headers.get('Authorization') || '';
  const bearer = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!bearer || bearer[1].length > MAX_BEARER_LENGTH) {
    return fail(401, 'Sessão necessária.');
  }

  const serviceHeaders = {
    apikey: serviceKey,
    Authorization: 'Bearer ' + serviceKey,
    Accept: 'application/json'
  };

  try {
    // 1. Validate the caller's JWT. Only read-only Supabase requests follow.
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
        : fail(503, 'Não foi possível validar a sessão no Supabase.');
    }

    const user = await readJsonLimited(authResponse, 50000);
    if (!user?.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(user.id))) {
      return fail(401, 'Usuário inválido.');
    }

    // 2. Preserve the existing active-admin ACL exactly.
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
    if (!aclResponse.ok) return fail(503, 'Não foi possível validar o perfil administrativo.');
    const roles = await readJsonLimited(aclResponse, 50000);
    if (!Array.isArray(roles) || !roles.some(row =>
      String(row?.role || '').toLowerCase() === 'admin' && row?.is_active !== false
    )) {
      return fail(403, 'Consulta reservada a administradores.');
    }

    // 3. Retrieve only the most recent 500 snapshots with the exact fields
    // consumed by the UI. No history scan, loop or pagination is performed.
    const snapshotUrl = new URL(base + '/rest/v1/audit_forecast_variance_snapshots');
    snapshotUrl.searchParams.set('select', ALLOWED_FIELDS);
    snapshotUrl.searchParams.set('order', 'variance_percent.desc,ticket_id.asc');
    snapshotUrl.searchParams.set('limit', String(MAX_ROWS));
    const snapshotResponse = await fetch(snapshotUrl, {
      method: 'GET',
      headers: serviceHeaders,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(DB_TIMEOUT_MS)
    });
    if (!snapshotResponse.ok) return fail(502, 'Falha ao consultar auditoria de previsões.');
    const records = await readJsonLimited(snapshotResponse, MAX_RESPONSE_BYTES);
    if (!Array.isArray(records) || records.length > MAX_ROWS) {
      return fail(502, 'Resposta inesperada do histórico de previsões.');
    }

    const items = records.map(row => ({
      id: boundedText(row.ticket_id, 40),
      subject: boundedText(row.subject, 300),
      client: boundedText(row.client_name, 200),
      sector: boundedText(row.sector, 120),
      status: boundedText(row.status, 80),
      pl: finiteNumber(row.estimated_hours),
      h: finiteNumber(row.actual_minutes) === null ? null : finiteNumber(row.actual_minutes) / 60,
      percentage: finiteNumber(row.variance_percent),
      src: 'Histórico Movidesk: ' + boundedText(row.evidence, 600),
      confidence: boundedText(row.confidence || 'baixa', 20),
      evidence: boundedText(row.evidence, 600)
    }));

    return jsonResponse({
      ok: true,
      source: 'supabase-automatic',
      generatedAt: records[0]?.updated_at || null,
      items
    }, 200, {
      'X-Result-Count': String(items.length),
      'X-Result-Limit': String(MAX_ROWS)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return fail(504, 'Tempo de consulta da auditoria excedido.');
    }
    if (String(error?.message || '').includes('limite de tamanho')) {
      return fail(502, 'Resposta do Supabase excede o limite permitido.');
    }
    return fail(502, 'Auditoria de previsões indisponível. Tente novamente.');
  }
}
