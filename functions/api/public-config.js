export async function onRequestGet({ env }) {
  const supabaseUrl = env.SUPABASE_URL;
  const supabaseAnonKey =
    env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };

  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(
      JSON.stringify({
        error:
          "Configuração de autenticação indisponível no ambiente Cloudflare Pages.",
      }),
      { status: 503, headers },
    );
  }

  return new Response(
    JSON.stringify({ supabaseUrl, supabaseAnonKey }),
    { status: 200, headers },
  );
}
