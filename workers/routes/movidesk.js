import { publicSupabaseConfig, jsonResponse } from '../../lib/cloudflare-supabase-config.js';

const MOVEDESK_API = 'https://api.movidesk.com/public/v1/tickets';
const AUTH_TIMEOUT_MS = 10000;
const PROVIDER_TIMEOUT_MS = 12000;
const MAX_BEARER_LENGTH = 16000;
const MAX_QUERY_VALUE_LENGTH = 3000;
const MAX_PAGE_SIZE = 100;
const MAX_SKIP = 1000000;
const MAX_RESPONSE_BYTES = 1500000;
const ALLOWED_QUERY_KEYS = ['$select', '$expand', '$filter', '$orderby', '$top', '$skip'];

function errorResponse(status, error, headers = {}) {
  return jsonResponse({ error, source: 'movidesk' }, status, headers);
}

function readQuery(url) {
  const params = new URLSearchParams();
  for (const key of ALLOWED_QUERY_KEYS) {
    const values = url.searchParams.getAll(key);
    if (values.length > 1) {
      return { error: 'Parâmetro duplicado: ' + key, status: 400 };
    }
    if (!values.length) continue;

    const value = values[0];
    if (value.length > MAX_QUERY_VALUE_LENGTH) {
      return { error: 'Parâmetro muito longo: ' + key, status: 400 };
    }
    params.set(key, value);
  }

  const topValue = params.get('$top') || '100';
  const skipValue = params.get('$skip') || '0';
  if (!/^\d{1,3}$/.test(topValue) || !/^\d{1,7}$/.test(skipValue)) {
    return { error: 'Paginação inválida', status: 400 };
  }

  const top = Number(topValue);
  const skip = Number(skipValue);
  if (!Number.isInteger(top) || top < 1 || top > MAX_PAGE_SIZE ||
      !Number.isInteger(skip) || skip < 0 || skip > MAX_SKIP) {
    return { error: 'Paginação inválida', status: 400 };
  }

  params.set('$top', String(top));
  params.set('$skip', String(skip));
  return { params, top, skip };
}

async function readJsonLimited(response, maxBytes) {
  if (!response.body) return [];
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Movidesk response exceeded the preview budget').catch(() => {});
        throw new Error('Resposta do Movidesk excede o limite de tamanho.');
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
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return JSON.parse(text);
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: 'GET, OPTIONS',
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  }
  if (method !== 'GET') {
    return errorResponse(405, 'Método não permitido.', { Allow: 'GET, OPTIONS' });
  }

  let config;
  try {
    config = publicSupabaseConfig(env);
  } catch {
    return errorResponse(503, 'Supabase não configurado no Cloudflare.');
  }

  const movideskToken = String(env.MOVIDESK_TOKEN || '').trim();
  if (!movideskToken || movideskToken.length > 4096) {
    return errorResponse(503, 'MOVIDESK_TOKEN não configurado no Cloudflare.');
  }

  const allowedEmails = String(env.SUPABASE_ALLOWED_EMAILS || '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean);
  if (!allowedEmails.length || allowedEmails.length > 20 ||
      allowedEmails.some(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return errorResponse(503, 'Lista de acesso ao Movidesk não configurada corretamente.');
  }

  const url = new URL(request.url);
  const query = readQuery(url);
  if (query.error) return errorResponse(query.status, query.error);

  // Check the protective binding before any Supabase request. A missing binding
  // must fail immediately and must not consume external calls or provider quota.
  const limiter = env.MOVIDESK_RATE_LIMIT;
  if (!limiter || typeof limiter.limit !== 'function') {
    return errorResponse(503, 'Proteção de volume do Movidesk ainda não configurada no Cloudflare.');
  }

  const authorization = request.headers.get('Authorization') || '';
  const bearer = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!bearer || bearer[1].length > MAX_BEARER_LENGTH) {
    return errorResponse(401, 'Sessão não enviada ou inválida.');
  }

  try {
    // First bounded subrequest: validate the Supabase user session.
    const authResponse = await fetch(config.url + '/auth/v1/user', {
      method: 'GET',
      headers: {
        apikey: config.key,
        Authorization: 'Bearer ' + bearer[1],
        Accept: 'application/json'
      },
      redirect: 'error',
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS)
    });

    if (!authResponse.ok) {
      return [401, 403].includes(authResponse.status)
        ? errorResponse(401, 'Sessão inválida ou expirada.')
        : errorResponse(503, 'Não foi possível verificar a sessão no Supabase.');
    }

    const user = await authResponse.json();
    const email = String(user?.email || '').toLowerCase();
    if (!user?.id || user.is_anonymous || !email) {
      return errorResponse(401, 'Usuário inválido.');
    }
    if (!allowedEmails.includes(email)) {
      return errorResponse(403, 'Usuário sem autorização para consultar Movidesk.');
    }

    // Per-user Rate Limiting binding check follows identity validation.
    let decision;
    try {
      decision = await limiter.limit({ key: String(user.id) });
    } catch {
      return errorResponse(503, 'Não foi possível validar o limite de consultas do Movidesk.');
    }
    if (!decision || decision.success !== true) {
      return errorResponse(429, 'Limite temporário de consultas do Movidesk atingido.', { 'Retry-After': '60' });
    }

    // Second bounded subrequest: one read-only Movidesk page. No automatic retries.
    query.params.set('token', movideskToken);
    const endpoint = MOVEDESK_API + '?' + query.params.toString();
    const providerResponse = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS)
    });

    if (!providerResponse.ok) {
      if (providerResponse.status === 401 || providerResponse.status === 403) {
        return errorResponse(502, 'Movidesk recusou as credenciais configuradas no servidor.');
      }
      if (providerResponse.status === 429) {
        return errorResponse(429, 'Limite de requisições do Movidesk atingido.', { 'Retry-After': '60' });
      }
      if ([502, 503, 504].includes(providerResponse.status)) {
        return errorResponse(503, 'Movidesk temporariamente indisponível.');
      }
      return errorResponse(502, 'Falha na consulta Movidesk (HTTP ' + providerResponse.status + ').');
    }

    let data;
    try {
      data = await readJsonLimited(providerResponse, MAX_RESPONSE_BYTES);
    } catch (error) {
      return error.message.includes('excede o limite de tamanho')
        ? errorResponse(502, error.message)
        : errorResponse(502, 'Movidesk retornou JSON inválido ou incompleto.');
    }

    if (!Array.isArray(data) || data.length > query.top) {
      return errorResponse(502, 'Resposta inesperada da API Movidesk.');
    }

    return jsonResponse(data, 200, {
      'X-Page-Size': String(data.length),
      'X-Page-Limit': String(query.top),
      'X-Page-Offset': String(query.skip)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return errorResponse(504, 'Tempo de resposta de um serviço excedido. Tente novamente.');
    }
    return errorResponse(502, 'Falha de comunicação com um serviço de consulta.');
  }
}
