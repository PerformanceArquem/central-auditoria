const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
});

async function verifyAccess(request, env) {
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
  const url = (env.SUPABASE_URL || "").replace(/\/+$/, "");
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(request.headers.get("Authorization") || "");
  if (!match || match[1].length > 16000) return { status: 401, error: "Entre com sua Conta Google." };
  if (!url || !key) return { status: 503, error: "Configuração do Supabase ausente no Cloudflare Pages." };
  try {
    const response = await fetch(url + "/auth/v1/user", {
      headers: { apikey: key, Authorization: "Bearer " + match[1] },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return response.status === 401 || response.status === 403
      ? { status: 401, error: "Sessão expirada. Entre novamente." }
      : { status: 503, error: "Não foi possível verificar a sessão no Supabase." };
    const user = await response.json();
    const allowedEmail = "performance@arquem.com.br";
    const googleIdentity = (user.identities || []).some(identity =>
      identity.provider === "google" &&
      identity.identity_data?.email_verified === true &&
      String(identity.identity_data.email || "").toLowerCase() === allowedEmail
    );
    if (user.is_anonymous || !user.email_confirmed_at ||
        String(user.email || "").toLowerCase() !== allowedEmail || !googleIdentity) {
      return { status: 403, error: "Esta conta não tem acesso ao Ticket Manager." };
    }
    return { status: 200, email: allowedEmail };
  } catch {
    return { status: 503, error: "Não foi possível verificar a sessão no Supabase." };
  }
}

export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    const url = (env.SUPABASE_URL || "").replace(/\/+$/, "");
    const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key) {
      return json({ error: "Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no ambiente Preview do Cloudflare Pages." }, 503);
    }
    return json({ supabaseUrl: url, supabaseAnonKey: key });
  }
  if (request.method === "POST") {
    const result = await verifyAccess(request, env);
    return json(result.status === 200
      ? { authenticated: true, email: result.email }
      : { authenticated: false, error: result.error }, result.status);
  }
  return json({ error: "Método não permitido." }, 405, { Allow: "GET, POST" });
}
