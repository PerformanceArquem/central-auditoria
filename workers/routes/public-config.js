import { publicSupabaseConfig, jsonResponse } from '../../lib/cloudflare-supabase-config.js';

export async function onRequest(context) {
  if (context.request.method.toUpperCase() !== 'GET') {
    return jsonResponse({ error: 'Método não permitido.' }, 405, { Allow: 'GET' });
  }

  try {
    const config = publicSupabaseConfig(context.env);
    return jsonResponse({
      supabaseUrl: config.url,
      supabaseAnonKey: config.key
    }, 200);
  } catch {
    return jsonResponse({ error: 'Configuração pública do Supabase indisponível.' }, 503);
  }
}
