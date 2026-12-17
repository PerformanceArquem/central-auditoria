const ALLOWED_EMAIL = "performance@arquem.com.br";
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function publicConfig(env) {
  const url = String(env.SUPABASE_URL || "").replace(/\\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "");
  if (!/^https:\\/\\/[a-z0-9-]+\\.supabase\\.co$/.test(url)) {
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
  try {
    const response = await fetch(config.url + "/auth/v1/user", {
      headers: { apikey: config.key, Authorization: "Bearer " + match[1] },
      redirect: "error",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      return response.status === 401 || response.status === 403
        ? { status: 401, error: "Sessão expirada. Entre novamente." }
        : { status: 503, error: "Não foi possível verificar a sessão no Supabase." };
    }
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
  } catch {
    return { status: 503, error: "Não foi possível verificar a sessão no Supabase." };
  }
}

async function routeApi(request, env, pathname) {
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
