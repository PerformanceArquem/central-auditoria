export async function onRequest({ request, env }) {
  return proxy(request, env, "audit-production-metrics");
}
async function proxy(request, env, functionName) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  const authorization = request.headers.get("authorization") || "";
  if (!base || !key) return Response.json({ ok: false, error: "Configuração do backend indisponível." }, { status: 503 });
  if (!/^Bearer\s+\S+$/i.test(authorization)) return Response.json({ ok: false, error: "Faça login para consultar os indicadores." }, { status: 401 });
  const incoming = new URL(request.url);
  const target = base + "/functions/v1/" + functionName + incoming.search;
  const headers = new Headers({ apikey: key, authorization });
  try { return await fetch(new Request(target, { method: "GET", headers, redirect: "manual" })); }
  catch { return Response.json({ ok: false, error: "Não foi possível acessar a API de indicadores." }, { status: 502 }); }
}
