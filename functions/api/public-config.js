export async function onRequestGet({ env }) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const supabaseAnonKey =
    env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };

  let validUrl = false;
  try {
    const parsed = new URL(supabaseUrl);
    validUrl = parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".supabase.co") &&
      parsed.pathname === "/";
  } catch {}

  if (!validUrl || !supabaseAnonKey) {
    return new Response(
      JSON.stringify({ error: "Configuração de autenticação indisponível no ambiente de homologação." }),
      { status: 503, headers },
    );
  }

  return new Response(
    JSON.stringify({ supabaseUrl, supabaseAnonKey }),
    { status: 200, headers },
  );
}
