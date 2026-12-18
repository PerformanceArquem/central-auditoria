const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET") {
    return json(405, { error: "Método não permitido" });
  }

  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\\/+$/, "");
  const supabaseAnonKey = String(
    env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || ""
  );

  if (!/^https:\\/\\/[a-z0-9-]+\\.supabase\\.co$/.test(supabaseUrl)) {
    return json(503, { error: "Configuração pública do Supabase indisponível na homologação." });
  }

  const publishable = /^sb_publishable_[A-Za-z0-9_-]+$/.test(supabaseAnonKey);
  let legacyAnon = false;
  if (!publishable) {
    try {
      const payload = supabaseAnonKey.split(".")[1];
      if (payload) {
        const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
        const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
        legacyAnon = JSON.parse(decoded).role === "anon";
      }
    } catch {}
  }

  if (!publishable && !legacyAnon) {
    return json(503, { error: "Chave pública do Supabase não configurada na homologação." });
  }

  return json(200, { supabaseUrl, supabaseAnonKey });
}
