export async function onRequest({ request, env }) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  const authorization = request.headers.get("authorization") || "";
  if (!base || !key) return Response.json({ ok: false, error: "Configuração do backend indisponível." }, { status: 503 });
  if (!/^Bearer\s+\S+$/i.test(authorization)) return Response.json({ ok: false, error: "Faça login para consultar a conciliação de voz." }, { status: 401 });
  const incoming = new URL(request.url);
  const target = base + "/functions/v1/voice-reconciliation" + incoming.search;
  try { return await fetch(new Request(target, { method: "GET", headers: { apikey: key, authorization }, redirect: "manual" })); }
  catch { return Response.json({ ok: false, error: "Não foi possível acessar a API de voz." }, { status: 502 }); }
}
