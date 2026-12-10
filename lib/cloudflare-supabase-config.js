const SUPABASE_URL_PATTERN = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const PUBLISHABLE_KEY_PATTERN = /^sb_publishable_[A-Za-z0-9_-]+$/;

function isLegacyAnonKey(value) {
  try {
    const segment = String(value).split('.')[1];
    if (!segment) return false;
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    const payload = JSON.parse(atob(padded));
    return payload?.role === 'anon';
  } catch {
    return false;
  }
}

export function publicSupabaseConfig(env = {}) {
  const url = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '').trim();

  if (!SUPABASE_URL_PATTERN.test(url)) {
    throw new Error('Configuração pública do Supabase indisponível.');
  }
  if (!PUBLISHABLE_KEY_PATTERN.test(key) && !isLegacyAnonKey(key)) {
    throw new Error('Chave pública do Supabase ausente ou inválida.');
  }

  return { url, key };
}

export function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      ...headers
    }
  });
}
