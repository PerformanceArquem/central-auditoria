export async function onRequest({ request, env }) {
  return proxy(request, env, "ticket-manager");
}
async function proxy(request, env, functionName) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  const authorization = request.headers.get("authorization") || "";
  if (!base || !key) return Response.json({ error: "Configuração do backend indisponível." }, { status: 503 });
  if (!/^Bearer\s+\S+$/i.test(authorization)) return Response.json({ error: "Entre novamente para continuar." }, { status: 401 });
  const incoming = new URL(request.url);
  const target = base + "/functions/v1/" + functionName + incoming.search;
  const headers = new Headers(request.headers);
  headers.set("apikey", key);
  headers.set("authorization", authorization);
  headers.delete("host");
  const init = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;
  try {
    return await fetch(new Request(target, init));
  } catch {
    return Response.json({ error: "Não foi possível acessar a API Ticket Manager." }, { status: 502 });
  }
}
