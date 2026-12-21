const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
});

async function authenticate(request, env) {
  const url = (env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") || "");
  if (!match) return { error: "Sessão não enviada", status: 401 };
  if (!url || !key) return { error: "Supabase não configurado no Cloudflare Pages", status: 503 };
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + match[1] },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return { error: "Sessão inválida ou expirada", status: 401 };
  const user = await response.json();
  if (!user.id || !user.email) return { error: "Usuário inválido", status: 401 };
  const allowed = (env.SUPABASE_ALLOWED_EMAILS || "performance@arquem.com.br")
    .split(",").map(email => email.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(user.email.toLowerCase())) return { error: "Usuário sem autorização para consultar Movidesk", status: 403 };
  return { user };
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { Allow: "GET, OPTIONS" } });
  if (request.method !== "GET") return json({ error: "Método não permitido" }, 405, { Allow: "GET, OPTIONS" });

  const token = env.MOVIDESK_TOKEN || "";
  if (!token) return json({ error: "MOVIDESK_TOKEN não configurado no ambiente Preview do Cloudflare Pages" }, 503);
  try {
    const auth = await authenticate(request, env);
    if (auth.error) return json({ error: auth.error }, auth.status);

    const incoming = new URL(request.url);
    const allowedParams = ["$select", "$expand", "$filter", "$orderby", "$top", "$skip"];
    const params = new URLSearchParams();
    for (const key of allowedParams) {
      const values = incoming.searchParams.getAll(key);
      if (!values.length) continue;
      if (values.length !== 1 || values[0].length > 3000) return json({ error: "Parâmetro inválido: " + key }, 400);
      params.set(key, values[0]);
    }
    const top = Number(params.get("$top") || 100);
    const skip = Number(params.get("$skip") || 0);
    if (!Number.isInteger(top) || top < 1 || top > 100 || !Number.isInteger(skip) || skip < 0 || skip > 1000000) {
      return json({ error: "Paginação inválida" }, 400);
    }
    params.set("$top", String(top));
    params.set("$skip", String(skip));
    params.set("token", token);
    const upstream = "https://api.movidesk.com/public/v1/tickets?" + params.toString();
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(upstream, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(attempt === 0 ? 12000 : 10000),
        });
        if (![429, 502, 503, 504].includes(response.status) || attempt === 1) break;
      } catch (error) {
        if (attempt === 1 || !["TimeoutError", "AbortError"].includes(error?.name)) throw error;
        return json({ error: "Tempo de resposta do Movidesk excedido. Tente novamente.", source: "movidesk", retryable: true }, 504);
      }
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return json({ error: "Movidesk recusou as credenciais configuradas no servidor", source: "movidesk" }, 502);
      if (response.status === 429) return json({ error: "Limite de requisições do Movidesk atingido", source: "movidesk", retryable: true }, 429);
      return json({ error: "Falha na consulta Movidesk (HTTP " + response.status + ")", source: "movidesk" }, 502);
    }
    let data;
    try { data = await response.json(); }
    catch { return json({ error: "Movidesk retornou JSON inválido ou incompleto", source: "movidesk", retryable: true }, 502); }
    if (!Array.isArray(data)) return json({ error: "Resposta inesperada da API Movidesk", source: "movidesk" }, 502);
    return json(data);
  } catch (error) {
    console.error("Erro API Movidesk:", error?.message || "unknown");
    return json({ error: "Falha de comunicação com a API Movidesk" }, 502);
  }
}
