const ALLOWED_EMAIL = "performance@arquem.com.br";
const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const MOVIDESK_TOKEN = Deno.env.get("MOVIDESK_TOKEN") || "";
const BASE = "https://api.movidesk.com/public/v1/tickets";
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

async function authenticate(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return { error: "Sessão não enviada.", status: 401 };
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return { error: "Supabase não configurado no servidor.", status: 503 };
  const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: authorization },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) return { error: "Sessão inválida ou expirada.", status: 401 };
  const user = await response.json();
  if (!user?.id || !user?.email || String(user.email).toLowerCase() !== ALLOWED_EMAIL || !user.email_confirmed_at) {
    return { error: "Usuário sem autorização para consultar Movidesk.", status: 403 };
  }
  return { user };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method !== "GET") return json({ error: "Método não permitido." }, 405);
  const auth = await authenticate(request);
  if (auth.error) return json({ error: auth.error }, auth.status);
  const url = new URL(request.url);
  if (url.searchParams.get("action") === "status") return json({ ok: true, configured: Boolean(MOVIDESK_TOKEN) });
  if (!MOVIDESK_TOKEN) return json({ error: "MOVIDESK_TOKEN não configurado no Supabase.", source: "movidesk" }, 503);

  const allowedParams = ["$select", "$expand", "$filter", "$orderby", "$top", "$skip"];
  const params = new URLSearchParams();
  for (const key of allowedParams) {
    const value = url.searchParams.getAll(key);
    if (!value.length) continue;
    if (value.length !== 1 || value[0].length > 3000) return json({ error: "Parâmetro inválido ou muito longo: " + key }, 400);
    params.set(key, value[0]);
  }
  const top = Number(params.get("$top") || 100);
  const skip = Number(params.get("$skip") || 0);
  if (!Number.isInteger(top) || top < 1 || top > 100 || !Number.isInteger(skip) || skip < 0 || skip > 1000000) {
    return json({ error: "Paginação inválida." }, 400);
  }
  params.set("$top", String(top));
  params.set("$skip", String(skip));
  params.set("token", MOVIDESK_TOKEN);

  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetch(BASE + "?" + params.toString(), {
        method: "GET", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(attempt === 0 ? 12000 : 10000)
      });
      if (![429, 502, 503, 504].includes(response.status) || attempt === 1) break;
    } catch (error) {
      const timeout = (error as any)?.name === "TimeoutError" || (error as any)?.name === "AbortError";
      if (!timeout || attempt === 1) {
        if (timeout) return json({ error: "Tempo de resposta do Movidesk excedido. Tente novamente.", source: "movidesk", retryable: true }, 504);
        return json({ error: "Falha de comunicação com a API Movidesk.", source: "movidesk" }, 502);
      }
    }
  }
  if (!response) return json({ error: "Falha de comunicação com a API Movidesk." }, 502);
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) return json({ error: "Movidesk recusou as credenciais configuradas no servidor.", source: "movidesk" }, 502);
    if (response.status === 429) return json({ error: "Limite de requisições do Movidesk atingido.", source: "movidesk", retryable: true }, 429);
    return json({ error: "Falha na consulta Movidesk (HTTP " + response.status + ").", source: "movidesk" }, 502);
  }
  let data: unknown;
  try { data = await response.json(); } catch { return json({ error: "Movidesk retornou JSON inválido ou incompleto.", source: "movidesk", retryable: true }, 502); }
  if (!Array.isArray(data)) return json({ error: "Resposta inesperada da API Movidesk.", source: "movidesk" }, 502);
  return json(data);
});