import { publicSupabaseConfig, jsonResponse } from '../../lib/cloudflare-supabase-config.js';

const ALLOWED_GOOGLE_EMAIL = 'performance@arquem.com.br';
const AUTH_TIMEOUT_MS = 10000;
const MAX_BEARER_LENGTH = 16000;

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();

  if (method === 'GET') {
    try {
      const config = publicSupabaseConfig(env);
      return jsonResponse({ url: config.url, key: config.key }, 200);
    } catch {
      return jsonResponse({ error: 'Configuração pública do Supabase indisponível.' }, 503);
    }
  }

  if (method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido.' }, 405, { Allow: 'GET, POST' });
  }

  const authorization = request.headers.get('Authorization') || '';
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match || match[1].length > MAX_BEARER_LENGTH) {
    return jsonResponse({ authenticated: false, error: 'Entre com sua Conta Google.' }, 401);
  }

  let config;
  try {
    config = publicSupabaseConfig(env);
  } catch {
    return jsonResponse({ authenticated: false, error: 'Configuração pública do Supabase indisponível.' }, 503);
  }

  try {
    const response = await fetch(config.url + '/auth/v1/user', {
      method: 'GET',
      headers: {
        apikey: config.key,
        Authorization: 'Bearer ' + match[1],
        Accept: 'application/json'
      },
      redirect: 'error',
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS)
    });

    if (!response.ok) {
      return response.status === 401 || response.status === 403
        ? jsonResponse({ authenticated: false, error: 'Sessão expirada. Entre novamente.' }, 401)
        : jsonResponse({ authenticated: false, error: 'Não foi possível verificar a sessão no Supabase.' }, 503);
    }

    const user = await response.json();
    const identities = Array.isArray(user?.identities) ? user.identities : [];
    const googleIdentity = identities.some(identity =>
      identity?.provider === 'google' &&
      identity.identity_data?.email_verified === true &&
      String(identity.identity_data?.email || '').toLowerCase() === ALLOWED_GOOGLE_EMAIL
    );

    if (
      !user?.id ||
      user.is_anonymous ||
      !user.email_confirmed_at ||
      String(user.email || '').toLowerCase() !== ALLOWED_GOOGLE_EMAIL ||
      !googleIdentity
    ) {
      return jsonResponse({ authenticated: false, error: 'Esta conta não tem acesso ao Ticket Manager.' }, 403);
    }

    return jsonResponse({ authenticated: true, email: ALLOWED_GOOGLE_EMAIL }, 200);
  } catch {
    return jsonResponse({ authenticated: false, error: 'Não foi possível verificar a sessão no Supabase.' }, 503);
  }
}
