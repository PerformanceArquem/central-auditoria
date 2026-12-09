export async function onRequest({ request, env }) {
  if (request.method !== "GET") return Response.json({ error: "Método não permitido" }, { status: 405 });
  const authorization = request.headers.get("Authorization") || "";
  if (!/^Bearer\\s+\\S+$/i.test(authorization)) return Response.json({ error: "Sessão necessária" }, { status: 401 });
  const base = String(env.SUPABASE_URL || "").replace(/\\/$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  if (!base.startsWith("https://") || !key) return Response.json({ error: "Backend não configurado" }, { status: 503 });
  const incoming = new URL(request.url);
  const id = (incoming.searchParams.get("id") || "").trim();
  if (!/^\\d{1,12}$/.test(id)) return Response.json({ error: "Número de chamado inválido" }, { status: 400 });
  try {
    const upstream = await fetch(base + "/functions/v1/audit-ticket-lookup?id=" + encodeURIComponent(id), {
      method: "GET", headers: { apikey: key, Authorization: authorization }, signal: AbortSignal.timeout(15000)
    });
    const body = await upstream.text();
    return new Response(body, { status: upstream.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private" } });
  } catch {
    return Response.json({ error: "Backend de consulta indisponível" }, { status: 502 });
  }
}
