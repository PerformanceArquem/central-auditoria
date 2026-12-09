export async function onRequest({ request, env }) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  const authorization = request.headers.get("authorization") || "";
  if (!base || !key) return Response.json({ error: "Configuração do backend indisponível." }, { status: 503 });
  if (!/^Bearer\s+\S+$/i.test(authorization)) return Response.json({ error: "Entre novamente para consultar o Movidesk." }, { status: 401 });
  const incoming = new URL(request.url);
  const target = base + "/functions/v1/movidesk" + incoming.search;
  const headers = new Headers(request.headers);
  headers.set("apikey", key);
  headers.set("authorization", authorization);
  headers.delete("host");
  try {
    return await fetch(new Request(target, { method: "GET", headers, redirect: "manual" }));
  } catch {
    return Response.json({ error: "Não foi possível acessar a API Movidesk." }, { status: 502 });
  }
}
