export async function onRequestGet({ env }) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const supabaseAnonKey = String(env.SUPABASE_PUBLISHABLE_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl) || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(supabaseAnonKey)) {
    return Response.json({ error: "Configuração pública do Supabase indisponível no preview." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ supabaseUrl, supabaseAnonKey, localHomologation: false }, { headers: { "Cache-Control": "no-store" } });
}
