import { publicConfig, json } from '../_session.js';

export async function onRequestGet({ env }) {
  try {
    const config = publicConfig(env);
    return json({
      supabaseUrl: config.url,
      supabaseAnonKey: config.key
    });
  } catch (error) {
    return json({ error: error.message || 'Configuração de homologação indisponível.' }, 503);
  }
}
