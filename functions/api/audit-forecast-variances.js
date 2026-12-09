export async function onRequest({ request, env }) {
  if (request.method !== "GET") return Response.json({ ok: false, error: "Método não permitido" }, { status: 405 });
  const authorization = request.headers.get("Authorization") || "";
  if (!/^Bearer\\s+\\S+$/i.test(authorization)) return Response.json({ ok: false, error: "Sessão necessária" }, { status: 401 });
  const base = String(env.SUPABASE_URL || "").replace(/\\/$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  if (!base.startsWith("https://") || !key) return Response.json({ ok: false, error: "Backend não configurado" }, { status: 503 });
  try {
    const upstream = await fetch(base + "/functions/v1/audit-forecast-variances", {
      method: "GET", headers: { apikey: key, Authorization: authorization }, signal: AbortSignal.timeout(25000)
    });
    const body = await upstream.text();
    return new Response(body, { status: upstream.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private" } });
  } catch {
    return Response.json({ ok: false, error: "Backend de auditoria indisponível" }, { status: 502 });
  }
}
