const HOMOLOGATION_PROJECT_REF = 'yrergpnmxxcuggiassem';
const ALLOWED_EMAIL = 'performance@arquem.com.br';

export function publicConfig(env) {
  const url = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '');
  const expectedHost = `${HOMOLOGATION_PROJECT_REF}.supabase.co`;

  let parsed;
  try { parsed = new URL(url); } catch {}
  if (!parsed || parsed.protocol !== 'https:' || parsed.hostname !== expectedHost) {
    throw new Error('O preview está vinculado a um projeto Supabase diferente do ambiente isolado de homologação.');
  }

  const publishable = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  let legacyAnon = false;
  if (!publishable) {
    try {
      const payload = key.split('.')[1];
      legacyAnon = Boolean(payload && JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon');
    } catch {}
  }
  if (!publishable && !legacyAnon) {
    throw new Error('Chave pública do Supabase ausente ou inválida no ambiente Preview.');
  }
  return { url, key };
}

export async function verifyAccess(request, env) {
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(request.headers.get('authorization') || '');
  if (!match || match[1].length > 16000) {
    return { status: 401, error: 'Entre com sua Conta Google.' };
  }

  let config;
  try { config = publicConfig(env); }
  catch (error) { return { status: 503, error: error.message }; }

  try {
    const response = await fetch(config.url + '/auth/v1/user', {
      headers: { apikey: config.key, Authorization: 'Bearer ' + match[1] },
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      return response.status === 401 || response.status === 403
        ? { status: 401, error: 'Sessão expirada. Entre novamente.' }
        : { status: 503, error: 'Não foi possível verificar a sessão no Supabase de homologação.' };
    }
    const user = await response.json();
    const googleIdentity = (user.identities || []).some(identity =>
      identity.provider === 'google' &&
      identity.identity_data?.email_verified === true &&
      String(identity.identity_data.email || '').toLowerCase() === ALLOWED_EMAIL
    );
    if (user.is_anonymous || !user.email_confirmed_at ||
        String(user.email || '').toLowerCase() !== ALLOWED_EMAIL || !googleIdentity) {
      return { status: 403, error: 'Esta conta não tem acesso ao Ticket Manager.' };
    }
    return { status: 200, email: ALLOWED_EMAIL, userId: user.id };
  } catch {
    return { status: 503, error: 'Não foi possível verificar a sessão no Supabase de homologação.' };
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, private',
      'x-content-type-options': 'nosniff'
    }
  });
}
