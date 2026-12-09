const ALLOWED_EMAIL = "performance@arquem.com.br";
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
    const supabaseAnonKey = String(env.SUPABASE_PUBLISHABLE_KEY || "");
    if (!supabaseUrl || !supabaseAnonKey) return json({ error: "Configuração indisponível." }, 503);
    return json({ supabaseUrl, supabaseAnonKey });
  }
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const authorization = request.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return json({ authenticated: false, error: "Sessão não enviada." }, 401);
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  if (!base || !key) return json({ authenticated: false, error: "Configuração Supabase indisponível." }, 503);
  try {
    const response = await fetch(base + "/auth/v1/user", { headers: { apikey: key, Authorization: authorization }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return json({ authenticated: false, error: "Sessão inválida ou expirada." }, 401);
    const user = await response.json();
    const emailIdentity = Array.isArray(user.identities) && user.identities.some(identity => identity.provider === "email");
    if (String(user.email || "").toLowerCase() !== ALLOWED_EMAIL || !user.email_confirmed_at || !emailIdentity) {
      return json({ authenticated: false, error: "Esta conta não tem acesso ao Ticket Manager." }, 403);
    }
    return json({ authenticated: true, email: ALLOWED_EMAIL });
  } catch {
    return json({ authenticated: false, error: "Não foi possível verificar a sessão no Supabase." }, 503);
  }
}
