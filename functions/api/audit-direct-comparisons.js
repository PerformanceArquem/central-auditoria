export async function onRequest({ request, env }) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  const authorization = request.headers.get("authorization") || "";
  if (!base || !key) return Response.json({ error: "Configuração do backend indisponível." }, { status: 503 });
  if (!/^Bearer\s+\S+$/i.test(authorization)) return Response.json({ error: "Faça login para consultar os dados." }, { status: 401 });
  const incoming = new URL(request.url);
  const target = base + "/functions/v1/audit-direct-comparisons" + incoming.search;
  try { return await fetch(new Request(target, { method: "GET", headers: { apikey: key, authorization }, redirect: "manual" })); }
  catch { return Response.json({ error: "Não foi possível acessar os comparativos." }, { status: 502 }); }
}
