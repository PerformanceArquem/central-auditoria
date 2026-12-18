const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
  "Vary": "Origin",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "GET") return json(405, { error: "Método não permitido" });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = (()=>{try{const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}");if(typeof keys.default==="string"&&keys.default.trim())return keys.default.trim();}catch{}return Deno.env.get("SUPABASE_SECRET_KEY")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";})();
  const publicKey = (()=>{try{const keys=JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}");if(typeof keys.default==="string"&&keys.default.trim())return keys.default.trim();}catch{}return Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||Deno.env.get("SUPABASE_ANON_KEY")||"";})();
  if (!url || !serviceKey) return json(503, { error: "Supabase indisponível" });

  const token = /^Bearer\s+([\w.-]{1,12000})$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token) return json(401, { error: "Entre no sistema para consultar o chamado" });

  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!/^\d{1,12}$/.test(id)) return json(400, { error: "Número de chamado inválido" });

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 12000);
  const base = url.replace(/\/$/, "");
  const serviceHeaders = { apikey: serviceKey, ...(serviceKey.startsWith("sb_secret_") ? {} : {Authorization: "Bearer " + serviceKey}) };
  try {
    const auth = await fetch(base + "/auth/v1/user", {
      headers: { apikey: publicKey, Authorization: "Bearer " + token },
      signal: abort.signal,
    });
    if (!auth.ok) return json(401, { error: "Sessão expirada" });
    const user = await auth.json();
    if (!user?.id) return json(401, { error: "Usuário inválido" });

    const aclUrl = new URL(base + "/rest/v1/audit_users");
    aclUrl.searchParams.set("select", "role,is_active");
    aclUrl.searchParams.set("user_id", "eq." + user.id);
    aclUrl.searchParams.set("limit", "1");
    const aclResponse = await fetch(aclUrl, { headers: serviceHeaders, signal: abort.signal });
    if (!aclResponse.ok) return json(503, { error: "Falha na validação de acesso" });
    const acl = await aclResponse.json();
    if (!Array.isArray(acl) || !acl.some((row) =>
      String(row.role).toLowerCase() === "admin" && row.is_active !== false
    )) return json(403, { error: "Consulta reservada a administradores autorizados" });

    const ticketUrl = new URL(base + "/rest/v1/audit_direct_tickets");
    ticketUrl.searchParams.set("select", "ticket_id,payload");
    ticketUrl.searchParams.set("ticket_id", "eq." + id);
    ticketUrl.searchParams.set("limit", "1");
    const result = await fetch(ticketUrl, { headers: serviceHeaders, signal: abort.signal });
    if (!result.ok) return json(502, { error: "Não foi possível consultar o chamado" });
    const records = await result.json();
    if (!Array.isArray(records) || !records.length) return json(200, { found: false, id });

    const row = records[0];
    const ticket = row.payload ?? {};
    const client = Array.isArray(ticket.clients) ? ticket.clients[0] : null;
    const name = (value: unknown): string => typeof value === "string"
      ? value
      : String((value as Record<string, unknown> | null)?.businessName
        ?? (value as Record<string, unknown> | null)?.name ?? "");
    return json(200, {
      found: true,
      ticket: {
        id: String(row.ticket_id),
        subject: String(ticket.subject || "Sem assunto").slice(0, 300),
        client: String(name(client?.organization) || name(client) || "Não informado").slice(0, 150),
        status: String(ticket.status || "Não informado").slice(0, 100),
      },
    });
  } catch {
    return json(502, { error: "Consulta indisponível; tente novamente" });
  } finally {
    clearTimeout(timer);
  }
});


